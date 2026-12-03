import { isValidObjectId } from "mongoose";
import { AdminAuditLogModel } from "../models/AdminAuditLog.model.js";
import { CourseModel } from "../models/Course.model.js";
import { LessonModel } from "../models/Lesson.model.js";
import { UserModel } from "../models/User.model.js";
import { PostModel, ReplyModel } from "../models/Community.model.js";
import { LearningProgressModel } from "../models/Learning.model.js";
import { ApiError, notFound } from "../utils/api-error.js";
import { op } from "../utils/mongo.js";
import { resolveKind } from "../utils/lesson-content.js";
import { LessonAuthoring } from "./lesson-authoring.service.js";
import type { LessonCreateInput, LessonPatch } from "./lesson-planning.js";

type CourseInput = Record<string, unknown>;

const asId = (value: unknown) => String(value);
const asDate = (value: Date | null | undefined) => value?.toISOString() ?? null;

function courseView(course: Record<string, any>, videos: Record<string, any>[]) {
  return {
    id: asId(course._id),
    slug: course.slug,
    title: course.title,
    tagline: course.tagline,
    description: course.description,
    playlistUrl: course.playlistUrl ?? null,
    startDate: asDate(course.startDate),
    isPublished: Boolean(course.isPublished),
    order: course.order,
    language: course.language ?? "Hindi",
    format: course.format ?? "both",
    syllabusMarkdown: course.syllabusMarkdown ?? null,
    videoCount: videos.length,
    videos: videos.map((video) => lessonView(video)),
  };
}

export class AdminService {
  static async dashboard() {
    const activeCourseFilter = { archivedAt: null };
    const [courses, lessons, courseCount, publishedCourses, videoCount, users, posts, replies, completions, activity] = await Promise.all([
      CourseModel.find(activeCourseFilter).sort({ order: 1, title: 1 }).lean(),
      LessonModel.aggregate<Record<string, any>>([
        { $match: { isDeleted: false } },
        { $addFields: { hasNotes: { $gt: [{ $strLenCP: { $ifNull: ["$notesMarkdown", ""] } }, 0] } } },
        { $project: { notesMarkdown: 0, description: 0 } },
        { $sort: { order: 1 } },
      ]),
      CourseModel.countDocuments(activeCourseFilter),
      CourseModel.countDocuments({ ...activeCourseFilter, isPublished: true }),
      LessonModel.countDocuments({ isDeleted: false }),
      UserModel.countDocuments(),
      PostModel.countDocuments(),
      ReplyModel.countDocuments(),
      LearningProgressModel.countDocuments({ isCompleted: true }),
      AdminAuditLogModel.find().sort({ createdAt: -1 }).limit(20).lean(),
    ]);
    const lessonsByCourse = new Map<string, Record<string, any>[]>();
    for (const lesson of lessons) {
      const key = asId(lesson.courseId);
      lessonsByCourse.set(key, [...(lessonsByCourse.get(key) ?? []), lesson]);
    }
    return {
      courses: courses.map((course) => courseView(course, lessonsByCourse.get(asId(course._id)) ?? [])),
      overview: {
        counts: { courses: courseCount, publishedCourses, videos: videoCount, users, posts, replies, completions },
        activity: activity.map((event) => ({
          id: asId(event._id), action: event.action, entityType: event.entityType, summary: event.summary, createdAt: event.createdAt.toISOString(),
        })),
      },
    };
  }

  static async createCourse(input: CourseInput, adminId: string) {
    const course = await CourseModel.create({ ...input, archivedAt: null });
    await this.audit(adminId, "course.created", "Course", course._id, `Created course ${course.title}`);
    return this.courseWithLessons(course._id.toString());
  }

  static async updateCourse(courseId: string, input: CourseInput, adminId: string) {
    const existing = await CourseModel.findOne({ _id: courseId, archivedAt: null }).select("slug format").lean();
    if (!existing) throw notFound("Course");

    // The studio sends the whole form, so the slug is always present. It only does something when it changed.
    const { slug: newSlug, ...rest } = input as CourseInput & { slug?: string };
    const changes: CourseInput = { ...rest };
    if (typeof newSlug === "string" && newSlug !== existing.slug) {
      const taken = await CourseModel.exists({ slug: newSlug, _id: op({ $ne: existing._id }) });
      if (taken) throw new ApiError(409, "COURSE_SLUG_TAKEN", `Another course already uses the address "${newSlug}".`, [{ path: "slug", message: "Already used." }]);
      changes.slug = newSlug;
    }
    // A course can only change type when the lessons it already holds fit the new one.
    if (changes.format && changes.format !== existing.format) await LessonAuthoring.assertFormatFits(existing._id, changes.format as "video" | "written" | "both");

    const course = await CourseModel.findOneAndUpdate({ _id: courseId, archivedAt: null }, { $set: changes }, { new: true, runValidators: true }).lean();
    if (!course) throw notFound("Course");
    await this.audit(adminId, "course.updated", "Course", course._id, `Updated course ${course.title}`);
    return this.courseWithLessons(courseId);
  }

