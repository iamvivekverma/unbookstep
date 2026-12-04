import assert from "node:assert/strict";
import test from "node:test";
import robots from "../src/app/robots";
import { checkAdminWithToken } from "../src/lib/admin-check";

test("robots.txt does not disclose hidden admin routes", () => {
  const result = robots();
  const rules = Array.isArray(result.rules) ? result.rules : [result.rules];
  const disallowed = rules.flatMap((rule) => (Array.isArray(rule.disallow) ? rule.disallow : rule.disallow ? [rule.disallow] : []));
  assert.equal(disallowed.some((entry) => entry.includes("admin")), false);
});

test("checkAdminWithToken denies visitors with no credentials or forged tokens and fails closed on errors", async () => {
  assert.deepEqual(await checkAdminWithToken(undefined, undefined), { state: "denied" });
  assert.deepEqual(await checkAdminWithToken("   ", ""), { state: "denied" });

  // Spoofed/unverified gate cookie is rejected when /auth/admin-gate refuses it
  const rejectFetch = (async () =>
    new Response(JSON.stringify({ ok: false }), { status: 401 })) as unknown as typeof fetch;
  assert.deepEqual(await checkAdminWithToken(undefined, "forged-cookie", rejectFetch), { state: "denied" });

  // Network/backend errors must fail closed (never needs_refresh)
  const throwingFetch = (async () => {
    throw new Error("network down");
  }) as unknown as typeof fetch;
  assert.deepEqual(await checkAdminWithToken(undefined, "some-cookie", throwingFetch), { state: "denied" });

  // Only a backend-verified signed admin gate cookie yields needs_refresh
  const verifiedGateFetch = (async (url: string) => {
    assert.ok(String(url).endsWith("/auth/admin-gate"));
    return new Response(JSON.stringify({ ok: true, data: { canRefresh: true } }), { status: 200 });
  }) as unknown as typeof fetch;
  assert.deepEqual(await checkAdminWithToken(undefined, "signed-admin-gate", verifiedGateFetch), { state: "needs_refresh" });
});
