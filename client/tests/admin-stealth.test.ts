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

test("checkAdminWithToken denies visitors with no credentials and defers only when refresh hint exists", async () => {
  assert.deepEqual(await checkAdminWithToken(undefined, false), { state: "denied" });
  assert.deepEqual(await checkAdminWithToken("   ", false), { state: "denied" });
  assert.deepEqual(await checkAdminWithToken(undefined, true), { state: "needs_refresh" });
});
