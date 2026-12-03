import assert from "node:assert/strict";
import test from "node:test";

process.env.NODE_ENV = "test";
process.env.MONGODB_URI ??= "mongodb://127.0.0.1:27017/unused";

const load = async () => {
  const { default: request } = await import("supertest");
  const { createApp, createProxyMisconfigurationWarning } = await import("../src/app.js");
  return { request, app: createApp(), createProxyMisconfigurationWarning };
};

test("malformed JSON is a 400 the caller can fix, not a 500", async () => {
  const { request, app } = await load();
  const response = await request(app).post("/api/v1/auth/login").set("Content-Type", "application/json").send("{not json").expect(400);
  assert.equal(response.body.ok, false);
  assert.equal(response.body.error.code, "BAD_REQUEST");
});

test("an oversized body is a 413", async () => {
  const { request, app } = await load();
  const response = await request(app).post("/api/v1/auth/login").send({ pad: "x".repeat(1_200_000) }).expect(413);
  assert.equal(response.body.error.code, "PAYLOAD_TOO_LARGE");
});

test("a blocked browser origin is a 403, not a server error", async () => {
  const { request, app } = await load();
  const response = await request(app).get("/api/v1/health/live").set("Origin", "https://evil.example").expect(403);
  assert.equal(response.body.error.code, "CORS_REJECTED");
});

test("the real front end origin is still allowed", async () => {
  const { request, app } = await load();
  const { env } = await import("../src/config/env.js");
  await request(app).get("/api/v1/health/live").set("Origin", env.CLIENT_ORIGIN).expect(200);
});

test("a proxy in front of an API that trusts none is reported once", async () => {
  const { createProxyMisconfigurationWarning } = await load();
  const warnings: string[] = [];
  const middleware = createProxyMisconfigurationWarning(0, (message) => warnings.push(message));
  const next = () => undefined;
  const fakeRequest = (headers: Record<string, string>) => ({ headers }) as never;

  middleware(fakeRequest({}), {} as never, next);
  assert.equal(warnings.length, 0, "no forwarded header, nothing to warn about");
  middleware(fakeRequest({ "x-forwarded-for": "203.0.113.9" }), {} as never, next);
  middleware(fakeRequest({ "x-forwarded-for": "203.0.113.10" }), {} as never, next);
  assert.equal(warnings.length, 1, "warns once, not on every request");

  const configured: string[] = [];
  createProxyMisconfigurationWarning(1, (message) => configured.push(message))(fakeRequest({ "x-forwarded-for": "203.0.113.9" }), {} as never, next);
  assert.equal(configured.length, 0, "a correctly configured proxy is silent");
});
