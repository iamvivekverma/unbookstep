/**
 * Finds sample/placeholder content that should never be live: the two fictional mentors from the
 * development seed, and lessons whose video is still a placeholder clip (for example the Rick Astley
 * video). Read-only unless you pass --apply.
 *
 *   Report only : npm run audit:sample-data --prefix server
 *   Clean up    : npm run audit:sample-data --prefix server -- --apply
 *
 * --apply removes the fictional mentors and UNPUBLISHES courses whose lessons all still use
 * placeholder videos. It never deletes a course or a lesson: put the real video IDs in from the admin
 * panel and publish again.
 */
import mongoose from "mongoose";
import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { PLACEHOLDER_YOUTUBE_IDS, SAMPLE_MENTOR_SLUGS } from "../config/seed.js";
import { MentorModel } from "../models/Mentor.model.js";
import { CourseModel } from "../models/Course.model.js";
import { LessonModel } from "../models/Lesson.model.js";
import { op } from "../utils/mongo.js";

export type SampleDataReport = {
  sampleMentors: Array<{ id: string; slug: string; name: string }>;
  courses: Array<{ id: string; slug: string; title: string; published: boolean; lessons: number; placeholderLessons: number; allPlaceholder: boolean }>;
};

export async function findSampleData(): Promise<SampleDataReport> {
  const mentors = await MentorModel.find({ slug: op({ $in: [...SAMPLE_MENTOR_SLUGS] }) }).select("slug name").lean();
  const lessons = await LessonModel.find({ isDeleted: false }).select("courseId youtubeId").lean();
  const placeholder = new Set<string>(PLACEHOLDER_YOUTUBE_IDS);
  const perCourse = new Map<string, { lessons: number; placeholderLessons: number }>();
  for (const lesson of lessons) {
    const key = lesson.courseId.toString();
    const entry = perCourse.get(key) ?? { lessons: 0, placeholderLessons: 0 };
    entry.lessons += 1;
    if (lesson.youtubeId && placeholder.has(lesson.youtubeId)) entry.placeholderLessons += 1;
    perCourse.set(key, entry);
  }
  const affected = [...perCourse.entries()].filter(([, counts]) => counts.placeholderLessons > 0);
  const courses = await CourseModel.find({ _id: op({ $in: affected.map(([id]) => id) }) }).select("slug title isPublished").lean();
  return {
    sampleMentors: mentors.map((mentor) => ({ id: mentor._id.toString(), slug: mentor.slug, name: mentor.name })),
    courses: courses.map((course) => {
      const counts = perCourse.get(course._id.toString())!;
      return { id: course._id.toString(), slug: course.slug, title: course.title, published: course.isPublished, ...counts, allPlaceholder: counts.placeholderLessons === counts.lessons };
    }),
  };
}

export async function cleanSampleData(report: SampleDataReport): Promise<{ mentorsRemoved: number; coursesUnpublished: number }> {
  const sampleMentorIds = report.sampleMentors.map((mentor) => mentor.id);
  const mentors = await MentorModel.deleteMany({ _id: op({ $in: sampleMentorIds }) });
  const hide = report.courses.filter((course) => course.published && course.allPlaceholder).map((course) => course.id);
  const sampleMentorCourses = sampleMentorIds.length
    ? await CourseModel.find({ mentorId: op({ $in: sampleMentorIds }), isPublished: true }).select("_id").lean()
    : [];
  const allToHide = [...new Set([...hide, ...sampleMentorCourses.map((course) => course._id.toString())])];
  const unpublished = allToHide.length
    ? await CourseModel.updateMany({ _id: op({ $in: allToHide }) }, { $set: { isPublished: false } })
    : { modifiedCount: 0 };
  if (sampleMentorIds.length) {
    await CourseModel.updateMany({ mentorId: op({ $in: sampleMentorIds }) }, { $set: { mentorId: null } });
  }
  return { mentorsRemoved: mentors.deletedCount, coursesUnpublished: unpublished.modifiedCount };
}

async function main() {
  const apply = process.argv.includes("--apply");
  await connectDatabase();
  const report = await findSampleData();

  console.log(`\nFictional sample mentors found: ${report.sampleMentors.length}`);
  for (const mentor of report.sampleMentors) console.log(`  - ${mentor.name} (${mentor.slug})`);
  console.log(`\nCourses with placeholder videos: ${report.courses.length}`);
  for (const course of report.courses) {
    console.log(`  - ${course.title} (${course.slug}) ${course.published ? "PUBLISHED" : "unpublished"}: ${course.placeholderLessons} of ${course.lessons} lesson(s) still use a placeholder video`);
  }

  if (!report.sampleMentors.length && !report.courses.length) {
    console.log("\nNothing to clean up. This database has no sample data.");
  } else if (!apply) {
    console.log("\nReport only, nothing was changed. Run again with --apply to remove the sample mentors and unpublish courses that are entirely placeholder.");
  } else {
    const done = await cleanSampleData(report);
    console.log(`\nDone. Removed ${done.mentorsRemoved} sample mentor(s) and unpublished ${done.coursesUnpublished} course(s). Replace the placeholder videos from the admin panel, then publish again.`);
  }
  await disconnectDatabase();
}

// Run only when started as a script, so the functions above can be imported by tests.
if (process.argv[1] && /audit-sample-data\.(ts|js)$/.test(process.argv[1])) {
  main().catch(async (error) => {
    console.error("Audit failed:", error instanceof Error ? error.message : error);
    await mongoose.disconnect().catch(() => undefined);
    process.exit(1);
  });
}
