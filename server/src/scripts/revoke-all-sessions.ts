/**
 * Signs every user out. Run it once after deploying the fix that stopped session cookies from being
 * written to the logs: tokens that were already logged would otherwise stay valid until they expire.
 *
 *   Development : CONFIRM=yes npm run sessions:revoke-all --prefix server
 *   Production  : CONFIRM=yes node dist/scripts/revoke-all-sessions.js
 *
 * Nothing happens unless CONFIRM=yes is set, because it logs out every learner and mentor.
 */
import mongoose from "mongoose";
import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { SessionAdminService } from "../services/session-admin.service.js";

async function main() {
  if (process.env.CONFIRM !== "yes") {
    console.log("This signs EVERY user out. Run it again with CONFIRM=yes to go ahead.");
    return;
  }
  await connectDatabase();
  const result = await SessionAdminService.revokeAll();
  console.log(`Done. Revoked ${result.refreshTokensRevoked} refresh token(s) and reset ${result.usersAffected} user session(s).`);
  await disconnectDatabase();
}

main().catch(async (error) => {
  console.error("Could not revoke sessions:", error instanceof Error ? error.message : error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
