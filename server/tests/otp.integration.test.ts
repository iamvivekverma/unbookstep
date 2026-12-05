/**
 * End-to-end tests for email codes (sign-up and mentor applications) and for the password-reset
 * regression, run against a REAL MongoDB through the real Express app.
 *
 * They always use a throw-away database on this machine (never the one in server/.env). If no
 * MongoDB is reachable the tests are skipped, so `npm test` still works on a laptop without one;
 * CI starts a MongoDB service and sets REQUIRE_MONGODB=true, so there a missing database fails
 * the build instead of skipping.
 *
 * Point them at a different local server with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/anything
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import argon2 from "argon2";
import request from "supertest";

// These must be set before any application module is loaded (config/env.ts reads them once).
process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
process.env.TRUST_PROXY = "1"; // lets each test pretend to come from its own IP address
process.env.OTP_MAX_SENDS_PER_IP_PER_HOUR = "8";
process.env.MONGODB_URI = process.env.TEST_MONGODB_URI ?? `mongodb://127.0.0.1:27017/unbookstep_test_${process.pid}`;
{
  const host = new URL(process.env.MONGODB_URI).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error(`Refusing to run integration tests against ${host}. Use a local MongoDB.`);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
let ready = false;
let app: any;
let mongoose: any;
let env: any;
let Users: any;
let Otps: any;
let Applications: any;
let EmailService: any;
let isReplicaSet = false;

const sentCodes: Array<{ to: string; code: string; purpose: string }> = [];
const notices: string[] = [];
const resetLinks: Array<{ to: string; url: string }> = [];
const codeFor = (email: string, purpose = "signup") => [...sentCodes].reverse().find((entry) => entry.to === email && entry.purpose === purpose)?.code ?? "";
const wrongCode = (right: string) => (right === "000000" ? "000001" : "000000");

before(async () => {
  mongoose = (await import("mongoose")).default;
  ({ env } = await import("../src/config/env.js"));
  // Same global settings as production (notably sanitizeFilter), so these tests fail the way real requests would.
  (await import("../src/config/database.js")).configureMongoose();
  try {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 2500 });
  } catch (error) {
    // CI sets REQUIRE_MONGODB so a database that failed to start turns the build red instead of
    // quietly skipping the very tests that protect sign-up.
    if (process.env.REQUIRE_MONGODB === "true") throw new Error(`REQUIRE_MONGODB is set but MongoDB is not reachable: ${(error as Error).message}`);
    return; // no MongoDB here: every test below skips itself
  }
  ({ UserModel: Users } = await import("../src/models/User.model.js"));
  ({ EmailOtpModel: Otps } = await import("../src/models/EmailOtp.model.js"));
  ({ MentorApplicationModel: Applications } = await import("../src/models/MentorApplication.model.js"));
  ({ EmailService } = await import("../src/services/email.service.js"));
  // Build the unique and TTL indexes exactly as production does.
  await Promise.all([Users.init(), Otps.init(), Applications.init()]);

  // Capture "emails" instead of sending them.
  EmailService.sendOtpEmail = async (p: any) => void sentCodes.push({ to: p.to, code: p.code, purpose: p.purpose });
  EmailService.sendAccountExistsEmail = async (p: any) => void notices.push(p.to);
  EmailService.sendPasswordResetEmail = async (p: any) => void resetLinks.push({ to: p.to, url: p.resetUrl });
  EmailService.sendAccountDeletionEmail = async () => undefined;

  ({ createApp: (globalThis as any).__createApp } = await import("../src/app.js"));
  app = (globalThis as any).__createApp();
  isReplicaSet = Boolean((await mongoose.connection.db.admin().command({ hello: 1 })).setName);
  ready = true;
});

after(async () => {
  if (!mongoose) return;
  if (ready) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

const dbTest = (name: string, run: () => Promise<void>) =>
  test(name, async (t) => {
    if (!ready) return t.skip("MongoDB is not reachable");
    await run();
  });

const withEnv = async (patch: Record<string, number>, run: () => Promise<void>) => {
  const before = Object.fromEntries(Object.keys(patch).map((key) => [key, env[key]]));
  Object.assign(env, patch);
  try {
    await run();
  } finally {
    Object.assign(env, before);
  }
};

let ipSeq = 1;
let emailSeq = 1;
const uniqueEmail = (tag: string) => `${tag}-${process.pid}-${emailSeq++}@example.test`;

/** A browser: its own cookies, its own CSRF token and its own IP address. */
function newBrowser() {
  const ip = `10.9.${Math.floor(ipSeq / 250)}.${(ipSeq++ % 250) + 1}`;
  const agent = request.agent(app);
  let csrf = "";
  return {
    ip,
    async post(path: string, body: unknown) {
      if (!csrf) csrf = (await agent.get("/api/v1/auth/csrf").set("X-Forwarded-For", ip)).body.data.csrfToken;
      return agent.post(`/api/v1${path}`).set("X-Forwarded-For", ip).set("X-CSRF-Token", csrf).send(body as object);
    },
    get: (path: string) => agent.get(`/api/v1${path}`).set("X-Forwarded-For", ip),
    async delete(path: string, body: unknown) {
      if (!csrf) csrf = (await agent.get("/api/v1/auth/csrf").set("X-Forwarded-For", ip)).body.data.csrfToken;
      return agent.delete(`/api/v1${path}`).set("X-Forwarded-For", ip).set("X-CSRF-Token", csrf).send(body as object);
    },
  };
}

