import assert from "node:assert/strict";
import test from "node:test";

process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
process.env.MONGODB_URI ??= "mongodb://127.0.0.1:27017/unused";

function mockResponse() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown = null;
  const res = {
    setHeader(key: string, value: string) {
      headers[key.toLowerCase()] = value;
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
  return { res: res as never, headers, getStatus: () => statusCode, getBody: () => body };
}

test("requireRole enforces ADMIN_EMAILS and ADMIN_ALLOWED_IPS even on shared mentor/studio routes", async () => {
  const { env } = await import("../src/config/env.js");
  const { requireRole } = await import("../src/middlewares/rbac.js");
  const { UserRole } = await import("../src/models/User.model.js");

  const prevEmails = [...env.ADMIN_EMAILS];
  const prevIps = [...env.ADMIN_ALLOWED_IPS];

  try {
    env.ADMIN_EMAILS.clear();
    env.ADMIN_EMAILS.add("admin@example.test");
    env.ADMIN_ALLOWED_IPS.clear();
    env.ADMIN_ALLOWED_IPS.add("203.0.113.10");

    const guard = requireRole(UserRole.MENTOR, UserRole.ADMIN);

    const rogue = mockResponse();
    let rogueNext = false;
    guard(
      { path: "/mine", ip: "203.0.113.10", user: { id: "u1", email: "rogue@example.test", role: UserRole.ADMIN, permissions: [], tokenVersion: 0 } } as never,
      rogue.res,
      () => { rogueNext = true; }
    );
    assert.equal(rogueNext, false);
    assert.equal(rogue.getStatus(), 403);

    const wrongIp = mockResponse();
    let wrongIpNext = false;
    guard(
      { path: "/mine", ip: "198.51.100.77", user: { id: "u2", email: "admin@example.test", role: UserRole.ADMIN, permissions: [], tokenVersion: 0 } } as never,
      wrongIp.res,
      () => { wrongIpNext = true; }
    );
    assert.equal(wrongIpNext, false);
    assert.equal(wrongIp.getStatus(), 403);

    const okAdmin = mockResponse();
    let okAdminNext = false;
    guard(
      { path: "/mine", ip: "::ffff:203.0.113.10", user: { id: "u2", email: "admin@example.test", role: UserRole.ADMIN, permissions: [], tokenVersion: 0 } } as never,
      okAdmin.res,
      () => { okAdminNext = true; }
    );
    assert.equal(okAdminNext, true);

    const mentor = mockResponse();
    let mentorNext = false;
    guard(
      { path: "/mine", ip: "198.51.100.77", user: { id: "u3", email: "mentor@example.test", role: UserRole.MENTOR, permissions: [], tokenVersion: 0 } } as never,
      mentor.res,
      () => { mentorNext = true; }
    );
    assert.equal(mentorNext, true, "mentors are not restricted by ADMIN_ALLOWED_IPS");
  } finally {
    env.ADMIN_EMAILS.clear();
    for (const e of prevEmails) env.ADMIN_EMAILS.add(e);
    env.ADMIN_ALLOWED_IPS.clear();
    for (const ip of prevIps) env.ADMIN_ALLOWED_IPS.add(ip);
  }
});

test("remapSyllabusLessonTags drops deleted lesson tags cleanly without leaving dangling links", async () => {
  const { remapSyllabusLessonTags } = await import("../src/utils/lesson-content.js");
  const md = "## M1\n- Topic one [v2]\n- Multi topic [v2] [v3] [v4]\n- Range topic [v1-4]\n- Keep same [v5]";
  const cleaned = remapSyllabusLessonTags(md, new Map([[2, 0]]));
  assert.equal(cleaned, "## M1\n- Topic one\n- Multi topic [v3-4]\n- Range topic [v1] [v3-4]\n- Keep same [v5]");
});

test("lessonShapeProblems allows draft video lessons without youtubeId while blocking published ones", async () => {
  const { lessonShapeProblems, lessonCreateSchema } = await import("../src/validators/course.validators.js");
  assert.deepEqual(lessonShapeProblems({ kind: "video", youtubeId: null, isPublished: false }), []);
  assert.deepEqual(
    lessonShapeProblems({ kind: "video", youtubeId: null, isPublished: true }).map((p) => p.path),
    ["youtubeId"]
  );
  assert.equal(
    lessonCreateSchema.safeParse({ kind: "video", title: "Planned Video", isPublished: false }).success,
    true
  );
  assert.equal(
    lessonCreateSchema.safeParse({ kind: "video", title: "Published Video", isPublished: true }).success,
    false
  );
});

test("effectiveReviewStatus and expectedUpdatedAt validation enforce review & concurrency metadata", async () => {
  const { effectiveReviewStatus } = await import("../src/services/course.service.js");
  const { courseUpdateSchema } = await import("../src/validators/course.validators.js");

  assert.equal(effectiveReviewStatus({ isPublished: true }), "approved");
  assert.equal(effectiveReviewStatus({ isPublished: false }), "draft");
  assert.equal(effectiveReviewStatus({ isPublished: false, reviewStatus: "changes_requested" }), "changes_requested");

  const parsed = courseUpdateSchema.parse({ title: "Updated", expectedUpdatedAt: "2026-12-05T10:00:00.000Z" });
  assert.equal(parsed.expectedUpdatedAt, "2026-12-05T10:00:00.000Z");
});
