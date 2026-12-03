import assert from "node:assert/strict";
import test from "node:test";

process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
process.env.MONGODB_URI ??= "mongodb://127.0.0.1:27017/unused";

const load = async () => {
  const { env } = await import("../src/config/env.js");
  const { requireAdminAccess, isAdminAllowed } = await import("../src/middlewares/rbac.js");
  const { UserRole } = await import("../src/models/User.model.js");
  return { env, requireAdminAccess, isAdminAllowed, UserRole };
};

function mockResponse() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown = null;
  const res = {
    setHeader(key: string, value: string) {
      headers[key.toLowerCase()] = value;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      body = payload;
      return res;
    },
  };
  return { res: res as never, headers, getStatus: () => statusCode, getBody: () => body };
}

test("requireAdminAccess rejects unauthenticated callers with 401 and no-store cache headers", async () => {
  const { requireAdminAccess } = await load();
  const { res, headers, getStatus, getBody } = mockResponse();
  let nextCalled = false;

  requireAdminAccess({ path: "/courses", ip: "127.0.0.1" } as never, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(getStatus(), 401);
  assert.equal(headers["cache-control"], "private, no-store, max-age=0");
  assert.equal(headers["x-robots-tag"], "noindex, nofollow");
  assert.deepEqual(getBody(), {
    ok: false,
    error: { code: "UNAUTHENTICATED", message: "Authentication is required." },
  });
});

test("requireAdminAccess rejects students and non-allowlisted admin emails with 403", async () => {
  const { env, requireAdminAccess, isAdminAllowed, UserRole } = await load();
  const prevEmails = [...env.ADMIN_EMAILS];
  const prevIps = [...env.ADMIN_ALLOWED_IPS];

  try {
    env.ADMIN_EMAILS.clear();
    env.ADMIN_EMAILS.add("owner@example.test");
    env.ADMIN_ALLOWED_IPS.clear();

    assert.equal(isAdminAllowed("owner@example.test", UserRole.STUDENT), false);
    assert.equal(isAdminAllowed("rogue@example.test", UserRole.ADMIN), false);
    assert.equal(isAdminAllowed("owner@example.test", UserRole.ADMIN), true);

    const { res: r1, getStatus: s1 } = mockResponse();
    let next1 = false;
    requireAdminAccess(
      { path: "/courses", ip: "127.0.0.1", user: { id: "u1", email: "student@example.test", role: UserRole.STUDENT, permissions: [], tokenVersion: 0 } } as never,
      r1,
      () => { next1 = true; }
    );
    assert.equal(next1, false);
    assert.equal(s1(), 403);

    const { res: r2, getStatus: s2 } = mockResponse();
    let next2 = false;
    requireAdminAccess(
      { path: "/courses", ip: "127.0.0.1", user: { id: "u2", email: "rogue@example.test", role: UserRole.ADMIN, permissions: [], tokenVersion: 0 } } as never,
      r2,
      () => { next2 = true; }
    );
    assert.equal(next2, false);
    assert.equal(s2(), 403);
  } finally {
    env.ADMIN_EMAILS.clear();
    for (const e of prevEmails) env.ADMIN_EMAILS.add(e);
    env.ADMIN_ALLOWED_IPS.clear();
    for (const ip of prevIps) env.ADMIN_ALLOWED_IPS.add(ip);
  }
});

test("requireAdminAccess enforces optional ADMIN_ALLOWED_IPS and normalizes IPv4-mapped IPv6", async () => {
  const { env, requireAdminAccess, UserRole } = await load();
  const prevEmails = [...env.ADMIN_EMAILS];
  const prevIps = [...env.ADMIN_ALLOWED_IPS];

  try {
    env.ADMIN_EMAILS.clear();
    env.ADMIN_EMAILS.add("owner@example.test");
    env.ADMIN_ALLOWED_IPS.clear();
    env.ADMIN_ALLOWED_IPS.add("203.0.113.10");

    const { res: blockedRes, getStatus: blockedStatus } = mockResponse();
    let blockedNext = false;
    requireAdminAccess(
      { path: "/courses", ip: "198.51.100.5", user: { id: "u1", email: "owner@example.test", role: UserRole.ADMIN, permissions: [], tokenVersion: 0 } } as never,
      blockedRes,
      () => { blockedNext = true; }
    );
    assert.equal(blockedNext, false);
    assert.equal(blockedStatus(), 403);

    const { res: okRes } = mockResponse();
    let okNext = false;
    requireAdminAccess(
      { path: "/courses", ip: "::ffff:203.0.113.10", user: { id: "u1", email: "owner@example.test", role: UserRole.ADMIN, permissions: [], tokenVersion: 0 } } as never,
      okRes,
      () => { okNext = true; }
    );
    assert.equal(okNext, true);
  } finally {
    env.ADMIN_EMAILS.clear();
    for (const e of prevEmails) env.ADMIN_EMAILS.add(e);
    env.ADMIN_ALLOWED_IPS.clear();
    for (const ip of prevIps) env.ADMIN_ALLOWED_IPS.add(ip);
  }
});
