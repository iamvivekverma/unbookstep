/**
 * Updates lessons saved before written tutorials existed: gives each one a kind, an address, a reading time and,
 * when the course syllabus groups it, a section (see services/lesson-migration.ts for the exact rules).
 * It only fills in what is missing, so running it twice changes nothing the second time.
 *
 *   Preview : npm run migrate:lessons --prefix server
 *   Apply   : npm run migrate:lessons --prefix server -- --apply
 */
import mongoose, { Types } from "mongoose";
import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { CourseModel } from "../models/Course.model.js";
import { LessonModel } from "../models/Lesson.model.js";
import { planLessonMigration } from "../services/lesson-migration.js";

async function main() {
  const apply = process.argv.includes("--apply");
  await connectDatabase();

  const courses = await CourseModel.find({}).select("slug title syllabusMarkdown").lean();
  let total = 0;
  for (const course of courses) {
    const rows = await LessonModel.find({ courseId: course._id, isDeleted: false }).select("order title kind youtubeId slug section notesMarkdown readingMinutes isPublished").lean();
    const changes = planLessonMigration(
      course.syllabusMarkdown,
      rows.map((row) => ({
        id: String(row._id),
        order: row.order,
        title: row.title,
        kind: row.kind,
        youtubeId: row.youtubeId,
        slug: row.slug,
        section: row.section,
        notesMarkdown: row.notesMarkdown,
        readingMinutes: row.readingMinutes,
        isPublished: row.isPublished,
      }))
    );
    if (!changes.length) continue;
    total += changes.length;
    console.log(`  ${course.title} (${course.slug}): ${changes.length} of ${rows.length} lesson(s) to update`);
    if (apply) {
      await LessonModel.bulkWrite(changes.map((change) => ({ updateOne: { filter: { _id: new Types.ObjectId(change.id) }, update: { $set: change.set } } })));
    }
  }

  if (!total) console.log("\nNothing to update. Every lesson already has a kind, an address and a reading time.");
  else if (!apply) console.log(`\nPreview only, nothing was changed. ${total} lesson(s) would be updated. Run again with --apply to do it.`);
  else console.log(`\nDone. Updated ${total} lesson(s).`);
  await disconnectDatabase();
}

// Run only when started as a script, so the planner can be tested without a database.
if (process.argv[1] && /migrate-lessons\.(ts|js)$/.test(process.argv[1])) {
  main().catch(async (error) => {
    console.error("Migration failed:", error instanceof Error ? error.message : error);
    await mongoose.disconnect().catch(() => undefined);
    process.exit(1);
  });
}