const password = "a-long-test-password-123";
const signUpBody = (email: string, extra: object = {}) => ({ name: "Asha Verma", email, password, ...extra });
const passwordHash = (value: string) => argon2.hash(value, { type: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 });

/* --------------------------------- sign-up ---------------------------------- */

dbTest("asking for a sign-up code saves nothing about the person", async () => {
  const email = uniqueEmail("nothing-saved");
  const res = await newBrowser().post("/auth/register", signUpBody(email));
  assert.equal(res.status, 200);
  assert.equal(res.body.data.codeLength, 6);
  assert.equal(await Users.countDocuments({ email }), 0, "no user row before the code is entered");
  const record = await Otps.findOne({ email }).select("+codeHash").lean();
  assert.ok(record, "one short-lived code record exists");
  assert.match(record.codeHash, /^[0-9a-f]{64}$/);
  assert.notEqual(record.codeHash, codeFor(email), "only a hash is stored, never the code");
  assert.match(codeFor(email), /^\d{6}$/);
  assert.ok(record.expiresAt > new Date(), "the record has a TTL");
});

dbTest("the right code creates a verified account, signs the person in, and cannot be reused", async () => {
  const email = uniqueEmail("happy");
  const browser = newBrowser();
  await browser.post("/auth/register", signUpBody(email));
  const code = codeFor(email);

  const done = await browser.post("/auth/register/verify", { ...signUpBody(email), code });
  assert.equal(done.status, 201);
  assert.equal(done.body.data.user.email, email);
  assert.equal(done.body.data.user.emailVerified, true);
  assert.ok((done.headers["set-cookie"] as unknown as string[]).some((cookie) => cookie.startsWith("accessToken=")), "signed in straight away");

  const user = await Users.findOne({ email }).select("+passwordHash").lean();
  assert.equal(user.status, "active");
  assert.ok(user.emailVerifiedAt);
  assert.ok(await argon2.verify(user.passwordHash, password));
  assert.equal(await Otps.countDocuments({ email }), 0, "the code is used up");

  const session = await browser.get("/auth/session");
  assert.equal(session.body.data.user.email, email, "the session works");

  const replay = await newBrowser().post("/auth/register/verify", { ...signUpBody(email), code });
  assert.equal(replay.status, 400);
  assert.equal(replay.body.error.code, "INVALID_OTP");
});

dbTest("a wrong code never creates an account, and five wrong tries lock the code even for the right one", async () => {
  const email = uniqueEmail("lockout");
  const browser = newBrowser();
  await browser.post("/auth/register", signUpBody(email));
  const code = codeFor(email);

  for (let attempt = 1; attempt <= env.OTP_MAX_ATTEMPTS; attempt += 1) {
    const res = await browser.post("/auth/register/verify", { ...signUpBody(email), code: wrongCode(code) });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, "INVALID_OTP");
  }
  const locked = await browser.post("/auth/register/verify", { ...signUpBody(email), code });
  assert.equal(locked.status, 400);
  assert.match(locked.body.error.message, /too many incorrect attempts/i);
  assert.equal(await Users.countDocuments({ email }), 0);
});

dbTest("a fresh code works after a lockout", async () => {
  await withEnv({ OTP_RESEND_COOLDOWN_SECONDS: 0 }, async () => {
    const email = uniqueEmail("relock");
    const browser = newBrowser();
    await browser.post("/auth/register", signUpBody(email));
    for (let i = 0; i < env.OTP_MAX_ATTEMPTS; i += 1) await browser.post("/auth/register/verify", { ...signUpBody(email), code: wrongCode(codeFor(email)) });
    await browser.post("/auth/register", signUpBody(email));
    const done = await browser.post("/auth/register/verify", { ...signUpBody(email), code: codeFor(email) });
    assert.equal(done.status, 201);
  });
});

