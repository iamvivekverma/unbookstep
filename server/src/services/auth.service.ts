import { createHash, randomBytes } from "node:crypto";
import argon2 from "argon2";
import type { Request } from "express";
import { OAuth2Client } from "google-auth-library";
import { createRemoteJWKSet, jwtVerify } from "jose";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { OAuthAccountModel, type OAuthProvider } from "../models/OAuthAccount.model.js";
import { OneTimeTokenModel, type OneTimeTokenPurpose } from "../models/OneTimeToken.model.js";
import { UserModel, UserRole, UserStatus, type UserDocument } from "../models/User.model.js";
import { MentorApplicationModel } from "../models/MentorApplication.model.js";
import { MentorModel } from "../models/Mentor.model.js";
import { isAdminAllowed } from "../middlewares/rbac.js";
import { ApiError } from "../utils/api-error.js";
import { op } from "../utils/mongo.js";
import { EmailService } from "./email.service.js";
import { OtpService } from "./otp.service.js";
import { TokenService } from "./token.service.js";

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const argonOptions = { type: 2 as 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 };
let dummyHashPromise: Promise<string> | null = null;
// A real argon2 hash of a throw-away value, used so unknown emails cost the same time as known ones.
const getDummyHash = () => (dummyHashPromise ??= argon2.hash("un-bookstep-timing-equaliser", argonOptions));
const appleJwks = createRemoteJWKSet(new URL("https://appleid.apple.com/auth/keys"));

type OAuthProfile = { provider: OAuthProvider; subject: string; email: string; emailVerified: boolean; name?: string; avatarUrl?: string };

export class AuthService {
  static publicUser(user: UserDocument | { _id: unknown; name: string; email: string; role: UserRole; permissions: string[]; avatarUrl?: string | null; emailVerifiedAt?: Date | null; status: UserStatus }) {
    const effectiveRole =
      user.role === UserRole.ADMIN && env.ADMIN_EMAILS.size > 0 && !env.ADMIN_EMAILS.has(user.email.toLowerCase())
        ? UserRole.STUDENT
        : user.role;
    return {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: effectiveRole,
      permissions: user.permissions,
      avatarUrl: user.avatarUrl ?? null,
      emailVerified: Boolean(user.emailVerifiedAt),
      status: user.status,
    };
  }

  private static async syncAdminRole(user: UserDocument): Promise<UserDocument> {
    if (env.ADMIN_EMAILS.size === 0) return user;
    const allowed = env.ADMIN_EMAILS.has(user.email.toLowerCase());
    if (allowed && user.role === UserRole.STUDENT) {
      user.role = UserRole.ADMIN;
      await user.save();
    } else if (!allowed && user.role === UserRole.ADMIN) {
      user.role = UserRole.STUDENT;
      user.tokenVersion += 1;
      await user.save();
      await TokenService.revokeAllForUser(String(user._id));
    }
    return user;
  }

  static requestContext(req: Request) {
    return { ip: req.ip, userAgent: req.get("user-agent") };
  }

  static async linkApprovedMentor(userId: unknown, email: string): Promise<boolean> {
    try {
      const app = await MentorApplicationModel.findOne({
        email: email.toLowerCase(),
        status: "approved",
        revokedAt: null,
        emailVerifiedAt: op({ $ne: null }),
      });
      if (!app) return false;
      const suspended = await MentorModel.exists({
        $or: [{ userId }, { sourceApplicationId: app._id }],
        isSuspended: true,
      });
      if (suspended) return false;
      const linkedMentor = await MentorModel.updateOne(
        { userId: null, sourceApplicationId: app._id, isSuspended: op({ $ne: true }) },
        { $set: { userId } }
      );
      const promotedUser = await UserModel.updateOne({ _id: userId, role: UserRole.STUDENT }, { $set: { role: UserRole.MENTOR } });
      return linkedMentor.modifiedCount > 0 || promotedUser.modifiedCount > 0;
    } catch (err) {
      logger.error({ err, userId, email }, "failed to link approved mentor profile");
      return false;
    }
  }

