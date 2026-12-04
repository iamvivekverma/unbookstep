import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { AuthService } from "../services/auth.service.js";
import { OTP_LENGTH } from "../services/otp.service.js";
import { TokenService } from "../services/token.service.js";
import { OAuthAccountModel } from "../models/OAuthAccount.model.js";
import { UserModel, UserStatus } from "../models/User.model.js";
import { ApiError } from "../utils/api-error.js";
import { sendNoContent, sendOk } from "../utils/api-response.js";
import { ensureCsrfToken } from "../middlewares/csrf.js";
import { isAdminAllowed, normalizedIp } from "../middlewares/rbac.js";
import { AccountService } from "../services/account.service.js";

const accessCookieOptions = {
  httpOnly: true,
  secure: env.isProduction,
  sameSite: "lax" as const,
  path: "/",
  maxAge: 15 * 60 * 1000,
  ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
};
const refreshCookieOptions = {
  httpOnly: true,
  secure: env.isProduction,
  sameSite: "lax" as const,
  path: env.API_PREFIX,
  maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
};
// Readable by the browser (NOT httpOnly) and carries no secret: it only tells the client "a
// refresh token probably exists", so it can silently renew the 15-minute access cookie on page
// load instead of showing a signed-in student as signed out. Anonymous visitors never see it,
// so they cause no extra refresh calls.
const sessionHintCookieOptions = {
  httpOnly: false,
  secure: env.isProduction,
  sameSite: "lax" as const,
  path: "/",
  maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
};
const adminGateCookieOptions = {
  httpOnly: true,
  secure: env.isProduction,
  sameSite: "lax" as const,
  path: "/admin",
  maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
};
const adminGateClearOptions = {
  path: "/admin",
  ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
};
const oauthCookieOptions = { httpOnly: true, secure: env.isProduction, sameSite: "lax" as const, path: env.API_PREFIX, signed: true, maxAge: 10 * 60 * 1000, ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}) };

function setSessionCookies(res: Response, session: { accessToken: string; refreshToken: string; adminGateToken?: string | null }) {
  res.cookie("accessToken", session.accessToken, accessCookieOptions);
  res.cookie("refreshToken", session.refreshToken, refreshCookieOptions);
  res.cookie("ub_session", "1", sessionHintCookieOptions);
  if (session.adminGateToken) {
    res.cookie("ub_admin_gate", session.adminGateToken, adminGateCookieOptions);
  } else {
    res.clearCookie("ub_admin_gate", adminGateClearOptions);
  }
}

function clearSessionCookies(res: Response) {
  const apiClear = { path: env.API_PREFIX, ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}) };
  const rootClear = { path: "/", ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}) };
  res.clearCookie("accessToken", rootClear);
  res.clearCookie("accessToken", apiClear);
  res.clearCookie("refreshToken", apiClear);
  res.clearCookie("ub_session", rootClear);
  res.clearCookie("ub_admin_gate", adminGateClearOptions);
}

export class AuthController {
  /** Step 1 of sign-up: emails a code. Nothing about the person is saved yet. */
  static async register(req: Request, res: Response): Promise<void> {
    // A hidden field that only a bot fills in: look successful, do nothing.
    const started = req.body.website
      ? { resendAfterSeconds: env.OTP_RESEND_COOLDOWN_SECONDS, expiresInMinutes: env.OTP_TTL_MINUTES }
      : await AuthService.startRegistration(req.body);
    ensureCsrfToken(req, res);
    sendOk(res, { message: `We emailed a ${OTP_LENGTH}-digit code to ${req.body.email}. Enter it to finish creating your account.`, codeLength: OTP_LENGTH, ...started });
  }

  /** Step 2 of sign-up: the correct code creates the (already verified) account and signs the person in. */
  static async verifyRegistration(req: Request, res: Response): Promise<void> {
    const session = await AuthService.completeRegistration(req.body, AuthService.requestContext(req));
    setSessionCookies(res, session);
    ensureCsrfToken(req, res);
    sendOk(res, { user: session.user }, 201);
  }

