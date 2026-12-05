import type { Types } from "mongoose";
import { LessonModel } from "../models/Lesson.model.js";
import { op } from "./mongo.js";
import { resolveKind } from "./lesson-content.js";

const asId = (value: unknown) => String(value);
const asDate = (value: Date | null | undefined) => (value ? new Date(value).toISOString() : null);

/**
 * Loads non-deleted lesson summaries for a list of courses (leaving out bulky text/description),
 * grouped by course id string so Admin Studio and Mentor Studio share one projection.
 */
export async function groupStudioLessonsByCourse(
  courseIds?: Types.ObjectId[]
): Promise<Map<string, Record<string, any>[]>> {
  const byCourse = new Map<string, Record<string, any>[]>();
  if (courseIds && courseIds.length === 0) return byCourse;

  const match = courseIds
    ? { isDeleted: false, courseId: op({ $in: courseIds }) }
    : { isDeleted: false };
  const lessons = await LessonModel.aggregate<Record<string, any>>([
    { $match: match },
    { $addFields: { hasNotes: { $gt: [{ $strLenCP: { $ifNull: ["$notesMarkdown", ""] } }, 0] } } },
    { $project: { notesMarkdown: 0, description: 0 } },
    { $sort: { order: 1 } },
  ]);

  for (const lesson of lessons) {
    const key = asId(lesson.courseId);
    const list = byCourse.get(key);
    if (list) list.push(lesson);
    else byCourse.set(key, [lesson]);
  }
  return byCourse;
}

/**
 * One lesson formatted for Course Studio / Mentor Studio: drafts included, with the kind
 * and address worked out for older lessons.
 */
export function studioLessonView(lesson: Record<string, any>) {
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

/**
 * One course formatted for Course Studio / Mentor Studio, including `mentorId` attribution.
 */
export function studioCourseView(course: Record<string, any>, videos: Record<string, any>[]) {
  const mentorObj = course.mentorId && typeof course.mentorId === "object" && "name" in course.mentorId ? course.mentorId : null;
  const mentorId = course.mentorId && typeof course.mentorId === "object" && "_id" in course.mentorId
    ? asId(course.mentorId._id)
    : course.mentorId
      ? asId(course.mentorId)
      : null;
  const reviewStatus = course.reviewStatus ?? (course.isPublished ? "approved" : "draft");
  return {
    id: asId(course._id),
    slug: course.slug,
    title: course.title,
    tagline: course.tagline,
    description: course.description,
    playlistUrl: course.playlistUrl ?? null,
    mentorId,
    mentorName: mentorObj ? String(mentorObj.name) : null,
    mentorSlug: mentorObj && "slug" in mentorObj ? String(mentorObj.slug) : null,
    startDate: asDate(course.startDate),
    isPublished: Boolean(course.isPublished),
    reviewStatus,
    submittedForReviewAt: asDate(course.submittedForReviewAt),
    reviewedAt: asDate(course.reviewedAt),
    reviewNote: course.reviewNote ?? null,
    lockedByAdmin: Boolean(course.lockedByAdmin),
    lockReason: course.lockReason ?? null,
    archivedAt: asDate(course.archivedAt),
    createdAt: asDate(course.createdAt),
    updatedAt: asDate(course.updatedAt),
    order: course.order,
    language: course.language ?? "Hindi",
    format: course.format ?? "both",
    syllabusMarkdown: course.syllabusMarkdown ?? null,
    videoCount: videos.length,
    videos: videos.map((video) => studioLessonView(video)),
  };
}
