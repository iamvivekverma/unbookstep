import { RefreshTokenModel } from "../models/RefreshToken.model.js";
import { UserModel } from "../models/User.model.js";

/** Operator tools for sessions. Used by scripts/revoke-all-sessions.ts. */
export class SessionAdminService {
  /**
   * Signs everyone out: every refresh token is revoked and every user's tokenVersion goes up, which
   * also invalidates access tokens that are still within their 15 minutes.
   */
  static async revokeAll(): Promise<{ refreshTokensRevoked: number; usersAffected: number }> {
    const now = new Date();
    const refresh = await RefreshTokenModel.updateMany({ revokedAt: null }, { $set: { revokedAt: now } });
    const users = await UserModel.updateMany({}, { $inc: { tokenVersion: 1 } });
    return { refreshTokensRevoked: refresh.modifiedCount, usersAffected: users.modifiedCount };
  }
}
