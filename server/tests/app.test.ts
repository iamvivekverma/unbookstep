import assert from "node:assert/strict";
import test from "node:test";
import request from "supertest";

process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
process.env.MONGODB_URI ??= "mongodb://127.0.0.1:27017/unused";

const loadApp = async () => {
  const { createApp } = await import("../src/app.js");
  return createApp();
};

test("liveness is public and has the standard response envelope", async () => {
  const app = await loadApp();
  const response = await request(app).get("/api/v1/health/live").expect(200);
  assert.equal(response.body.ok, true);
  assert.equal(response.body.data.status, "live");
});

test("a CSRF token is issued before a browser mutation", async () => {
  const app = await loadApp();
  const response = await request(app).get("/api/v1/auth/csrf").expect(200);
  assert.equal(response.body.ok, true);
  assert.equal(typeof response.body.data.csrfToken, "string");
  assert.ok(response.headers["set-cookie"]?.some((cookie: string) => cookie.startsWith("csrfToken=")));
});

test("cross-site or tokenless mutations are rejected before they reach services", async () => {
  const app = await loadApp();
  const response = await request(app)
    .post("/api/v1/auth/register")
    .send({ name: "Test Member", email: "member@example.com", password: "correct-horse-battery-staple" })
    .expect(403);
  assert.equal(response.body.ok, false);
  assert.equal(response.body.error.code, "CSRF_REJECTED");
});

test("unknown endpoints never leak internal routing details", async () => {
  const app = await loadApp();
  const response = await request(app).get("/api/v1/not-a-real-endpoint").expect(404);
  assert.deepEqual(response.body, { ok: false, error: { code: "NOT_FOUND", message: "Endpoint not found." } });
});
