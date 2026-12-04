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

test("startRegistration rejects active and suspended accounts with 409 ACCOUNT_EXISTS without issuing an OTP", async () => {
  process.env.MONGODB_URI ??= "mongodb://127.0.0.1:27017/unused";
  const [{ AuthService }, { OtpService }, { EmailService }, { UserModel, UserStatus }] = await Promise.all([
    import("../src/services/auth.service.js"),
    import("../src/services/otp.service.js"),
    import("../src/services/email.service.js"),
    import("../src/models/User.model.js"),
  ]);

  const originalFindOne = UserModel.findOne.bind(UserModel);
  const originalIssue = OtpService.issue.bind(OtpService);
  const originalSendOtp = EmailService.sendOtpEmail.bind(EmailService);
  const originalSendExists = EmailService.sendAccountExistsEmail.bind(EmailService);

  let issuedCount = 0;
  let sentOtpCount = 0;
  let sentExistsCount = 0;
  OtpService.issue = async () => {
    issuedCount += 1;
    return { code: "123456", recordId: "000000000000000000000001" as never, resendAfterSeconds: 60, expiresInMinutes: 10 };
  };
  EmailService.sendOtpEmail = async () => {
    sentOtpCount += 1;
  };
  EmailService.sendAccountExistsEmail = async () => {
    sentExistsCount += 1;
  };

  try {
    for (const status of [UserStatus.ACTIVE, UserStatus.SUSPENDED]) {
      UserModel.findOne = (() => ({
        select: async () => ({ name: "Existing", status }),
      })) as never;
      await assert.rejects(
        () => AuthService.startRegistration({ name: "Existing", email: "Existing@Example.com" }),
        (error: unknown) => {
          const e = error as { statusCode?: number; code?: string };
          return e.statusCode === 409 && e.code === "ACCOUNT_EXISTS";
        }
      );
    }
    assert.equal(issuedCount, 0);
    assert.equal(sentOtpCount, 0);
    assert.equal(sentExistsCount, 0);

    UserModel.findOne = (() => ({
      select: async () => ({ name: "Pending", status: UserStatus.PENDING_VERIFICATION }),
    })) as never;
    const res = await AuthService.startRegistration({ name: "Pending", email: "pending@example.com" });
    assert.equal(res.expiresInMinutes, 10);
    assert.equal(issuedCount, 1);
    assert.equal(sentOtpCount, 1);
  } finally {
    UserModel.findOne = originalFindOne;
    OtpService.issue = originalIssue;
    EmailService.sendOtpEmail = originalSendOtp;
    EmailService.sendAccountExistsEmail = originalSendExists;
  }
});

test("EmailService.sendOtpEmail attaches a plain-text alternative alongside HTML when SMTP sends", async () => {
  process.env.MONGODB_URI ??= "mongodb://127.0.0.1:27017/unused";
  const { EmailService } = await import("../src/services/email.service.js");
  const service = EmailService as unknown as {
    getTransporter: () => { sendMail: (mail: Record<string, unknown>) => Promise<void> } | null;
  };
  const originalGetTransporter = service.getTransporter;
  let captured: Record<string, unknown> | null = null;
  service.getTransporter = () => ({
    sendMail: async (mail: Record<string, unknown>) => {
      captured = mail;
    },
  });

  try {
    await EmailService.sendOtpEmail({ to: "student@example.com", code: "654321", purpose: "signup", name: "Riya", ttlMinutes: 10 });
    assert.ok(captured);
    assert.match(String((captured as Record<string, unknown>).text), /Verification code:\s*654321/);
    assert.match(String((captured as Record<string, unknown>).html), /654321/);
  } finally {
    service.getTransporter = originalGetTransporter;
  }
});