dbTest("an expired code is refused", async () => {
  const email = uniqueEmail("expired");
  const browser = newBrowser();
  await browser.post("/auth/register", signUpBody(email));
  await Otps.updateOne({ email }, { $set: { codeExpiresAt: new Date(Date.now() - 1000) } });
  const res = await browser.post("/auth/register/verify", { ...signUpBody(email), code: codeFor(email) });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, "INVALID_OTP");
  assert.equal(await Users.countDocuments({ email }), 0);
});

dbTest("a code asked for a mentor application cannot create an account", async () => {
  const email = uniqueEmail("purpose");
  const browser = newBrowser();
  await browser.post("/mentors/apply/code", { name: "Asha Verma", email, topics: "Node.js" });
  const res = await browser.post("/auth/register/verify", { ...signUpBody(email), code: codeFor(email, "mentor_apply") });
  assert.equal(res.status, 400);
  assert.equal(await Users.countDocuments({ email }), 0);
});

dbTest("asking again too soon is refused with a countdown, and only one email goes out", async () => {
  const email = uniqueEmail("cooldown");
  const browser = newBrowser();
  const first = await browser.post("/auth/register", signUpBody(email));
  const second = await browser.post("/auth/register", signUpBody(email));
  assert.equal(first.status, 200);
  assert.equal(second.status, 429);
  assert.equal(second.body.error.code, "OTP_COOLDOWN");
  assert.ok(second.body.error.retryAfterSeconds > 0);
  assert.ok(Number(second.headers["retry-after"]) > 0);
  assert.equal(sentCodes.filter((entry) => entry.to === email).length, 1);
});

dbTest("only five codes per hour can be requested for one address", async () => {
  await withEnv({ OTP_RESEND_COOLDOWN_SECONDS: 0 }, async () => {
    const email = uniqueEmail("hourly");
    const browser = newBrowser();
    for (let i = 0; i < env.OTP_MAX_SENDS_PER_HOUR; i += 1) assert.equal((await browser.post("/auth/register", signUpBody(email))).status, 200);
    const refused = await browser.post("/auth/register", signUpBody(email));
    assert.equal(refused.status, 429);
    assert.equal(refused.body.error.code, "OTP_LIMIT");
    assert.equal(sentCodes.filter((entry) => entry.to === email).length, env.OTP_MAX_SENDS_PER_HOUR);
  });
});

dbTest("an hourly window that already ended never blocks a new code, even before the database cleanup has removed it", async () => {
  const email = uniqueEmail("stale-window");
  const longAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
  await Otps.create({ email, purpose: "signup", codeHash: "0".repeat(64), codeExpiresAt: longAgo, attempts: 5, sendCount: env.OTP_MAX_SENDS_PER_HOUR, lastSentAt: longAgo, windowStartedAt: longAgo, expiresAt: new Date(Date.now() + 60_000) });
  const res = await newBrowser().post("/auth/register", signUpBody(email));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const fresh = await Otps.findOne({ email }).lean();
  assert.equal(fresh.sendCount, 1, "a new window starts from one");
  assert.equal(fresh.attempts, 0);
  assert.ok(fresh.windowStartedAt > longAgo);
});

dbTest("the record outlives its newest code, so cleanup never cuts a code short", async () => {
  const email = uniqueEmail("ttl-covers-code");
  await newBrowser().post("/auth/register", signUpBody(email));
  const record = await Otps.findOne({ email }).lean();
  assert.ok(record.expiresAt.getTime() >= record.windowStartedAt.getTime() + 60 * 60 * 1000 + env.OTP_TTL_MINUTES * 60_000 - 1000);
});

dbTest("many simultaneous requests for one address send exactly one code", async () => {
  const email = uniqueEmail("race");
  const results = await Promise.all(Array.from({ length: 6 }, () => newBrowser().post("/auth/register", signUpBody(email))));
  assert.equal(results.filter((res) => res.status === 200).length, 1);
  assert.equal(results.filter((res) => res.status === 429).length, 5);
  assert.equal(sentCodes.filter((entry) => entry.to === email).length, 1);
  assert.equal(await Otps.countDocuments({ email }), 1);
});

