import { CourseModel } from "../models/Course.model.js";
import { LessonModel, liveLessonFilter } from "../models/Lesson.model.js";
import { lessonHref } from "../utils/lesson-content.js";
import { LearningProgressModel, SyllabusProgressModel } from "../models/Learning.model.js";
import { ApiError, notFound } from "../utils/api-error.js";
import { op } from "../utils/mongo.js";

const clean = (value: string) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item";

function currentSyllabusKeys(markdown: string): Set<string> {
  const keys = new Set<string>();
  const seen = new Map<string, number>();
  let module = "";
  for (const raw of markdown.split(/\r?\n/)) {
    const h2 = raw.trim().match(/^##\s+(.+)$/);
    if (h2) { module = `m-${clean(h2[1])}`; continue; }
    const item = raw.trim().match(/^[-*]\s+(?:\[[ xX]\]\s+)?(.+)$/);
    if (!item || !module) continue;
    const text = item[1].replace(/\s*\[v\d+(?:\s*(?:-|–|to)\s*(?:v)?\d+)?\]/gi, "").replace(/^(?:\*\*)?project:?(?:\*\*)?:?\s*/i, "").trim();
    if (!text) continue;
    const base = `${module}/${clean(text)}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    keys.add(count === 1 ? base : `${base}-${count}`);
  }
  return keys;
}

export class LearningService {
  static async setLessonProgress(userId: string, lessonId: string, isCompleted: boolean) {
    const lesson = await LessonModel.findOne(liveLessonFilter({ _id: lessonId })).populate({ path: "courseId", match: { isPublished: true, archivedAt: null }, select: "_id" }).lean();
    if (!lesson || !lesson.courseId) throw notFound("Lesson");
    await LearningProgressModel.findOneAndUpdate({ userId, lessonId }, { $set: { isCompleted } }, { upsert: true, new: true, setDefaultsOnInsert: true });
  }

  static async setSyllabusProgress(userId: string, courseId: string, keys: string[], isCompleted: boolean) {
    const course = await CourseModel.findOne({ _id: courseId, isPublished: true, archivedAt: null }).select("syllabusMarkdown").lean();
    if (!course?.syllabusMarkdown) throw notFound("Syllabus");
    const valid = currentSyllabusKeys(course.syllabusMarkdown);
    const unique = [...new Set(keys)];
    if (!unique.every((key) => valid.has(key))) {
      throw new ApiError(422, "UNKNOWN_TOPIC", "Unknown syllabus topic.");
    }
    if (isCompleted) {
      await Promise.all(unique.map((itemKey) => SyllabusProgressModel.updateOne({ userId, courseId, itemKey }, { $setOnInsert: { userId, courseId, itemKey } }, { upsert: true })));
    } else {
      await SyllabusProgressModel.deleteMany({ userId, courseId, itemKey: op({ $in: unique }) });
    }
  }

  static async courseProgress(userId: string, courseId: string) {
    const [lessons, completed, syllabus] = await Promise.all([
      LessonModel.find(liveLessonFilter({ courseId })).select("_id").lean(),
      LearningProgressModel.find({ userId, isCompleted: true }).select("lessonId").lean(),
      SyllabusProgressModel.find({ userId, courseId }).select("itemKey").lean(),
    ]);
    const lessonIds = new Set(lessons.map((lesson) => lesson._id.toString()));
    return {
      lessons: Object.fromEntries(completed.filter((item) => lessonIds.has(item.lessonId.toString())).map((item) => [item.lessonId.toString(), true])),
      syllabus: Object.fromEntries(syllabus.map((item) => [item.itemKey, true])),
    };
  }

  static async resume(userId: string, limit = 3) {
    const completed = await LearningProgressModel.find({ userId, isCompleted: true }).select("lessonId").lean();
    if (!completed.length) return [];
    const lessons = await LessonModel.find(liveLessonFilter({ _id: op({ $in: completed.map((item) => item.lessonId) }) })).sort({ order: 1 }).lean();
    const courseIds = [...new Set(lessons.map((lesson) => lesson.courseId.toString()))];
    const courses = await CourseModel.find({ _id: op({ $in: courseIds }), isPublished: true, archivedAt: null }).lean();
    const courseMap = new Map(courses.map((course) => [course._id.toString(), course]));
    const result = [] as Array<{ slug: string; courseTitle: string; lessonId: string; lessonOrder: number; lessonTitle: string; completed: number; total: number; percent: number; href: string }>;
    for (const courseId of courseIds) {
      const course = courseMap.get(courseId);
      if (!course) continue;
      const allLessons = await LessonModel.find(liveLessonFilter({ courseId: course._id })).sort({ order: 1 }).lean();
      const done = new Set(lessons.filter((lesson) => lesson.courseId.toString() === courseId).map((lesson) => lesson._id.toString()));
      const next = allLessons.find((lesson) => !done.has(lesson._id.toString()));
      if (!next) continue;
      result.push({ slug: course.slug, courseTitle: course.title, lessonId: next._id.toString(), lessonOrder: next.order, lessonTitle: next.title, completed: done.size, total: allLessons.length, percent: allLessons.length ? Math.round((done.size / allLessons.length) * 100) : 0, href: lessonHref(course, next) });
    }
    return result.slice(0, limit);
  }
}