  static async login(req: Request, res: Response): Promise<void> {
    const session = await AuthService.login(req.body, AuthService.requestContext(req));
    setSessionCookies(res, session);
    ensureCsrfToken(req, res);
    sendOk(res, { user: session.user });
  }

  static async refreshToken(req: Request, res: Response): Promise<void> {
    const rawToken = req.cookies?.refreshToken;
    if (!rawToken) throw new ApiError(401, "SESSION_INVALID", "Your session is no longer valid. Please sign in again.");
    let session: Awaited<ReturnType<typeof AuthService.refresh>>;
    try {
      session = await AuthService.refresh(rawToken, AuthService.requestContext(req));
    } catch (error) {
      // A dead refresh token: drop the cookies (and the hint) so the browser stops retrying.
      // A 409 means another tab is mid-refresh, so keep everything as it is.
      if (error instanceof ApiError && error.statusCode === 401) clearSessionCookies(res);
      throw error;
    }
    setSessionCookies(res, session);
    ensureCsrfToken(req, res);
    sendOk(res, { user: session.user });
  }

  static async logout(req: Request, res: Response): Promise<void> {
    await TokenService.revokeRefreshToken(req.cookies?.refreshToken);
    clearSessionCookies(res);
    sendNoContent(res);
  }

  static async getMe(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    sendOk(res, {
      user: { ...req.user, isAdmin: isAdminAllowed(req.user.email, req.user.role) },
      csrfToken: ensureCsrfToken(req, res),
    });
  }

  /**
   * Verifies the HttpOnly `ub_admin_gate` cookie so Next.js `/admin*` stealth gating never relies
   * on the client-readable/forgeable `ub_session=1` hint when the short-lived access token expires.
   */
  static async checkAdminGate(req: Request, res: Response): Promise<void> {
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    const rawToken = typeof req.cookies?.ub_admin_gate === "string" ? req.cookies.ub_admin_gate.trim() : "";
    if (!rawToken) {
      res.status(401).json({ ok: false, error: { code: "UNAUTHENTICATED", message: "Admin gate cookie missing." } });
      return;
    }
    try {
      const decoded = jwt.verify(rawToken, env.JWT_ACCESS_SECRET) as { sub?: string; tv?: number; purpose?: string };
      if (decoded.purpose !== "admin_gate" || !decoded.sub || typeof decoded.tv !== "number") {
        throw new Error("Invalid admin gate payload");
      }
      const user = await UserModel.findById(decoded.sub).select("email role status tokenVersion").lean();
      if (!user || user.status !== UserStatus.ACTIVE || user.tokenVersion !== decoded.tv || !isAdminAllowed(user.email, user.role)) {
        throw new Error("Admin gate revoked");
      }
      if (env.ADMIN_ALLOWED_IPS.size > 0 && !env.ADMIN_ALLOWED_IPS.has(normalizedIp(req.ip))) {
        res.status(403).json({ ok: false, error: { code: "FORBIDDEN", message: "Admin access is not allowed from this network address." } });
        return;
      }
      sendOk(res, { canRefresh: true });
    } catch {
      res.clearCookie("ub_admin_gate", adminGateClearOptions);
      res.status(401).json({ ok: false, error: { code: "UNAUTHENTICATED", message: "Admin gate is invalid." } });
    }
  }

  static csrf(req: Request, res: Response): void {
    sendOk(res, { csrfToken: ensureCsrfToken(req, res) });
  }

  static async forgotPassword(req: Request, res: Response): Promise<void> {
    await AuthService.forgotPassword(req.body.email);
    sendOk(res, { message: "If an account exists for that email, a password reset link has been sent." });
  }

  static async resetPassword(req: Request, res: Response): Promise<void> {
    await AuthService.resetPassword(req.body.token, req.body.password);
    sendOk(res, { message: "Your password has been reset. Please sign in." });
  }