  /**
   * Step 1 of sign-up: emails a 6-digit code and saves NOTHING about the person (no user row, no
   * password). The account is only created in completeRegistration(), after the code is entered,
   * so a bot that never reads the inbox cannot add a single row to `users`.
   *
   * Accounts that are already active (or suspended) are refused upfront with 409 ACCOUNT_EXISTS so
   * nobody is sent into a dead-end OTP prompt or generates unused codes/emails.
   */
  static async startRegistration(input: { name: string; email: string }): Promise<{ resendAfterSeconds: number; expiresInMinutes: number }> {
    const email = input.email.trim().toLowerCase();
    const existing = await UserModel.findOne({ email }).select("name status");
    if (existing && existing.status !== UserStatus.PENDING_VERIFICATION) {
      throw new ApiError(409, "ACCOUNT_EXISTS", "An account with this email already exists. Sign in, or reset your password if you forgot it.");
    }

    const issued = await OtpService.issue(email, "signup");
    try {
      await EmailService.sendOtpEmail({ to: email, code: issued.code, purpose: "signup", name: input.name, ttlMinutes: issued.expiresInMinutes });
    } catch (error) {
      await OtpService.discard(issued.recordId);
      logger.error({ err: error, purpose: "signup" }, "failed to send sign-up code");
      throw new ApiError(503, "EMAIL_UNAVAILABLE", "We could not send the email. Please try again shortly.");
    }
    return { resendAfterSeconds: issued.resendAfterSeconds, expiresInMinutes: issued.expiresInMinutes };
  }

  /**
   * Step 2 of sign-up: the code proves the person can read this inbox, and only now is the
   * account created (already verified) and signed in.
   */
  static async completeRegistration(input: { name: string; email: string; password: string; code: string }, context: ReturnType<typeof AuthService.requestContext>) {
    const email = input.email.trim().toLowerCase();
    await OtpService.verifyAndConsume(email, "signup", input.code);

    const existing = await UserModel.findOne({ email });
    if (existing?.status === UserStatus.SUSPENDED) throw new ApiError(403, "ACCOUNT_RESTRICTED", "This account is unavailable.");
    if (existing?.status === UserStatus.ACTIVE) {
      throw new ApiError(409, "ACCOUNT_EXISTS", "An account with this email already exists. Sign in, or reset your password if you forgot it.");
    }

    const passwordHash = await argon2.hash(input.password, argonOptions);
    let user: UserDocument | null;
    if (existing) {
      // An older account that was created before codes existed and never finished verifying.
      // Whoever just proved they can read this inbox gets to choose its password.
      user = await UserModel.findOneAndUpdate(
        { _id: existing._id, status: UserStatus.PENDING_VERIFICATION },
        { $set: { passwordHash, name: input.name, status: UserStatus.ACTIVE, emailVerifiedAt: new Date() }, $inc: { tokenVersion: 1 } },
        { new: true }
      );
      if (user) await TokenService.revokeAllForUser(String(user._id));
    } else {
      try {
        user = await UserModel.create({
          name: input.name,
          email,
          passwordHash,
          role: env.ADMIN_EMAILS.has(email) ? UserRole.ADMIN : UserRole.STUDENT,
          status: UserStatus.ACTIVE,
          emailVerifiedAt: new Date(),
        });
      } catch (error) {
        // Two sign-ups for one address finished at the same moment; the other one won.
        if (typeof error === "object" && error !== null && (error as { code?: number }).code === 11000) user = null;
        else throw error;
      }
    }
    if (!user) throw new ApiError(409, "ACCOUNT_EXISTS", "An account with this email already exists. Sign in, or reset your password if you forgot it.");

    await this.linkApprovedMentor(user._id, user.email);
    // linkApprovedMentor may have just promoted this person, so read the account again.
    return this.createSession((await UserModel.findById(user._id)) ?? user, context);
  }

  static async login(input: { email: string; password: string }, context: ReturnType<typeof AuthService.requestContext>) {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await UserModel.findOne({ email: normalizedEmail }).select("+passwordHash");
    const hashToVerify = user?.passwordHash || (await getDummyHash());
    const passwordValid = await argon2.verify(hashToVerify, input.password);
    if (!user || !user.passwordHash || !passwordValid) {
      throw new ApiError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
    }
    if (user.status === UserStatus.PENDING_VERIFICATION) throw new ApiError(403, "EMAIL_NOT_VERIFIED", "Verify your email before signing in.");
    if (user.status !== UserStatus.ACTIVE) throw new ApiError(403, "ACCOUNT_RESTRICTED", "This account is unavailable.");
    await this.syncAdminRole(user);
    const linked = await this.linkApprovedMentor(user._id, user.email);
    const current = linked ? (await UserModel.findById(user._id)) ?? user : user;
    return this.createSession(current, context);
  }

  private static signAdminGateToken(user: UserDocument): string | null {
    if (!isAdminAllowed(user.email, user.role)) return null;
    return jwt.sign(
      { sub: String(user._id), tv: user.tokenVersion, purpose: "admin_gate" },
      env.JWT_ACCESS_SECRET,
      { expiresIn: `${env.REFRESH_TOKEN_TTL_DAYS}d` }
    );
  }

  static async createSession(user: UserDocument, context: ReturnType<typeof AuthService.requestContext>) {
    const refresh = await TokenService.createRefreshToken(user, context);
    return {
      user: this.publicUser(user),
      accessToken: TokenService.generateAccessToken(TokenService.payloadFor(user)),
      refreshToken: refresh.rawToken,
      adminGateToken: this.signAdminGateToken(user),
    };
  }

