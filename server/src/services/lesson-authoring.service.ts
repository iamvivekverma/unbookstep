import { Types } from "mongoose";
import { CourseModel } from "../models/Course.model.js";
import { LessonModel, liveLessonFilter } from "../models/Lesson.model.js";
import { ApiError, notFound } from "../utils/api-error.js";
import { recordAudit, type AuditActorRole } from "../utils/audit-log.js";
import { op } from "../utils/mongo.js";
import { remapSyllabusLessonTags, type CourseFormat } from "../utils/lesson-content.js";
import {
  checkFormatChange,
  planLessonCreate,
  planLessonUpdate,
  planReorder,
  type LessonCreateInput,
  type LessonPatch,
  type Sibling,
  type StoredLesson,
} from "./lesson-planning.js";

/** The part of a course that lesson rules need. */
export type CourseRef = { _id: Types.ObjectId; format?: CourseFormat | null };

/** Added to a lesson's number while lessons swap places, so two lessons are never briefly given the same number. */
const PARKING_OFFSET = 1_000_000;

/** A race between two editors can still reach the unique indexes. Say which rule was broken instead of a generic conflict. */
function translateDuplicateKey(error: unknown): never {
  const e = error as { code?: number; keyPattern?: Record<string, unknown> };
  if (e?.code === 11000) {
    if (e.keyPattern && "slug" in e.keyPattern) {
      throw new ApiError(409, "LESSON_SLUG_TAKEN", "Another lesson already uses that address.", [{ path: "slug", message: "Already used in this course." }]);
    }
    if (e.keyPattern && "order" in e.keyPattern) {
      throw new ApiError(409, "LESSON_ORDER_TAKEN", "Another lesson already has that number. Reload and try again.", [{ path: "order", message: "Already taken." }]);
    }
  }
  throw error;
}

const toSibling = (lesson: Record<string, any>): Sibling => ({
  id: String(lesson._id),
  order: lesson.order,
  slug: lesson.slug ?? null,
  kind: lesson.kind ?? null,
  youtubeId: lesson.youtubeId ?? null,
});

const toStored = (lesson: Record<string, any>): StoredLesson => ({
  ...toSibling(lesson),
  title: lesson.title,
  section: lesson.section ?? null,
  description: lesson.description ?? null,
  durationSecs: lesson.durationSecs ?? null,
  notesMarkdown: lesson.notesMarkdown ?? null,
  readingMinutes: lesson.readingMinutes ?? null,
  isPublished: lesson.isPublished ?? true,
});

/**
 * Creating, editing, reordering and re-typing lessons. The rules live in lesson-planning.ts (and are unit-tested);
 * this class only loads what the rules need and writes what they decide. The admin studio and the mentor
 * routes both call it, so there is one definition of a valid lesson.
 */
export class LessonAuthoring {
  /** Every live lesson of a course, drafts included (a draft still owns its number and its address). */
  private static async siblings(courseId: Types.ObjectId, exceptLessonId?: string): Promise<Sibling[]> {
    const filter = exceptLessonId
      ? { courseId, isDeleted: false, _id: op({ $ne: exceptLessonId }) }
      : { courseId, isDeleted: false };
    const rows = await LessonModel.find(filter).select("order slug kind youtubeId").lean();
    return rows.map(toSibling);
  }

