import { createHash, randomBytes, randomUUID } from "node:crypto";
import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "../config/env.js";
import { RefreshTokenModel } from "../models/RefreshToken.model.js";
import { UserModel, UserRole, UserStatus, type UserDocument } from "../models/User.model.js";
import { ApiError } from "../utils/api-error.js";

export interface TokenPayload {
  sub: string;
  email: string;
  role: UserRole;
  tokenVersion: number;
}

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
const refreshExpiry = () => new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

export class TokenService {
  static generateAccessToken(payload: TokenPayload): string {
    return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
      expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions["expiresIn"],
    });
  }

  static payloadFor(user: Pick<UserDocument, "_id" | "email" | "role" | "tokenVersion">): TokenPayload {
    return { sub: user._id.toString(), email: user.email, role: user.role, tokenVersion: user.tokenVersion };
  }

  static async createRefreshToken(user: UserDocument, context: { ip?: string; userAgent?: string }, familyId: string = randomUUID()) {
    const rawToken = randomBytes(48).toString("base64url");
    await RefreshTokenModel.create({
      userId: user._id,
      familyId,
      tokenHash: tokenHash(rawToken),
      expiresAt: refreshExpiry(),
      createdByIp: context.ip?.slice(0, 128) ?? null,
      userAgent: context.userAgent?.slice(0, 512) ?? null,
    });
    return { rawToken, familyId };
  }

  static async rotateRefreshToken(rawToken: string, context: { ip?: string; userAgent?: string }) {
    const currentHash = tokenHash(rawToken);
    const current = await RefreshTokenModel.findOne({ tokenHash: currentHash }).select("+tokenHash +replacedByHash");
    if (!current) throw new ApiError(401, "SESSION_INVALID", "Your session is no longer valid. Please sign in again.");

    if (current.revokedAt && Date.now() - current.revokedAt.getTime() < 10_000) {
      throw new ApiError(409, "REFRESH_IN_PROGRESS", "Session is being refreshed. Retry.");
    }

    if (current.revokedAt || current.expiresAt <= new Date()) {
      await RefreshTokenModel.updateMany({ familyId: current.familyId, revokedAt: null }, { $set: { revokedAt: new Date() } });
      await UserModel.findByIdAndUpdate(current.userId, { $inc: { tokenVersion: 1 } });
      throw new ApiError(401, "SESSION_REPLAY_DETECTED", "Your session is no longer valid. Please sign in again.");
    }

    const user = await UserModel.findById(current.userId);
    if (!user || user.status !== UserStatus.ACTIVE) {
      await RefreshTokenModel.updateMany({ familyId: current.familyId, revokedAt: null }, { $set: { revokedAt: new Date() } });
      throw new ApiError(401, "SESSION_INVALID", "Your session is no longer valid. Please sign in again.");
    }

    // Claim the token FIRST and atomically. Only one of several simultaneous requests (two tabs,
    // or a thief racing the owner) can flip revokedAt from null; the others lose and get a 409,
    // so a single refresh token can never produce two live sessions.
    const claimedAt = new Date();
    const claimed = await RefreshTokenModel.findOneAndUpdate(
      { _id: current._id, revokedAt: null },
      { $set: { revokedAt: claimedAt } }
    );
    if (!claimed) {
      throw new ApiError(409, "REFRESH_IN_PROGRESS", "Session is being refreshed. Retry.");
    }

    try {
      const next = await this.createRefreshToken(user, context, current.familyId);
      await RefreshTokenModel.updateOne({ _id: current._id }, { $set: { replacedByHash: tokenHash(next.rawToken) } });
      return { user, rawToken: next.rawToken };
    } catch (error) {
      // Could not issue the replacement (for example a database hiccup). Give the old token back so
      // the person is not signed out for something that was not their fault.
      await RefreshTokenModel.updateOne({ _id: current._id, revokedAt: claimedAt }, { $set: { revokedAt: null } }).catch(() => undefined);
      throw error;
    }
  }

  static async revokeRefreshToken(rawToken?: string): Promise<void> {
    if (!rawToken) return;
    await RefreshTokenModel.updateOne({ tokenHash: tokenHash(rawToken), revokedAt: null }, { $set: { revokedAt: new Date() } });
  }

  static async revokeAllForUser(userId: string): Promise<void> {
    await RefreshTokenModel.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
  }
}
