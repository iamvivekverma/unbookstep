/**
 * The development seed must only ever fill an EMPTY database, never bring deleted content back, and
 * the audit tool must be able to find (and safely hide) sample data that reached a live database.
 * Skips itself without MongoDB; CI sets REQUIRE_MONGODB=true.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";

process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
process.env.MONGODB_URI = process.env.TEST_MONGODB_URI ?? `mongodb://127.0.0.1:27017/unbookstep_test_seed_${process.pid}`;
{
  const host = new URL(process.env.MONGODB_URI).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error(`Refusing to run integration tests against ${host}. Use a local MongoDB.`);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
let ready = false;
let mongoose: any;
let seedDatabase: () => Promise<void>;
let findSampleData: () => Promise<any>;
let cleanSampleData: (report: any) => Promise<any>;
let Mentors: any;
let Courses: any;
let Lessons: any;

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
  ({ seedDatabase } = await import("../src/config/seed.js"));
  ({ findSampleData, cleanSampleData } = await import("../src/scripts/audit-sample-data.js"));
  ({ MentorModel: Mentors } = await import("../src/models/Mentor.model.js"));
  ({ CourseModel: Courses } = await import("../src/models/Course.model.js"));
  ({ LessonModel: Lessons } = await import("../src/models/Lesson.model.js"));
  await Promise.all([Mentors.init(), Courses.init(), Lessons.init()]);
  ready = true;
});

after(async () => {
  if (!mongoose) return;
  if (ready) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

const wipe = () => Promise.all([Mentors.deleteMany({}), Courses.deleteMany({}), Lessons.deleteMany({})]);
const dbTest = (name: string, run: () => Promise<void>) =>
  test(name, async (context) => {
    if (!ready) return context.skip("MongoDB is not available");
    await wipe();
    await run();
  });

dbTest("seeding an empty database adds the sample content, and no broken avatar paths", async () => {
  await seedDatabase();
  assert.equal(await Mentors.countDocuments({}), 3);
  assert.ok((await Courses.countDocuments({})) >= 1);
  const mentors = await Mentors.find({}).lean();
  assert.ok(mentors.every((mentor: any) => !mentor.avatarUrl), "no mentor points at an image that does not exist");
});

dbTest("content you deleted on purpose does not come back on the next start", async () => {
  await seedDatabase();
  const course = await Courses.findOne({});
  await Lessons.deleteMany({ courseId: course._id });
  await Courses.deleteOne({ _id: course._id });
  const before = await Courses.countDocuments({});

  await seedDatabase();
  assert.equal(await Courses.countDocuments({}), before, "nothing was restored");
  assert.equal(await Courses.countDocuments({ slug: course.slug }), 0);
});

dbTest("a database that already has real content is left completely alone", async () => {
  await Courses.create({ title: "My Real Course", slug: "my-real-course", tagline: "A real course.", description: "Real content that must never be mixed with samples.", mentorId: new mongoose.Types.ObjectId(), isPublished: true });
  await seedDatabase();
  assert.equal(await Mentors.countDocuments({}), 0, "no sample mentors were added");
  assert.equal(await Courses.countDocuments({}), 1, "no sample courses were added");
});

dbTest("the audit finds sample data and hides it without deleting any course or lesson", async () => {
  await seedDatabase();
  const lessonsBefore = await Lessons.countDocuments({});

  const report = await findSampleData();
  assert.equal(report.sampleMentors.length, 2);
  assert.ok(report.courses.length >= 1 && report.courses.every((course: any) => course.placeholderLessons > 0));

  const done = await cleanSampleData(report);
  assert.equal(done.mentorsRemoved, 2);
  assert.equal(await Mentors.countDocuments({}), 1, "only the real owner profile remains");
  assert.equal(await Courses.countDocuments({ isPublished: true }), report.courses.filter((course: any) => !course.allPlaceholder).length);
  assert.equal(await Lessons.countDocuments({}), lessonsBefore, "no lesson was deleted");
});