  static async create(course: CourseRef, input: LessonCreateInput) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const plan = planLessonCreate(course.format, await this.siblings(course._id), input);
      try {
        const lesson = await LessonModel.create({ ...plan, courseId: course._id });
        return lesson.toObject();
      } catch (error) {
        const dup = error as { code?: number; keyPattern?: Record<string, unknown> };
        const canRetryAutoOrder = attempt === 0 && input.order === undefined && dup?.code === 11000 && dup.keyPattern && "order" in dup.keyPattern;
        if (canRetryAutoOrder) continue;
        return translateDuplicateKey(error);
      }
    }
    throw new ApiError(409, "LESSON_ORDER_TAKEN", "Another lesson already has that number. Reload and try again.");
  }

  /**
   * Removes dangling [vN] syllabus links when lesson N is archived/deleted so a later reorder
   * cannot point removed links at another shifted lesson.
   */
  static async unlinkDeletedLessonTag(courseId: Types.ObjectId, deletedOrder: number): Promise<void> {
    if (!deletedOrder || deletedOrder < 1) return;
    const course = await CourseModel.findById(courseId).select("syllabusMarkdown").lean();
    if (!course?.syllabusMarkdown) return;
    const rewritten = remapSyllabusLessonTags(course.syllabusMarkdown, new Map([[deletedOrder, 0]]));
    if (rewritten !== course.syllabusMarkdown) {
      await CourseModel.updateOne({ _id: courseId }, { $set: { syllabusMarkdown: rewritten } });
    }
  }

  /**
   * Prevents a live course from remaining published with zero live lessons after its last
   * published lesson is archived or moved back to draft.
   */
  static async unpublishCourseIfNoLiveLessons(
    courseId: Types.ObjectId,
    actor?: { id: string; role: AuditActorRole; email?: string | null }
  ): Promise<boolean> {
    const course = await CourseModel.findOne({ _id: courseId, isPublished: true, archivedAt: null }).select("title").lean();
    if (!course) return false;
    const hasLiveLesson = await LessonModel.exists(liveLessonFilter({ courseId }));
    if (hasLiveLesson) return false;
    await CourseModel.updateOne({ _id: courseId }, { $set: { isPublished: false } });
    if (actor) {
      await recordAudit({
        actorId: actor.id,
        actorRole: actor.role,
        actorEmail: actor.email ?? null,
        action: "course.auto_unpublished",
        entityType: "Course",
        entityId: courseId,
        summary: `Auto-unpublished course "${course.title}" because it has no live lessons left`,
      });
    }
    return true;
  }

  static async update(course: CourseRef, lessonId: string, patch: LessonPatch) {
    const existing = await LessonModel.findOne({ _id: lessonId, courseId: course._id, isDeleted: false }).lean();
    if (!existing) throw notFound("Lesson");
    const set = planLessonUpdate(course.format, toStored(existing), await this.siblings(course._id, lessonId), patch);
    if (Object.keys(set).length === 0) return existing;
    try {
      const updated = await LessonModel.findOneAndUpdate({ _id: lessonId, courseId: course._id, isDeleted: false }, { $set: set }, { new: true, runValidators: true }).lean();
      if (!updated) throw notFound("Lesson");
      return updated;
    } catch (error) {
      return translateDuplicateKey(error);
    }
  }

  /**
   * Puts the course's lessons in the order of `lessonIds` (all of them, first to last) and renumbers them 1..n.
   * Syllabus topics point at lessons by number, so they are rewritten to follow their lessons.
   */
  static async reorder(course: CourseRef, lessonIds: string[]): Promise<{ changed: boolean }> {
    const lessons = await LessonModel.find({ courseId: course._id, isDeleted: false }).select("order").lean();
    const plan = planReorder(lessons.map((l) => ({ id: String(l._id), order: l.order })), lessonIds);
    if (!plan.changed) return { changed: false };

    // Park the lessons that move, then give them their final numbers. Mongo has no multi-document
    // transaction here, but each step keeps every number unique, so a crash between the steps leaves a
    // valid course (just in a mixed order), and running the same request again finishes the job.
    await LessonModel.bulkWrite(
      plan.moves.map((m) => ({ updateOne: { filter: { _id: new Types.ObjectId(m.id) }, update: { $set: { order: m.from + PARKING_OFFSET } } } })),
      { ordered: true }
    );
    await LessonModel.bulkWrite(
      plan.moves.map((m) => ({ updateOne: { filter: { _id: new Types.ObjectId(m.id) }, update: { $set: { order: m.to } } } })),
      { ordered: true }
    );

    const syllabus = await CourseModel.findById(course._id).select("syllabusMarkdown").lean();
    if (syllabus?.syllabusMarkdown) {
      const rewritten = remapSyllabusLessonTags(syllabus.syllabusMarkdown, plan.renumber);
      if (rewritten !== syllabus.syllabusMarkdown) await CourseModel.updateOne({ _id: course._id }, { $set: { syllabusMarkdown: rewritten } });
    }
    return { changed: true };
  }

  /** Call before saving a new course type: throws 409 if the lessons already in the course do not fit it. */
  static async assertFormatFits(courseId: Types.ObjectId, newFormat: CourseFormat): Promise<void> {
    if (newFormat === "both") return;
    const lessons = await LessonModel.find({ courseId, isDeleted: false }).select("kind youtubeId").lean();
    checkFormatChange(newFormat, lessons);
  }
}