dbTest("one right code used from several places at once creates one account", async () => {
  const email = uniqueEmail("double-submit");
  await newBrowser().post("/auth/register", signUpBody(email));
  const code = codeFor(email);
  const results = await Promise.all(Array.from({ length: 4 }, () => newBrowser().post("/auth/register/verify", { ...signUpBody(email), code })));
  assert.equal(results.filter((res) => res.status === 201).length, 1);
  assert.equal(await Users.countDocuments({ email }), 1);
});

dbTest("one IP address cannot ask for unlimited codes", async () => {
  const browser = newBrowser();
  const statuses: number[] = [];
  for (let i = 0; i < Number(process.env.OTP_MAX_SENDS_PER_IP_PER_HOUR) + 2; i += 1) statuses.push((await browser.post("/auth/register", signUpBody(uniqueEmail("ip-limit")))).status);
  assert.deepEqual(statuses.slice(0, 8), Array(8).fill(200));
  assert.deepEqual(statuses.slice(8), [429, 429]);
});

dbTest("an address that already has an account is refused with 409 ACCOUNT_EXISTS without creating an OTP or sending email", async () => {
  const email = uniqueEmail("existing");
  await Users.create({ name: "Existing", email, passwordHash: await passwordHash(password), status: "active", emailVerifiedAt: new Date() });
  const res = await newBrowser().post("/auth/register", signUpBody(email));
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, "ACCOUNT_EXISTS");
  assert.equal(await Otps.countDocuments({ email }), 0, "no OTP record should be created for existing accounts");
  assert.deepEqual(notices.filter((to) => to === email), []);
  assert.equal(codeFor(email), "", "no code was emailed");
  const guess = await newBrowser().post("/auth/register/verify", { ...signUpBody(email), code: "123456" });
  assert.equal(guess.status, 400, "nobody can take over an account with a guessed code");
  assert.equal(guess.body.error.code, "INVALID_OTP");
});

dbTest("temporary inboxes are refused before anything is sent or saved", async () => {
  const res = await newBrowser().post("/auth/register", signUpBody("bot@mailinator.com"));
  assert.equal(res.status, 422);
  assert.equal(sentCodes.filter((entry) => entry.to === "bot@mailinator.com").length, 0);
  assert.equal(await Otps.countDocuments({ email: "bot@mailinator.com" }), 0);
});

dbTest("the hidden honeypot field makes a bot look successful while nothing happens", async () => {
  const email = uniqueEmail("honeypot");
  const res = await newBrowser().post("/auth/register", signUpBody(email, { website: "http://spam.example" }));
  assert.equal(res.status, 200);
  assert.equal(sentCodes.filter((entry) => entry.to === email).length, 0);
  assert.equal(await Otps.countDocuments({ email }), 0);
  assert.equal(await Users.countDocuments({ email }), 0);
});

dbTest("an old account that never verified is activated by the code, with the password chosen now", async () => {
  const email = uniqueEmail("legacy");
  await Users.create({ name: "Old", email, passwordHash: await passwordHash("old-password-123456"), status: "pending_verification" });
  const browser = newBrowser();
  await browser.post("/auth/register", signUpBody(email));
  assert.match(codeFor(email), /^\d{6}$/, "a code is sent (not the 'already registered' notice)");
  const done = await browser.post("/auth/register/verify", { ...signUpBody(email), code: codeFor(email) });
  assert.equal(done.status, 201);
  assert.equal((await Users.findOne({ email })).status, "active");
  assert.equal((await newBrowser().post("/auth/login", { email, password })).status, 200);
  assert.equal((await newBrowser().post("/auth/login", { email, password: "old-password-123456" })).status, 401, "the earlier password no longer works");
  assert.equal(await Users.countDocuments({ email }), 1);
});

dbTest("a suspended account cannot be re-opened through sign-up", async () => {
  const email = uniqueEmail("suspended-signup");
  await Users.create({ name: "S", email, passwordHash: await passwordHash(password), status: "suspended" });
  const browser = newBrowser();
  const res = await browser.post("/auth/register", signUpBody(email));
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, "ACCOUNT_EXISTS");
  assert.equal(await Otps.countDocuments({ email }), 0);
  assert.equal(codeFor(email), "");
  assert.equal((await browser.post("/auth/register/verify", { ...signUpBody(email), code: "123456" })).status, 400);
  assert.equal((await Users.findOne({ email })).status, "suspended");
});

/* ------------------------------ mentor application ------------------------------ */