  static async refresh(rawToken: string, context: ReturnType<typeof AuthService.requestContext>) {
    const rotated = await TokenService.rotateRefreshToken(rawToken, context);
    return {
      user: this.publicUser(rotated.user),
      accessToken: TokenService.generateAccessToken(TokenService.payloadFor(rotated.user)),
      refreshToken: rotated.rawToken,
      adminGateToken: this.signAdminGateToken(rotated.user),
    };
  }

  static async forgotPassword(email: string): Promise<void> {
    const user = await UserModel.findOne({ email: email.trim().toLowerCase() });
    if (user && (user.status === UserStatus.ACTIVE || user.status === UserStatus.PENDING_VERIFICATION)) {
      await this.sendPasswordReset(user);
    }
  }

  static async resetPassword(rawToken: string, newPassword: string): Promise<void> {
    const token = await this.consumeOneTimeToken(rawToken, "password_reset");
    const passwordHash = await argon2.hash(newPassword, argonOptions);
    // Only active or never-verified accounts can come back this way. A link requested before an
    // admin suspended the account must not quietly switch the account back on.
    const user = await UserModel.findOneAndUpdate(
      { _id: token.userId, status: op({ $in: [UserStatus.ACTIVE, UserStatus.PENDING_VERIFICATION] }) },
      {
        $set: { passwordHash, status: UserStatus.ACTIVE, emailVerifiedAt: new Date() },
        $inc: { tokenVersion: 1 },
      },
      { new: true }
    );
    if (!user) throw new ApiError(400, "INVALID_TOKEN", "This link is invalid or has expired.");
    await TokenService.revokeAllForUser(String(token.userId));
    await this.linkApprovedMentor(user._id, user.email);
  }

