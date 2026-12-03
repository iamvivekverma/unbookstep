import assert from "node:assert/strict";
import test from "node:test";
import { OTP_LENGTH, cleanOtp, isCompleteOtp, toAsciiDigits } from "../src/lib/otp";

test("a code typed or pasted in any common shape becomes six plain digits", () => {
  assert.equal(OTP_LENGTH, 6);
  assert.equal(cleanOtp("123456"), "123456");
  assert.equal(cleanOtp(" 123 456 "), "123456");
  assert.equal(cleanOtp("123-456"), "123456");
  assert.equal(cleanOtp("code: 654321."), "654321");
});

test("extra digits are dropped and letters are ignored", () => {
  assert.equal(cleanOtp("12345678"), "123456");
  assert.equal(cleanOtp("ab12cd34"), "1234");
  assert.equal(cleanOtp(""), "");
});

test("Hindi, Bengali, Tamil and full-width digits work exactly like 0-9", () => {
  assert.equal(toAsciiDigits("०१२३४५६७८९"), "0123456789");
  assert.equal(cleanOtp("१२३४५६"), "123456");
  assert.equal(cleanOtp("১২৩৪৫৬"), "123456");
  assert.equal(cleanOtp("௧௨௩௪௫௬"), "123456");
  assert.equal(cleanOtp("１２３４５６"), "123456");
  assert.equal(cleanOtp("12३456"), "123456"); // mixed scripts
});

test("only a complete code counts as complete", () => {
  assert.equal(isCompleteOtp("12345"), false);
  assert.equal(isCompleteOtp("123456"), true);
  assert.equal(isCompleteOtp("१२३४५६"), true);
});