const applicationBody = (email: string, extra: object = {}) => ({
  name: "Asha Verma",
  email,
  roleTitle: "Backend Engineer",
  topics: "Node.js, MongoDB",
  bio: "I teach backend projects.",
  githubUrl: "https://github.com/asha",
  ...extra,
});

dbTest("asking for a mentor code checks the form but saves nothing", async () => {
  const email = uniqueEmail("mentor-nothing");
  const browser = newBrowser();
  const bad = await browser.post("/mentors/apply/code", applicationBody(email, { topics: "" }));
  assert.equal(bad.status, 422);
  assert.equal(codeFor(email, "mentor_apply"), "");
  const ok = await browser.post("/mentors/apply/code", applicationBody(email));
  assert.equal(ok.status, 200);
  assert.equal(await Applications.countDocuments({ email }), 0, "no application row before the code is entered");
  assert.match(codeFor(email, "mentor_apply"), /^\d{6}$/);
});

dbTest("a mentor application is saved only with the right code, and is marked as email-verified", async () => {
  const email = uniqueEmail("mentor-ok");
  const browser = newBrowser();
  await browser.post("/mentors/apply/code", applicationBody(email));
  const code = codeFor(email, "mentor_apply");

  const noCode = await browser.post("/mentors/apply", applicationBody(email));
  assert.equal(noCode.status, 422, "the code is required");
  const wrong = await browser.post("/mentors/apply", applicationBody(email, { code: wrongCode(code) }));
  assert.equal(wrong.status, 400);
  assert.equal(await Applications.countDocuments({ email }), 0);

  const done = await browser.post("/mentors/apply", applicationBody(email, { code }));
  assert.equal(done.status, 201);
  const saved = await Applications.findOne({ email }).lean();
  assert.equal(saved.status, "pending");
  assert.ok(saved.emailVerifiedAt, "the application remembers that the email was proven");
  assert.equal(await Otps.countDocuments({ email }), 0);

  const replay = await browser.post("/mentors/apply", applicationBody(email, { code }));
  assert.equal(replay.status, 400, "the code works once");
});

dbTest("a second application while one is under review is refused, even with a valid code", async () => {
  await withEnv({ OTP_RESEND_COOLDOWN_SECONDS: 0 }, async () => {
    const email = uniqueEmail("mentor-dup");
    const browser = newBrowser();
    await browser.post("/mentors/apply/code", applicationBody(email));
    assert.equal((await browser.post("/mentors/apply", applicationBody(email, { code: codeFor(email, "mentor_apply") }))).status, 201);
    await browser.post("/mentors/apply/code", applicationBody(email));
    const second = await browser.post("/mentors/apply", applicationBody(email, { code: codeFor(email, "mentor_apply") }));
    assert.equal(second.status, 409);
    assert.equal(second.body.error.code, "APPLICATION_EXISTS");
    assert.equal(await Applications.countDocuments({ email }), 1);
  });
});

dbTest("the mentor honeypot saves nothing and sends nothing", async () => {
  const email = uniqueEmail("mentor-honeypot");
  const browser = newBrowser();
  assert.equal((await browser.post("/mentors/apply/code", applicationBody(email, { website: "x" }))).status, 200);
  assert.equal((await browser.post("/mentors/apply", applicationBody(email, { website: "x", code: "123456" }))).status, 201);
  assert.equal(sentCodes.filter((entry) => entry.to === email).length, 0);
  assert.equal(await Applications.countDocuments({ email }), 0);
});

/* --------------- regressions: operators were broken by sanitizeFilter ----------------- */

const signIn = async (email: string, pass: string) => {
  const browser = newBrowser();
  const res = await browser.post("/auth/login", { email, password: pass });
  return { browser, res };
};

dbTest("the password-reset link works (it used to answer 'not found' for everyone)", async () => {
  const email = uniqueEmail("reset");
  await Users.create({ name: "R", email, passwordHash: await passwordHash("old-password-123456"), status: "active", emailVerifiedAt: new Date() });
  const browser = newBrowser();
  assert.equal((await browser.post("/auth/forgot-password", { email })).status, 200);
  const link = resetLinks.filter((entry) => entry.to === email).at(-1);
  assert.ok(link, "a reset email was produced");
  const token = new URL(link.url).searchParams.get("token");

  const reset = await browser.post("/auth/reset-password", { token, password: "brand-new-password-987" });
  assert.equal(reset.status, 200);
  assert.equal((await signIn(email, "brand-new-password-987")).res.status, 200);
  assert.equal((await signIn(email, "old-password-123456")).res.status, 401);
  assert.equal((await browser.post("/auth/reset-password", { token, password: "another-password-12345" })).status, 400, "the link works once");
});

