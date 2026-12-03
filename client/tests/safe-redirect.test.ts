import test from "node:test";
import assert from "node:assert/strict";
import { safeReturnTo } from "../src/lib/safe-redirect";
import { parseApiDate } from "../src/lib/date";

test("safeReturnTo keeps normal in-site paths", () => {
  assert.equal(safeReturnTo("/courses/mern-stack"), "/courses/mern-stack");
  assert.equal(safeReturnTo("/community?tag=help"), "/community?tag=help");
});

test("safeReturnTo refuses anything that could leave the site", () => {
  assert.equal(safeReturnTo("//evil.example"), "/courses");
  assert.equal(safeReturnTo("/\\evil.example"), "/courses");
  assert.equal(safeReturnTo("https://evil.example"), "/courses");
  assert.equal(safeReturnTo("javascript:alert(1)"), "/courses");
  assert.equal(safeReturnTo(""), "/courses");
  assert.equal(safeReturnTo(null), "/courses");
  assert.equal(safeReturnTo(undefined), "/courses");
});

test("parseApiDate reads the ISO dates the API sends", () => {
  assert.equal(parseApiDate("2026-11-14T10:00:00.000Z").toISOString(), "2026-11-14T10:00:00.000Z");
  assert.equal(parseApiDate("2026-11-14T15:30:00+05:30").toISOString(), "2026-11-14T10:00:00.000Z");
});

test("parseApiDate still accepts the old space-separated UTC format", () => {
  assert.equal(parseApiDate("2026-11-14 10:00:00").toISOString(), "2026-11-14T10:00:00.000Z");
});