  static isOAuthConfigured(provider: OAuthProvider): boolean {
    return provider === "google"
      ? Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REDIRECT_URI)
      : Boolean(env.APPLE_CLIENT_ID && env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY && env.APPLE_REDIRECT_URI);
  }

  static oauthUrl(provider: OAuthProvider, state: string): string {
    if (!this.isOAuthConfigured(provider)) throw new ApiError(503, "OAUTH_UNAVAILABLE", `${provider === "google" ? "Google" : "Apple"} sign-in is not configured.`);
    if (provider === "google") {
      const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      url.search = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID!, redirect_uri: env.GOOGLE_REDIRECT_URI!, response_type: "code", scope: "openid email profile", state, prompt: "select_account" }).toString();
      return url.toString();
    }
    const url = new URL("https://appleid.apple.com/auth/authorize");
    url.search = new URLSearchParams({ client_id: env.APPLE_CLIENT_ID!, redirect_uri: env.APPLE_REDIRECT_URI!, response_type: "code", response_mode: "form_post", scope: "name email", state }).toString();
    return url.toString();
  }

  static async completeOAuth(provider: OAuthProvider, code: string, appleUser?: string): Promise<UserDocument> {
    const profile = provider === "google" ? await this.googleProfile(code) : await this.appleProfile(code, appleUser);
    if (!profile.emailVerified) throw new ApiError(403, "EMAIL_NOT_VERIFIED", "The identity provider did not verify this email address.");

    const linked = await OAuthAccountModel.findOne({ provider: profile.provider, providerAccountId: profile.subject });
    if (linked) {
      const existing = await UserModel.findById(linked.userId);
      if (!existing || existing.status !== UserStatus.ACTIVE) throw new ApiError(403, "ACCOUNT_RESTRICTED", "This account is unavailable.");
      await this.syncAdminRole(existing);
      const upgraded = await this.linkApprovedMentor(existing._id, existing.email);
      return upgraded ? (await UserModel.findById(existing._id)) ?? existing : existing;
    }

    let user = await UserModel.findOne({ email: profile.email });
    if (!user) {
      user = await UserModel.create({
        name: profile.name?.trim().slice(0, 120) || profile.email.split("@")[0] || "Un BookStep learner",
        email: profile.email,
        avatarUrl: profile.avatarUrl ?? null,
        role: env.ADMIN_EMAILS.has(profile.email) ? UserRole.ADMIN : UserRole.STUDENT,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      });
      await this.linkApprovedMentor(user._id, user.email);
    } else if (user.status === UserStatus.SUSPENDED) {
      throw new ApiError(403, "ACCOUNT_RESTRICTED", "This account is unavailable.");
    } else if (user.status === UserStatus.PENDING_VERIFICATION) {
      await UserModel.updateOne(
        { _id: user._id },
        {
          $set: {
            status: UserStatus.ACTIVE,
            emailVerifiedAt: new Date(),
            ...(profile.avatarUrl && !user.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
          },
          $unset: { passwordHash: 1 },
          $inc: { tokenVersion: 1 },
        }
      );
      await TokenService.revokeAllForUser(String(user._id));
      await this.linkApprovedMentor(user._id, user.email);
      user = (await UserModel.findById(user._id))!;
    } else {
      await this.linkApprovedMentor(user._id, user.email);
    }
    await OAuthAccountModel.create({ userId: user._id, provider: profile.provider, providerAccountId: profile.subject });
    await this.syncAdminRole(user);
    return (await UserModel.findById(user._id)) ?? user;
  }

  private static async sendPasswordReset(user: UserDocument): Promise<void> {
    await OneTimeTokenModel.updateMany({ userId: user._id, purpose: "password_reset", consumedAt: null }, { $set: { consumedAt: new Date() } });
    const rawToken = randomBytes(32).toString("base64url");
    await OneTimeTokenModel.create({ userId: user._id, purpose: "password_reset", tokenHash: hashToken(rawToken), expiresAt: new Date(Date.now() + 60 * 60 * 1000) });
    const resetUrl = `${env.CLIENT_ORIGIN}/auth/reset-password?token=${encodeURIComponent(rawToken)}`;
    try {
      await EmailService.sendPasswordResetEmail({ to: user.email, name: user.name, resetUrl });
    } catch (error) {
      // Stay silent to the caller: a different answer would reveal which emails have accounts.
      logger.error({ err: error, userId: user._id, purpose: "password_reset" }, "failed to send auth email");
    }
  }

  private static async consumeOneTimeToken(rawToken: string, purpose: OneTimeTokenPurpose) {
    const token = await OneTimeTokenModel.findOneAndUpdate(
      { tokenHash: hashToken(rawToken), purpose, consumedAt: null, expiresAt: op({ $gt: new Date() }) },
      { $set: { consumedAt: new Date() } },
      { new: true }
    );
    if (!token) throw new ApiError(400, "INVALID_TOKEN", "This link is invalid or has expired.");
    return token;
  }

  private static async googleProfile(code: string): Promise<OAuthProfile> {
    const client = new OAuth2Client(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, env.GOOGLE_REDIRECT_URI);
    const { tokens } = await client.getToken(code);
    if (!tokens.id_token) throw new ApiError(401, "OAUTH_FAILED", "Google did not return a usable identity token.");
    const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: env.GOOGLE_CLIENT_ID });
    const claims = ticket.getPayload();
    if (!claims?.sub || !claims.email) throw new ApiError(401, "OAUTH_FAILED", "Google did not return the required identity information.");
    return { provider: "google", subject: claims.sub, email: claims.email.toLowerCase(), emailVerified: claims.email_verified === true, name: claims.name, avatarUrl: claims.picture };
  }

  private static async appleProfile(code: string, appleUser?: string): Promise<OAuthProfile> {
    const clientSecret = jwt.sign({}, env.APPLE_PRIVATE_KEY!.replace(/\\n/g, "\n"), { algorithm: "ES256", keyid: env.APPLE_KEY_ID!, issuer: env.APPLE_TEAM_ID!, subject: env.APPLE_CLIENT_ID!, audience: "https://appleid.apple.com", expiresIn: "180d" });
    const response = await fetch("https://appleid.apple.com/auth/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: env.APPLE_CLIENT_ID!, client_secret: clientSecret, code, grant_type: "authorization_code", redirect_uri: env.APPLE_REDIRECT_URI! }) });
    const payload = await response.json().catch(() => null) as { id_token?: string } | null;
    if (!response.ok || !payload?.id_token) throw new ApiError(401, "OAUTH_FAILED", "Apple sign-in could not be completed.");
    const verified = await jwtVerify(payload.id_token, appleJwks, { issuer: "https://appleid.apple.com", audience: env.APPLE_CLIENT_ID });
    const subject = typeof verified.payload.sub === "string" ? verified.payload.sub : "";
    const email = typeof verified.payload.email === "string" ? verified.payload.email.toLowerCase() : "";
    if (!subject || !email) throw new ApiError(401, "OAUTH_FAILED", "Apple did not return the required identity information.");
    let name: string | undefined;
    if (appleUser) {
      try {
        const parsed = JSON.parse(appleUser) as { name?: { firstName?: string; lastName?: string } };
        name = [parsed.name?.firstName, parsed.name?.lastName].filter(Boolean).join(" ") || undefined;
      } catch { /* Apple only sends this payload once; it is optional. */ }
    }
    return { provider: "apple", subject, email, emailVerified: verified.payload.email_verified === true || verified.payload.email_verified === "true", name };
  }
}