  static getProviders(_req: Request, res: Response): void {
    sendOk(res, {
      google: AuthService.isOAuthConfigured("google"),
      apple: AuthService.isOAuthConfigured("apple"),
    });
  }

  static async getSession(req: Request, res: Response): Promise<void> {
    if (!req.user) {
      sendOk(res, { user: null });
      return;
    }
    const user = await UserModel.findById(req.user.id);
    sendOk(res, { user: user ? AuthService.publicUser(user) : null });
  }

  static async beginOAuth(req: Request, res: Response): Promise<void> {
    const provider = req.params.provider as "google" | "apple";
    const state = randomBytes(32).toString("base64url");
    const cookieOpts = provider === "apple"
      ? { ...oauthCookieOptions, sameSite: "none" as const, secure: true }
      : oauthCookieOptions;
    res.cookie(`oauth_${provider}_state`, state, cookieOpts);
    res.redirect(302, AuthService.oauthUrl(provider, state));
  }

  static async finishOAuth(req: Request, res: Response): Promise<void> {
    const provider = req.params.provider as "google" | "apple";
    const redirectUrl = (path: string) => `${env.CLIENT_ORIGIN}${path}`;

    if (req.query.error) {
      return res.redirect(302, redirectUrl("/auth/sign-in?error=oauth_cancelled"));
    }

    try {
      const expectedState = req.signedCookies?.[`oauth_${provider}_state`];
      const actualState = typeof req.body?.state === "string" ? req.body.state : typeof req.query.state === "string" ? req.query.state : "";
      res.clearCookie(`oauth_${provider}_state`, { path: env.API_PREFIX, ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}) });

      if (typeof expectedState !== "string" || !actualState || expectedState.length !== actualState.length || !timingSafeEqual(Buffer.from(expectedState), Buffer.from(actualState))) {
        return res.redirect(302, redirectUrl("/auth/sign-in?error=oauth_failed"));
      }

      const code = typeof req.body?.code === "string" ? req.body.code : typeof req.query.code === "string" ? req.query.code : "";
      if (!code) {
        return res.redirect(302, redirectUrl("/auth/sign-in?error=oauth_failed"));
      }

      const user = await AuthService.completeOAuth(provider, code, typeof req.body?.user === "string" ? req.body.user : undefined);
      const session = await AuthService.createSession(user, AuthService.requestContext(req));
      setSessionCookies(res, session);
      ensureCsrfToken(req, res);
      res.redirect(302, redirectUrl("/auth/complete"));
    } catch (error) {
      logger.warn({ err: error, provider }, "oauth callback failed");
      res.redirect(302, redirectUrl("/auth/sign-in?error=oauth_failed"));
    }
  }

  static async unlinkOAuth(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    const provider = req.params.provider as "google" | "apple";
    const linked = await OAuthAccountModel.findOne({ userId: req.user.id, provider });
    if (!linked) throw new ApiError(404, "NOT_FOUND", "That sign-in method is not linked to your account.");
    // A user must retain a password or another provider, so account recovery remains possible.
    const [providers, user] = await Promise.all([OAuthAccountModel.countDocuments({ userId: req.user.id }), (await import("../models/User.model.js")).UserModel.findById(req.user.id).select("+passwordHash")]);
    if (!user || (!user.passwordHash && providers <= 1)) throw new ApiError(400, "LAST_SIGN_IN_METHOD", "Add another sign-in method before removing this one.");
    await linked.deleteOne();
    sendNoContent(res);
  }

  static async exportData(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Disposition", 'attachment; filename="unbookstep-account-data.json"');
    sendOk(res, await AccountService.exportData(req.user.id));
  }

  static async deleteAccount(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    await AccountService.deleteAccount(req.user.id, req.body.currentPassword);
    clearSessionCookies(res);
    sendOk(res, { message: "Your account has been deleted." });
  }
}
