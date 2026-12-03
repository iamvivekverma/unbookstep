import assert from "node:assert/strict";
import test from "node:test";

// Read lazily by the disposable-email check, so set it before the first call.
process.env.BLOCKED_EMAIL_DOMAINS = "bots.example, @Spam-Farm.test";

import { isDisposableEmail } from "../src/utils/email-domain.js";
import { otpCode } from "../src/validators/common.validators.js";
import { registerSchema, registerVerifySchema } from "../src/validators/auth.validators.js";
import { mentorApplicationCodeRequestSchema, mentorApplicationSchema } from "../src/validators/mentor.validators.js";

const goodPassword = "a-long-test-password-123";

test("throw-away mailbox providers are recognised, including subdomains and different casing", () => {
  assert.equal(isDisposableEmail("bot@mailinator.com"), true);
  assert.equal(isDisposableEmail("bot@inbox.mailinator.com"), true);
  assert.equal(isDisposableEmail("BOT@YOPMAIL.COM"), true);
});

test("normal providers are not mistaken for throw-away ones", () => {
  assert.equal(isDisposableEmail("student@gmail.com"), false);
  assert.equal(isDisposableEmail("student@college.ac.in"), false);
  // Only whole domains count, never a substring of a longer name.
  assert.equal(isDisposableEmail("student@notmailinator.com"), false);
  assert.equal(isDisposableEmail("student@mailinator.com.example.org"), false);
});

test("BLOCKED_EMAIL_DOMAINS adds your own domains without a code change", () => {
  assert.equal(isDisposableEmail("x@bots.example"), true);
  assert.equal(isDisposableEmail("x@spam-farm.test"), true);
});

test("the code must be exactly six digits", () => {
  for (const ok of ["123456", "000000", " 123456 "]) assert.equal(otpCode.safeParse(ok).success, true, ok);
  for (const bad of ["12345", "1234567", "12a456", "", "123 456", "１２３４５６"]) assert.equal(otpCode.safeParse(bad).success, false, bad);
});

test("sign-up step 1 checks every field but needs no code", () => {
  assert.equal(registerSchema.safeParse({ name: "Asha", email: "asha@example.com", password: goodPassword }).success, true);
  assert.equal(registerSchema.safeParse({ name: "Asha", email: "asha@example.com", password: "short" }).success, false);
  assert.equal(registerSchema.safeParse({ name: "", email: "asha@example.com", password: goodPassword }).success, false);
});

test("sign-up refuses a temporary inbox before any email is sent", () => {
  const result = registerSchema.safeParse({ name: "Bot", email: "bot@mailinator.com", password: goodPassword });
  assert.equal(result.success, false);
  assert.match(JSON.stringify(result.error?.issues), /permanent email/i);
});

test("sign-up step 2 requires the code and nothing unexpected", () => {
  const base = { name: "Asha", email: "asha@example.com", password: goodPassword };
  assert.equal(registerVerifySchema.safeParse(base).success, false);
  assert.equal(registerVerifySchema.safeParse({ ...base, code: "123456" }).success, true);
  assert.equal(registerVerifySchema.safeParse({ ...base, code: "123456", role: "admin" }).success, false);
});

test("the hidden honeypot field is allowed through validation so the API can quietly ignore the request", () => {
  assert.equal(registerSchema.safeParse({ name: "Bot", email: "bot@example.com", password: goodPassword, website: "http://spam.example" }).success, true);
});

const application = { name: "Asha Verma", email: "asha@example.com", topics: "Node.js, MongoDB", bio: "I teach backend projects." };

test("a mentor application cannot be submitted without the emailed code", () => {
  assert.equal(mentorApplicationSchema.safeParse(application).success, false);
  assert.equal(mentorApplicationSchema.safeParse({ ...application, code: "123456" }).success, true);
});

test("asking for a mentor code validates the whole form, so nobody is emailed for a form that would be refused", () => {
  assert.equal(mentorApplicationCodeRequestSchema.safeParse(application).success, true);
  assert.equal(mentorApplicationCodeRequestSchema.safeParse({ ...application, topics: "" }).success, false);
  assert.equal(mentorApplicationCodeRequestSchema.safeParse({ ...application, email: "bot@mailinator.com" }).success, false);
  assert.equal(mentorApplicationCodeRequestSchema.safeParse({ ...application, githubUrl: "javascript:alert(1)" }).success, false);
});
