import test from "node:test";
import assert from "node:assert/strict";
import { httpUrl, youtubeId } from "../src/validators/common.validators.js";

test("httpUrl only accepts http(s) links", () => {
  assert.equal(httpUrl.safeParse("https://example.com/profile").success, true);
  assert.equal(httpUrl.safeParse("http://example.com").success, true);
  assert.equal(httpUrl.safeParse("javascript:alert(1)").success, false);
  assert.equal(httpUrl.safeParse("ftp://example.com/file").success, false);
  assert.equal(httpUrl.safeParse("not a url").success, false);
});

test("youtubeId wants the 11-character video id, not a pasted link", () => {
  assert.equal(youtubeId.safeParse("dQw4w9WgXcQ").success, true);
  assert.equal(youtubeId.safeParse("https://youtu.be/dQw4w9WgXcQ").success, false);
  assert.equal(youtubeId.safeParse("short").success, false);
});
