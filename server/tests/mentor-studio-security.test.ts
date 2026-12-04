import assert from "node:assert/strict";
import test from "node:test";

process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
process.env.MONGODB_URI ??= "mongodb://127.0.0.1:27017/unused";

test("detectSafeImageMime allows raster PNG, JPEG, GIF, WEBP and rejects SVG or unknown bytes", async () => {
  const { detectSafeImageMime } = await import("../src/controllers/media.controller.js");

  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  const gif = Buffer.from("GIF89a\x01\x00\x01\x00\x00\x00");
  const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0x12, 0x00, 0x00, 0x00]), Buffer.from("WEBP")]);
  const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");

  assert.equal(detectSafeImageMime(png), "image/png");
  assert.equal(detectSafeImageMime(jpg), "image/jpeg");
  assert.equal(detectSafeImageMime(gif), "image/gif");
  assert.equal(detectSafeImageMime(webp), "image/webp");
  assert.equal(detectSafeImageMime(svg), null);
  assert.equal(detectSafeImageMime(Buffer.from("tiny")), null);
});

test("mentorApplicationSchema enforces permanentEmail, accepts subscribers, and rejects unknown honeypot aliases", async () => {
  const { mentorApplicationSchema } = await import("../src/validators/mentor.validators.js");

  const valid = mentorApplicationSchema.safeParse({
    name: "Aarav Mehta",
    email: "aarav@gmail.com",
    topics: "Distributed Systems, Go",
    subscribers: "25K Subscribers",
    code: "123456",
  });
  assert.equal(valid.success, true);

  const disposable = mentorApplicationSchema.safeParse({
    name: "Aarav Mehta",
    email: "test@mailinator.com",
    topics: "Distributed Systems, Go",
    code: "123456",
  });
  assert.equal(disposable.success, false);

  const wrongHoneypotKey = mentorApplicationSchema.safeParse({
    name: "Aarav Mehta",
    email: "aarav@gmail.com",
    topics: "Distributed Systems, Go",
    code: "123456",
    trap: "spam-bot",
  });
  assert.equal(wrongHoneypotKey.success, false);
});

test("AuthController.checkAdminGate rejects missing or invalid ub_admin_gate cookies without DB calls", async () => {
  const { AuthController } = await import("../src/controllers/auth.controller.js");
  const cleared: string[] = [];
  let statusCode = 200;
  let body: unknown = null;
  const res = {
    setHeader() {},
    clearCookie(name: string) {
      cleared.push(name);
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

  await AuthController.checkAdminGate({ cookies: {} } as never, res as never);
  assert.equal(statusCode, 401);
  assert.equal((body as { error?: { code?: string } }).error?.code, "UNAUTHENTICATED");

  statusCode = 200;
  body = null;
  await AuthController.checkAdminGate({ cookies: { ub_admin_gate: "forged.jwt.token" } } as never, res as never);
  assert.equal(statusCode, 401);
  assert.equal(cleared.includes("ub_admin_gate"), true);
});

test("CourseService.create blocks reserved 'mine' slug and mentor empty self-publishing", async () => {
  const { CourseService } = await import("../src/services/course.service.js");
  const { UserRole } = await import("../src/models/User.model.js");

  await assert.rejects(
    () =>
      CourseService.create(
        { slug: "mine", title: "X", tagline: "Y", description: "Z", isPublished: false, order: 0, language: "Hindi", format: "both" },
        { id: "507f1f77bcf86cd799439011", role: UserRole.MENTOR }
      ),
    (err: any) => err?.code === "COURSE_SLUG_TAKEN"
  );

  await assert.rejects(
    () =>
      CourseService.create(
        { slug: "valid-course", title: "X", tagline: "Y", description: "Z", isPublished: true, order: 0, language: "Hindi", format: "both" },
        { id: "507f1f77bcf86cd799439011", role: UserRole.MENTOR }
      ),
    (err: any) => err?.code === "COURSE_NEEDS_LESSONS"
  );
});