  static async archiveCourse(courseId: string, adminId: string) {
    const course = await CourseModel.findOneAndUpdate({ _id: courseId, archivedAt: null }, { $set: { archivedAt: new Date(), isPublished: false } }, { new: true }).lean();
    if (!course) throw notFound("Course");
    await this.audit(adminId, "course.archived", "Course", course._id, `Archived course ${course.title}`);
  }

  static async addLesson(courseId: string, input: LessonCreateInput, adminId: string) {
    if (!isValidObjectId(courseId)) throw notFound("Course");
    const course = await CourseModel.findOne({ _id: courseId, archivedAt: null }).select("_id title format").lean();
    if (!course) throw notFound("Course");
    const lesson = await LessonAuthoring.create(course, input);
    await this.audit(adminId, "lesson.created", "Lesson", lesson._id, `Added lesson ${lesson.title} to ${course.title}`);
    return lessonView(lesson);
  }

  /** Puts a course's lessons in the order of `lessonIds` (all of them) and renumbers them. */
  static async reorderLessons(courseId: string, lessonIds: string[], adminId: string) {
    if (!isValidObjectId(courseId)) throw notFound("Course");
    const course = await CourseModel.findOne({ _id: courseId, archivedAt: null }).select("_id title format").lean();
    if (!course) throw notFound("Course");
    const { changed } = await LessonAuthoring.reorder(course, lessonIds);
    if (changed) await this.audit(adminId, "lesson.reordered", "Course", course._id, `Reordered the lessons of ${course.title}`);
    return this.courseWithLessons(courseId);
  }

  /** Full lesson (notes and description included) for the editor. The dashboard omits them to stay light. */
  static async getLesson(lessonId: string) {
    if (!isValidObjectId(lessonId)) throw notFound("Lesson");
    const lesson = await LessonModel.findOne({ _id: lessonId, isDeleted: false }).lean();
    if (!lesson) throw notFound("Lesson");
    return lessonView(lesson);
  }

  static async updateLesson(lessonId: string, input: LessonPatch, adminId: string) {
    if (!isValidObjectId(lessonId)) throw notFound("Lesson");
    const existing = await LessonModel.findOne({ _id: lessonId, isDeleted: false }).select("courseId").lean();
    if (!existing) throw notFound("Lesson");
    const course = await CourseModel.findOne({ _id: existing.courseId, archivedAt: null }).select("_id format").lean();
    if (!course) throw notFound("Course");
    const lesson = await LessonAuthoring.update(course, lessonId, input);
    await this.audit(adminId, "lesson.updated", "Lesson", lesson._id, `Updated lesson ${lesson.title}`);
    return lessonView(lesson);
  }

  static async archiveLesson(lessonId: string, adminId: string) {
    const lesson = await LessonModel.findOneAndUpdate({ _id: lessonId, isDeleted: false }, { $set: { isDeleted: true } }, { new: true }).lean();
    if (!lesson) throw notFound("Lesson");
    await this.audit(adminId, "lesson.archived", "Lesson", lesson._id, `Archived lesson ${lesson.title}`);
  }

  private static async courseWithLessons(courseId: string) {
    if (!isValidObjectId(courseId)) throw new ApiError(400, "INVALID_ID", "Invalid course identifier.");
    const course = await CourseModel.findOne({ _id: courseId, archivedAt: null }).lean();
    if (!course) throw notFound("Course");
    const videos = await LessonModel.find({ courseId: course._id, isDeleted: false }).sort({ order: 1 }).lean();
    return courseView(course, videos);
  }

  static async audit(adminId: string, action: string, entityType: string, entityId: unknown, summary: string) {
    await AdminAuditLogModel.create({ adminId, action, entityType, entityId, summary });
  }
}

/** One lesson as the studio sees it: drafts included, with the kind and address worked out for older lessons. */
function lessonView(lesson: Record<string, any>) {
  const kind = resolveKind(lesson);
  return {
    id: asId(lesson._id),
    courseId: asId(lesson.courseId),
    kind,
    youtubeId: kind === "video" ? lesson.youtubeId ?? null : null,
    slug: lesson.slug ?? null,
    section: lesson.section ?? null,
    title: lesson.title,
    description: lesson.description ?? null,
    order: lesson.order,
    durationSecs: lesson.durationSecs ?? null,
    notesMarkdown: lesson.notesMarkdown ?? null,
    readingMinutes: lesson.readingMinutes ?? null,
    isPublished: lesson.isPublished !== false,
    hasNotes: typeof lesson.hasNotes === "boolean" ? lesson.hasNotes : Boolean(String(lesson.notesMarkdown ?? "").trim()),
    updatedAt: lesson.updatedAt ? new Date(lesson.updatedAt).toISOString() : null,
  };
}