dbTest("a reset link requested before a suspension cannot switch the account back on", async () => {
  const email = uniqueEmail("reset-suspended");
  const user = await Users.create({ name: "S", email, passwordHash: await passwordHash("old-password-123456"), status: "active", emailVerifiedAt: new Date() });
  const browser = newBrowser();
  await browser.post("/auth/forgot-password", { email });
  const token = new URL(resetLinks.filter((entry) => entry.to === email).at(-1)!.url).searchParams.get("token");
  await Users.updateOne({ _id: user._id }, { $set: { status: "suspended" } });
  const reset = await browser.post("/auth/reset-password", { token, password: "brand-new-password-987" });
  assert.equal(reset.status, 400);
  assert.equal((await Users.findById(user._id)).status, "suspended");
});

dbTest("signed-in pages that use '$in' / '$gt' filters answer instead of 'not found'", async () => {
  const email = uniqueEmail("export");
  await Users.create({ name: "E", email, passwordHash: await passwordHash(password), status: "active", emailVerifiedAt: new Date() });
  const { browser, res } = await signIn(email, password);
  assert.equal(res.status, 200);
  for (const path of ["/auth/data-export", "/community/me", "/learning/resume"]) {
    const page = await browser.get(path);
    assert.equal(page.status, 200, `${path} should answer 200, got ${page.status}`);
  }
});

test("the old link-based verification endpoints are gone", async (t) => {
  if (!ready) return t.skip("MongoDB is not reachable");
  const browser = newBrowser();
  assert.equal((await browser.post("/auth/verify-email", { token: "x".repeat(40) })).status, 404);
  assert.equal((await browser.post("/auth/resend-verification", { email: "a@example.test" })).status, 404);
});

dbTest("deleting a mentor account blocks active courses and preserves archived courses without hard-deleting student history (needs a replica set, like Atlas)", async () => {
  if (!isReplicaSet) return void console.log("    (skipped: start MongoDB as a replica set to run the account-deletion check)");
  const email = uniqueEmail("delete-me");
  const user = await Users.create({ name: "Del", email, role: "mentor", passwordHash: await passwordHash(password), status: "active", emailVerifiedAt: new Date() });
  const { Types } = mongoose;
  const [mentorId, courseId, lessonId] = [new Types.ObjectId(), new Types.ObjectId(), new Types.ObjectId()];
  const raw = (name: string) => mongoose.model(name).collection;
  await raw("Mentor").insertOne({ _id: mentorId, userId: user._id, name: "Del", slug: `del-${Date.now()}`, title: "Mentor", bio: "Bio" });
  await raw("Course").insertOne({ _id: courseId, mentorId, slug: `del-c-${Date.now()}`, title: "Course", tagline: "Tag", description: "Desc", archivedAt: null });
  await raw("Lesson").insertOne({ _id: lessonId, courseId });
  await Otps.create({ email, purpose: "signup", codeHash: "0".repeat(64), codeExpiresAt: new Date(Date.now() + 60_000), attempts: 0, sendCount: 1, lastSentAt: new Date(), windowStartedAt: new Date(), expiresAt: new Date(Date.now() + 3_600_000) });

  const { browser, res } = await signIn(email, password);
  assert.equal(res.status, 200);
  const blocked = await browser.delete("/auth/account", { confirmation: "DELETE", currentPassword: password });
  assert.equal(blocked.status, 409, JSON.stringify(blocked.body));
  assert.equal(blocked.body?.error?.code, "MENTOR_HAS_ACTIVE_COURSES");
  assert.equal(await Users.countDocuments({ _id: user._id }), 1);

  await raw("Course").updateOne({ _id: courseId }, { $set: { archivedAt: new Date(), isPublished: false } });
  const deleted = await browser.delete("/auth/account", { confirmation: "DELETE", currentPassword: password });
  assert.equal(deleted.status, 200, JSON.stringify(deleted.body));

  assert.equal(await Users.countDocuments({ _id: user._id }), 0);
  assert.equal(await raw("Mentor").countDocuments({ _id: mentorId }), 0);
  const retained = await raw("Course").findOne({ _id: courseId });
  assert.ok(retained, "archived course remains recoverable without orphaned live deletion");
  assert.equal(retained.mentorId, null);
  assert.equal(await raw("Lesson").countDocuments({ _id: lessonId }), 1);
  assert.equal(await Otps.countDocuments({ email }), 0);
});
