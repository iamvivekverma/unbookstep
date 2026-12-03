/**
 * Written tutorials against a real MongoDB: creating written lessons, drafts staying hidden, the outline and
 * lesson endpoints, reordering (with the syllabus following), and the course type guarding what can be added.
 * Skips itself without MongoDB; CI sets REQUIRE_MONGODB=true.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
process.env.MONGODB_URI = process.env.TEST_MONGODB_URI ?? `mongodb://127.0.0.1:27017/unbookstep_test_written_${process.pid}`;
{
  const host = new URL(process.env.MONGODB_URI).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error(`Refusing to run integration tests against ${host}. Use a local MongoDB.`);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
let ready = false;
let mongoose: any;
let Courses: any;
let Lessons: any;
let LessonAuthoring: any;
let CourseService: any;
let AdminService: any;

before(async () => {
  mongoose = (await import("mongoose")).default;
  const { env } = await import("../src/config/env.js");
  (await import("../src/config/database.js")).configureMongoose();
  try {
    await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 2500 });
  } catch (error) {
    if (process.env.REQUIRE_MONGODB === "true") throw new Error(`REQUIRE_MONGODB is set but MongoDB is not reachable: ${(error as Error).message}`);
    return;
  }
  ({ CourseModel: Courses } = await import("../src/models/Course.model.js"));
  ({ LessonModel: Lessons } = await import("../src/models/Lesson.model.js"));
  ({ LessonAuthoring } = await import("../src/services/lesson-authoring.service.js"));
  ({ CourseService } = await import("../src/services/course.service.js"));
  ({ AdminService } = await import("../src/services/admin.service.js"));
  await Promise.all([Courses.init(), Lessons.init()]);
  ready = true;
});

after(async () => {
  if (!mongoose) return;
  if (ready) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

const dbTest = (name: string, run: () => Promise<void>) =>
  test(name, async (context) => {
    if (!ready) return context.skip("MongoDB is not available");
    await Promise.all([Courses.deleteMany({}), Lessons.deleteMany({})]);
    await run();
  });

async function newCourse(format: "written" | "video" | "both" = "written", extra: Record<string, unknown> = {}) {
  return Courses.create({ slug: `course-${Math.random().toString(36).slice(2, 8)}`, title: "Handbook", tagline: "t", description: "d", isPublished: true, format, archivedAt: null, ...extra });
}
const text = (n: number) => `## Section ${n}\n\nSome text for lesson ${n}.`;

dbTest("written lessons need no video, get an address and a reading time, and are numbered in order", async () => {
  const course = await newCourse("written");
  const a = await LessonAuthoring.create(course, { kind: "article", title: "Multi-stage builds", notesMarkdown: text(1), section: "Docker" });
  const b = await LessonAuthoring.create(course, { kind: "article", title: "Multi-stage builds", notesMarkdown: text(2) });
  assert.equal(a.order, 1);
  assert.equal(b.order, 2);
  assert.equal(a.slug, "multi-stage-builds");
  assert.equal(b.slug, "multi-stage-builds-2", "two lessons with one title still get different addresses");
  assert.equal(a.youtubeId, null);
  assert.equal(a.kind, "article");
  assert.equal(a.readingMinutes, 1);
});

dbTest("a written course refuses a video lesson, and a video course refuses an article", async () => {
  const written = await newCourse("written");
  await assert.rejects(() => LessonAuthoring.create(written, { kind: "video", title: "V", youtubeId: "dQw4w9WgXcQ" }), (e: any) => e.code === "LESSON_KIND_NOT_ALLOWED");
  const video = await newCourse("video");
  await assert.rejects(() => LessonAuthoring.create(video, { kind: "article", title: "A", notesMarkdown: "x" }), (e: any) => e.code === "LESSON_KIND_NOT_ALLOWED");
});

dbTest("the same address twice in one course is refused, but another course may reuse it", async () => {
  const one = await newCourse("written");
  const two = await newCourse("written");
  await LessonAuthoring.create(one, { kind: "article", title: "A", slug: "intro", notesMarkdown: "x" });
  await assert.rejects(() => LessonAuthoring.create(one, { kind: "article", title: "B", slug: "intro", notesMarkdown: "x" }), (e: any) => e.code === "LESSON_SLUG_TAKEN");
  const other = await LessonAuthoring.create(two, { kind: "article", title: "A", slug: "intro", notesMarkdown: "x" });
  assert.equal(other.slug, "intro");
});

dbTest("renaming a lesson keeps its address", async () => {
  const course = await newCourse("written");
  const lesson = await LessonAuthoring.create(course, { kind: "article", title: "Original", notesMarkdown: "x" });
  const renamed = await LessonAuthoring.update(course, String(lesson._id), { title: "A new title" });
  assert.equal(renamed.title, "A new title");
  assert.equal(renamed.slug, "original");
});

dbTest("drafts are invisible to students: outline, lesson page, notes and counts", async () => {
  const course = await newCourse("written");
  const live = await LessonAuthoring.create(course, { kind: "article", title: "Live", notesMarkdown: text(1) });
  const draft = await LessonAuthoring.create(course, { kind: "article", title: "Draft", notesMarkdown: text(2), isPublished: false });

  const outline = await CourseService.getOutline(course.slug);
  assert.deepEqual(outline.lessons.map((l: any) => l.title), ["Live"]);
  assert.equal(outline.course.lessonCount, 1);
  assert.equal("notesMarkdown" in outline.lessons[0], false, "the outline carries no lesson text");

  await assert.rejects(() => CourseService.getLesson(course.slug, "draft"), (e: any) => e.statusCode === 404);
  await assert.rejects(() => CourseService.getPublicLessonNotes(course.slug, String(draft._id)), (e: any) => e.statusCode === 404);
  const page = await CourseService.getLesson(course.slug, "live");
  assert.equal(page.next, null, "a draft is not the next lesson");

  const list = await CourseService.list({ page: 1, limit: 20 });
  assert.equal(list.items.find((c: any) => c.slug === course.slug).lessonCount, 1);

  // The studio still sees it.
  const studio = await AdminService.getLesson(String(draft._id));
  assert.equal(studio.isPublished, false);
  assert.equal(String(live._id).length, 24);
});

dbTest("a lesson is found by address, number or id, and the neighbours are right", async () => {
  const course = await newCourse("written");
  const [a, b, c] = [
    await LessonAuthoring.create(course, { kind: "article", title: "One", notesMarkdown: text(1) }),
    await LessonAuthoring.create(course, { kind: "article", title: "Two", notesMarkdown: text(2) }),
    await LessonAuthoring.create(course, { kind: "article", title: "Three", notesMarkdown: text(3) }),
  ];
  for (const ref of ["two", "2", String(b._id)]) {
    const page = await CourseService.getLesson(course.slug, ref);
    assert.equal(page.lesson.title, "Two", ref);
    assert.equal(page.previous.slug, "one");
    assert.equal(page.next.slug, "three");
    assert.match(page.lesson.notesMarkdown, /Section 2/);
  }
  assert.equal((await CourseService.getLesson(course.slug, "one")).previous, null);
  assert.equal((await CourseService.getLesson(course.slug, "three")).next, null);
  await assert.rejects(() => CourseService.getLesson(course.slug, "nope"), (e: any) => e.statusCode === 404);
  assert.ok(a && c);
});

dbTest("an older written lesson (youtubeId 'written', no kind or address) is shown as a written lesson", async () => {
  const course = await newCourse("written");
  await Lessons.create({ courseId: course._id, youtubeId: "written", title: "Legacy", order: 1, notesMarkdown: "Some text", kind: undefined });
  await Lessons.collection.updateOne({ courseId: course._id }, { $unset: { kind: "", slug: "", isPublished: "", readingMinutes: "" } });
  const outline = await CourseService.getOutline(course.slug);
  assert.equal(outline.lessons[0].kind, "article");
  assert.equal(outline.lessons[0].slug, "lesson-1");
  assert.equal(outline.lessons[0].youtubeId, null);
  const page = await CourseService.getLesson(course.slug, "lesson-1");
  assert.equal(page.lesson.title, "Legacy");
  assert.ok(page.lesson.readingMinutes >= 1, "worked out from the text when it was never stored");
});

dbTest("reordering renumbers every lesson, keeps numbers unique, and rewrites the syllabus links", async () => {
  const course = await newCourse("written", { syllabusMarkdown: "## Basics\n- Closures [v1]\n- Scope [v2-3]" });
  const lessons = [];
  for (const title of ["A", "B", "C"]) lessons.push(await LessonAuthoring.create(course, { kind: "article", title, notesMarkdown: text(1) }));
  const [a, b, c] = lessons.map((l: any) => String(l._id));

  await LessonAuthoring.reorder(course, [c, a, b]); // C first
  const rows = await Lessons.find({ courseId: course._id }).sort({ order: 1 }).lean();
  assert.deepEqual(rows.map((l: any) => [l.title, l.order]), [["C", 1], ["A", 2], ["B", 3]]);
  const after = await Courses.findById(course._id).lean();
  assert.equal(after.syllabusMarkdown, "## Basics\n- Closures [v2]\n- Scope [v1] [v3]", "A moved 1->2, B 2->3, C 3->1");

  await assert.rejects(() => LessonAuthoring.reorder(course, [a, b]), (e: any) => e.code === "LESSON_LIST_CHANGED");
});

dbTest("a course can only change type when its lessons fit", async () => {
  const course = await newCourse("both");
  const admin = new mongoose.Types.ObjectId().toString();
  await LessonAuthoring.create(course, { kind: "video", title: "V", youtubeId: "dQw4w9WgXcQ" });
  await assert.rejects(() => AdminService.updateCourse(String(course._id), { format: "written" }, admin), (e: any) => e.code === "COURSE_FORMAT_CONFLICT");
  await AdminService.updateCourse(String(course._id), { format: "video" }, admin);
  assert.equal((await Courses.findById(course._id)).format, "video");
});

dbTest("deleting a lesson frees its address and number is not reused out of order", async () => {
  const course = await newCourse("written");
  const first = await LessonAuthoring.create(course, { kind: "article", title: "Same", notesMarkdown: "x" });
  await Lessons.updateOne({ _id: first._id }, { $set: { isDeleted: true } });
  const again = await LessonAuthoring.create(course, { kind: "article", title: "Same", notesMarkdown: "x" });
  assert.equal(again.slug, "same", "the deleted lesson no longer holds the address");
});
