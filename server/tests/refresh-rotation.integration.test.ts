/**
 * Refresh-token rotation and session revocation against a real MongoDB (single-document updates are
 * what make the claim atomic, so a fake database would prove nothing). Skips itself without MongoDB;
 * CI sets REQUIRE_MONGODB=true so a missing database fails the build instead.
 */
import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";

process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
process.env.MONGODB_URI = process.env.TEST_MONGODB_URI ?? `mongodb://127.0.0.1:27017/unbookstep_test_rotation_${process.pid}`;
{
  const host = new URL(process.env.MONGODB_URI).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error(`Refusing to run integration tests against ${host}. Use a local MongoDB.`);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
let ready = false;
let mongoose: any;
let TokenService: any;
let SessionAdminService: any;
let Users: any;
let RefreshTokens: any;
let UserStatus: any;
let counter = 0;
let op: (value: any) => any;

before(async () => {
  mongoose = (await import("mongoose")).default;
  const { env } = await import("../src/config/env.js");
  (await import("../src/config/database.js")).configureMongoose();
  try {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 2500 });
  } catch (error) {
    if (process.env.REQUIRE_MONGODB === "true") throw new Error(`REQUIRE_MONGODB is set but MongoDB is not reachable: ${(error as Error).message}`);
    return;
  }
  ({ op } = await import("../src/utils/mongo.js"));
  ({ TokenService } = await import("../src/services/token.service.js"));
  ({ SessionAdminService } = await import("../src/services/session-admin.service.js"));
  ({ UserModel: Users, UserStatus } = await import("../src/models/User.model.js"));
  ({ RefreshTokenModel: RefreshTokens } = await import("../src/models/RefreshToken.model.js"));
  await Promise.all([Users.init(), RefreshTokens.init()]);
  ready = true;
});

after(async () => {
  mock.restoreAll();
  if (!mongoose) return;
  if (ready) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

const dbTest = (name: string, run: () => Promise<void>) =>
  test(name, async (context) => {
    if (!ready) return context.skip("MongoDB is not available");
    await run();
  });

const makeUser = () => Users.create({ name: "Rotation Test", email: `rotation-${process.pid}-${counter++}@example.com`, status: UserStatus.ACTIVE });

dbTest("one refresh token can never produce two live sessions, even when used at the same instant", async () => {
  const user = await makeUser();
  const { rawToken } = await TokenService.createRefreshToken(user, {});

  const results = await Promise.allSettled(Array.from({ length: 10 }, () => TokenService.rotateRefreshToken(rawToken, {})));
  const winners = results.filter((result) => result.status === "fulfilled");
  const losers = results.filter((result): result is PromiseRejectedResult => result.status === "rejected");

  assert.equal(winners.length, 1, "exactly one request may rotate the token");
  assert.ok(losers.every((loser) => loser.reason?.statusCode === 409), "everyone else is told a refresh is already in progress");
  assert.equal(await RefreshTokens.countDocuments({ userId: user._id, revokedAt: null }), 1, "exactly one live token remains");
});

dbTest("reusing an old token after the grace window is treated as theft and ends the whole session", async () => {
  const user = await makeUser();
  const { rawToken } = await TokenService.createRefreshToken(user, {});
  await TokenService.rotateRefreshToken(rawToken, {});
  // Pretend the first rotation happened a minute ago, so this is no longer a harmless double-click.
  await RefreshTokens.updateMany({ userId: user._id, revokedAt: op({ $ne: null }) }, { $set: { revokedAt: new Date(Date.now() - 60_000) } });

  await assert.rejects(TokenService.rotateRefreshToken(rawToken, {}), (error: any) => error.code === "SESSION_REPLAY_DETECTED");
  assert.equal(await RefreshTokens.countDocuments({ userId: user._id, revokedAt: null }), 0, "the family is revoked");
  assert.equal((await Users.findById(user._id)).tokenVersion, 1, "access tokens already issued stop working too");
});

dbTest("if the replacement cannot be issued, the person is not signed out", async () => {
  const user = await makeUser();
  const { rawToken } = await TokenService.createRefreshToken(user, {});

  const failing = mock.method(TokenService, "createRefreshToken", async () => { throw new Error("database hiccup"); });
  await assert.rejects(TokenService.rotateRefreshToken(rawToken, {}), /database hiccup/);
  failing.mock.restore();

  const retry = await TokenService.rotateRefreshToken(rawToken, {});
  assert.ok(retry.rawToken, "the same token still works on the next attempt");
});

dbTest("revoking all sessions signs everyone out", async () => {
  const [a, b] = [await makeUser(), await makeUser()];
  const { rawToken: tokenA } = await TokenService.createRefreshToken(a, {});
  const { rawToken: tokenB } = await TokenService.createRefreshToken(b, {});

  const result = await SessionAdminService.revokeAll();
  assert.ok(result.refreshTokensRevoked >= 2);
  assert.ok(result.usersAffected >= 2);
  assert.equal(await RefreshTokens.countDocuments({ revokedAt: null }), 0);
  assert.equal((await Users.findById(a._id)).tokenVersion, 1);
  assert.equal((await Users.findById(b._id)).tokenVersion, 1);
  for (const token of [tokenA, tokenB]) {
    await assert.rejects(TokenService.rotateRefreshToken(token, {}), "a signed-out token cannot start a new session");
  }
});
