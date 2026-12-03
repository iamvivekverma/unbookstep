import test from "node:test";
import assert from "node:assert/strict";
import {
  courseCreateSchema,
  courseUpdateSchema,
  lessonCreateSchema,
  lessonReorderSchema,
  lessonRefParamsSchema,
  lessonShapeProblems,
  lessonUpdateSchema,
} from "../src/validators/course.validators.js";
import { adminCourseUpdateSchema } from "../src/validators/admin.validators.js";

const ID = "dQw4w9WgXcQ";
const oid = "64b7f8a2c1d2e3f4a5b6c7d8";

/* Partial updates must not invent values ------------------------------ */

test("a partial course update contains only what was sent", () => {
  // In zod 4 a default inside .partial() is applied. That once meant "change the title" also
  // unpublished the course and reset its language, order and type.
  assert.deepEqual(courseUpdateSchema.parse({ title: "New title" }), { title: "New title" });
  assert.deepEqual(courseUpdateSchema.parse({ format: "written" }), { format: "written" });
  assert.deepEqual(adminCourseUpdateSchema.parse({ isPublished: true }), { isPublished: true });
});

test("creating a course still gets its defaults", () => {
  const course = courseCreateSchema.parse({ slug: "docker", title: "Docker", tagline: "t", description: "d" });
  assert.equal(course.isPublished, false);
  assert.equal(course.language, "Hindi");
  assert.equal(course.format, "both");
  assert.equal(course.order, 0);
});

test("the studio can save a whole course form, slug included", () => {
  const saved = adminCourseUpdateSchema.parse({ slug: "docker", title: "Docker", playlistUrl: "", startDate: "", syllabusMarkdown: "" });
  assert.equal(saved.slug, "docker");
  assert.equal(saved.playlistUrl, null, "a cleared box is stored as nothing");
  assert.equal(saved.startDate, null);
  assert.equal(saved.syllabusMarkdown, null);
  assert.equal(adminCourseUpdateSchema.safeParse({ title: "x", surprise: 1 }).success, false, "unknown fields are still refused");
});

test("a partial lesson update contains only what was sent", () => {
  assert.deepEqual(lessonUpdateSchema.parse({ title: "Renamed" }), { title: "Renamed" });
  assert.deepEqual(lessonUpdateSchema.parse({ isPublished: false }), { isPublished: false });
});

/* Creating lessons ----------------------------------------------------- */

test("a video lesson needs a video, and a pasted link becomes the bare id", () => {
  assert.equal(lessonCreateSchema.safeParse({ title: "Intro" }).success, false, "no video");
  const withLink = lessonCreateSchema.parse({ title: "Intro", youtubeId: `https://youtu.be/${ID}?si=x` });
  assert.equal(withLink.youtubeId, ID);
  assert.equal(withLink.kind, "video", "video is the default kind");
  assert.equal(withLink.isPublished, true);
  assert.equal(lessonCreateSchema.safeParse({ title: "Intro", youtubeId: "not a video" }).success, false);
  assert.equal(lessonCreateSchema.safeParse({ title: "Intro", youtubeId: "written" }).success, false, "the old placeholder is not a video");
});

test("a written lesson needs no video", () => {
  const lesson = lessonCreateSchema.parse({ kind: "article", title: "Intro", notesMarkdown: "## Hello\n\nText." });
  assert.equal(lesson.kind, "article");
  assert.equal(lesson.youtubeId, undefined);
});

test("a published written lesson needs text, a draft does not", () => {
  const published = lessonCreateSchema.safeParse({ kind: "article", title: "Intro" });
  assert.equal(published.success, false);
  if (!published.success) assert.ok(published.error.issues.some((i) => i.path.join(".") === "notesMarkdown"));
  assert.equal(lessonCreateSchema.safeParse({ kind: "article", title: "Intro", isPublished: false }).success, true);
  assert.equal(lessonCreateSchema.safeParse({ kind: "article", title: "Intro", notesMarkdown: "   \n " }).success, false, "whitespace is not text");
});

test("cleared form boxes become null, and bad addresses are refused", () => {
  const lesson = lessonCreateSchema.parse({ kind: "article", title: "Intro", notesMarkdown: "Text", slug: "", section: "  ", description: "", durationSecs: "" });
  assert.equal(lesson.slug, null);
  assert.equal(lesson.section, null);
  assert.equal(lesson.description, null);
  assert.equal(lesson.durationSecs, null);
  for (const bad of ["Has Spaces", "under_score", "-lead", "trail-", "double--hyphen", "2024", "a/b"]) {
    assert.equal(lessonCreateSchema.safeParse({ kind: "article", title: "T", notesMarkdown: "x", slug: bad }).success, false, `slug ${bad}`);
  }
  assert.equal(lessonCreateSchema.parse({ kind: "article", title: "T", notesMarkdown: "x", slug: "Multi-Stage-Builds" }).slug, "multi-stage-builds", "upper case is folded");
});

test("lesson requests refuse unknown fields", () => {
  assert.equal(lessonCreateSchema.safeParse({ title: "T", youtubeId: ID, isDeleted: true }).success, false);
  assert.equal(lessonUpdateSchema.safeParse({ isDeleted: true }).success, false);
  assert.equal(lessonUpdateSchema.safeParse({ courseId: oid }).success, false);
});

test("an update may clear the video of a lesson that is turning into an article", () => {
  assert.deepEqual(lessonUpdateSchema.parse({ kind: "article", youtubeId: null }), { kind: "article", youtubeId: null });
});

/* Rules that need more than one field ---------------------------------- */

test("lessonShapeProblems names the field to fix", () => {
  assert.deepEqual(lessonShapeProblems({ kind: "video", youtubeId: ID }), []);
  assert.deepEqual(lessonShapeProblems({ kind: "video", youtubeId: null }).map((p) => p.path), ["youtubeId"]);
  assert.deepEqual(lessonShapeProblems({ kind: "article", notesMarkdown: "Text" }), []);
  assert.deepEqual(lessonShapeProblems({ kind: "article", notesMarkdown: "" }).map((p) => p.path), ["notesMarkdown"]);
  assert.deepEqual(lessonShapeProblems({ kind: "article", notesMarkdown: "", isPublished: false }), [], "drafts may be empty");
  assert.deepEqual(lessonShapeProblems({ kind: "video", youtubeId: ID, notesMarkdown: null }), [], "a video needs no notes");
});

/* Addresses and ordering ------------------------------------------------ */

test("a lesson can be addressed by slug, number or id, and nothing else", () => {
  for (const ok of ["multi-stage-builds", "3", oid, "lesson_4"]) {
    assert.equal(lessonRefParamsSchema.safeParse({ slug: "docker", lessonRef: ok }).success, true, ok);
  }
  for (const bad of ["", "../etc/passwd", "a b", "x".repeat(121), "a/b"]) {
    assert.equal(lessonRefParamsSchema.safeParse({ slug: "docker", lessonRef: bad }).success, false, JSON.stringify(bad));
  }
});

test("reordering needs a list of lesson ids", () => {
  assert.equal(lessonReorderSchema.safeParse({ lessonIds: [oid] }).success, true);
  assert.equal(lessonReorderSchema.safeParse({ lessonIds: [] }).success, false);
  assert.equal(lessonReorderSchema.safeParse({ lessonIds: ["nope"] }).success, false);
  assert.equal(lessonReorderSchema.safeParse({}).success, false);
});
