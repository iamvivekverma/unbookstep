import { isValidObjectId, type FilterQuery, type HydratedDocument, type Types } from "mongoose";
import { env } from "../config/env.js";
import { CourseModel, type CourseReviewStatus, type ICourse } from "../models/Course.model.js";
import { LIVE_LESSON_MATCH, LessonModel, liveLessonFilter } from "../models/Lesson.model.js";
import { MentorModel } from "../models/Mentor.model.js";
import { UserRole } from "../models/User.model.js";
import { ApiError, forbidden, notFound } from "../utils/api-error.js";
import { recordAudit } from "../utils/audit-log.js";
import { estimateReadingMinutes, resolveKind, resolveLessonRef } from "../utils/lesson-content.js";
import { isDuplicateKeyError, op } from "../utils/mongo.js";
import { paginationMeta } from "../utils/pagination.js";
import { groupStudioLessonsByCourse, studioCourseView, studioLessonView } from "../utils/studio-view.js";
import { EmailService } from "./email.service.js";
import { LessonAuthoring } from "./lesson-authoring.service.js";
import type { LessonCreateInput, LessonPatch } from "./lesson-planning.js";

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export type CourseActor = { id: string; role: UserRole; email?: string | null };
export type CourseUpdatePayload = Partial<
  Omit<ICourse, "createdAt" | "updatedAt" | "legacyId" | "mentorId" | "slugHistory" | "reviewStatus" | "submittedForReviewAt" | "reviewedAt" | "reviewedBy" | "reviewNote" | "lockedByAdmin" | "lockReason">
> & {
  mentorId?: string | null;
  slug?: string;
  expectedUpdatedAt?: string;
};
export type CourseCreatePayload = Omit<
  ICourse,
  "createdAt" | "updatedAt" | "legacyId" | "mentorId" | "slugHistory" | "reviewStatus" | "submittedForReviewAt" | "reviewedAt" | "reviewedBy" | "reviewNote" | "lockedByAdmin" | "lockReason"
> & { mentorId?: string | null };

export function effectiveReviewStatus(course: { reviewStatus?: CourseReviewStatus | null; isPublished?: boolean }): CourseReviewStatus {
  if (course.reviewStatus) return course.reviewStatus;
  return course.isPublished ? "approved" : "draft";
}

const MENTOR_FIELDS = "name slug title bio avatarUrl youtubeChannel youtubeUrl subscribers rating reviewsCount social";

/** Fields the outline needs. Never the text: a course of forty written lessons must not ship forty articles to draw a sidebar. */
const OUTLINE_FIELDS = "slug order title description kind youtubeId section durationSecs readingMinutes createdAt updatedAt";

type RawLesson = Record<string, any>;

/** How a student sees a lesson. Older lessons are given a kind and an address, so the client never has to guess. */
function publicLesson(lesson: RawLesson, withBody: boolean) {
  const kind = resolveKind(lesson);
  return {
    _id: lesson._id,
    slug: lesson.slug ?? `lesson-${lesson.order}`,
    order: lesson.order,
    title: lesson.title,
    description: lesson.description ?? null,
    kind,
    section: lesson.section ?? null,
    youtubeId: kind === "video" ? lesson.youtubeId ?? null : null,
    durationSecs: lesson.durationSecs ?? null,
    readingMinutes: lesson.readingMinutes ?? (withBody ? estimateReadingMinutes(lesson.notesMarkdown) : null),
    createdAt: lesson.createdAt ?? null,
    updatedAt: lesson.updatedAt ?? null,
    ...(withBody ? { notesMarkdown: lesson.notesMarkdown ?? null } : {}),
  };
}

export class CourseService {
  private static findPublicCourse(slug: string, select?: string) {
    const query = CourseModel.findOne({
      $or: [{ slug }, { slugHistory: slug }],
      isPublished: true,
      archivedAt: null,
    });
    if (select) query.select(select);
    return query;
  }

  static async list(query: { format?: "video" | "written" | "both" | "all"; language?: string; q?: string; page: number; limit: number }) {
    const filter: FilterQuery<ICourse> = { isPublished: true, archivedAt: null };
    if (query.format && query.format !== "all") filter.format = query.format;
    if (query.language && query.language !== "all") {
      filter.language = new RegExp(`^${escapeRegex(query.language)}$`, "i");
    }
    if (query.q) {
      const search = new RegExp(escapeRegex(query.q), "i");
      filter.$or = [{ title: search }, { tagline: search }];
    }
    const [courses, total] = await Promise.all([
      CourseModel.find(filter).populate("mentorId", "name slug title avatarUrl youtubeChannel rating reviewsCount social").sort({ order: 1, title: 1 }).skip((query.page - 1) * query.limit).limit(query.limit).lean(),
      CourseModel.countDocuments(filter),
    ]);
    const courseIds = courses.map((course) => course._id);
    // Only lessons students can see count, so a draft never inflates "12 lessons".
    const counts = await LessonModel.aggregate<{ _id: Types.ObjectId; count: number; readingMinutes: number }>([
      { $match: { ...LIVE_LESSON_MATCH, courseId: { $in: courseIds } } },
      { $group: { _id: "$courseId", count: { $sum: 1 }, readingMinutes: { $sum: { $ifNull: ["$readingMinutes", 0] } } } },
    ]);
    const countMap = new Map(counts.map((item) => [item._id.toString(), item] as const));
    const items = courses.map((course) => {
      const found = countMap.get(course._id.toString());
      return { ...course, lessonCount: found?.count ?? 0, readingMinutes: found?.readingMinutes ?? 0 };
    });
    return { items, meta: paginationMeta(query.page, query.limit, total) };
  }

  /** The whole course with every lesson's text. Used by the video lesson page, which switches lessons without reloading. */
  static async getPublicBySlug(slug: string) {
    const course = await this.findPublicCourse(slug).populate("mentorId", MENTOR_FIELDS).lean();
    if (!course) throw notFound("Course");
    const lessons = await LessonModel.find(liveLessonFilter({ courseId: course._id })).sort({ order: 1 }).lean();
    return { ...course, lessons: lessons.map((lesson) => publicLesson(lesson, true)) };
  }

  /** The course and its lessons WITHOUT the text: the sidebar, the overview page and the sitemap. */
  static async getOutline(slug: string) {
    const course = await this.findPublicCourse(slug).populate("mentorId", MENTOR_FIELDS).lean();
    if (!course) throw notFound("Course");
    const rows = await LessonModel.find(liveLessonFilter({ courseId: course._id })).sort({ order: 1 }).select(OUTLINE_FIELDS).lean();
    const lessons = rows.map((lesson) => publicLesson(lesson, false));
    return {
      course: { ...course, lessonCount: lessons.length, readingMinutes: lessons.reduce((sum, lesson) => sum + (lesson.readingMinutes ?? 0), 0) },
      lessons,
    };
  }

  /** One lesson with its text, plus the lesson before and after it. `ref` is the lesson's slug, number or id. */
  static async getLesson(slug: string, ref: string) {
    const course = await this.findPublicCourse(slug, "_id slug title format").lean();
    if (!course) throw notFound("Course");
    const rows = await LessonModel.find(liveLessonFilter({ courseId: course._id })).sort({ order: 1 }).select("slug order title section kind youtubeId readingMinutes").lean();
    const outline = rows.map((row) => ({ id: String(row._id), row, view: publicLesson(row, false) }));
    const found = resolveLessonRef(outline.map((o) => ({ id: o.id, slug: o.view.slug, order: o.view.order })), ref);
    if (!found) throw notFound("Lesson");
    const index = outline.findIndex((o) => o.id === found.id);
    const full = await LessonModel.findOne(liveLessonFilter({ _id: found.id, courseId: course._id })).lean();
    if (!full) throw notFound("Lesson");
    const neighbour = (o?: (typeof outline)[number]) => (o ? { _id: o.view._id, slug: o.view.slug, order: o.view.order, title: o.view.title, section: o.view.section, kind: o.view.kind } : null);
    return {
      course: { _id: course._id, slug: course.slug, title: course.title, format: course.format },
      lesson: publicLesson(full, true),
      previous: neighbour(outline[index - 1]),
      next: neighbour(outline[index + 1]),
    };
  }

  static async listMine(actor: CourseActor) {
    if (!isValidObjectId(actor.id)) throw forbidden();
    const mentor = await MentorModel.findOne({ userId: actor.id }).select("_id isSuspended suspensionReason").lean();
    if (!mentor) {
      if (actor.role === UserRole.ADMIN) return { courses: [] };
      throw forbidden();
    }
    if (mentor.isSuspended && actor.role !== UserRole.ADMIN) {
      throw new ApiError(403, "MENTOR_SUSPENDED", mentor.suspensionReason ? `Your mentor access is suspended: ${mentor.suspensionReason}` : "Your mentor access is currently suspended.");
    }
    const courses = await CourseModel.find({ mentorId: mentor._id }).populate("mentorId", "name slug").sort({ archivedAt: 1, updatedAt: -1, title: 1 }).lean();
    const lessonsByCourse = await groupStudioLessonsByCourse(courses.map((course) => course._id));
    return {
      courses: courses.map((course) => studioCourseView(course, lessonsByCourse.get(String(course._id)) ?? [])),
    };
  }

  static async getOwnLesson(courseId: string, lessonId: string, actor: CourseActor) {
    if (!isValidObjectId(lessonId)) throw notFound("Lesson");
    const course = await this.manageable({ courseId }, actor);
    const lesson = await LessonModel.findOne({ _id: lessonId, courseId: course._id, isDeleted: false }).lean();
    if (!lesson) throw notFound("Lesson");
    return studioLessonView(lesson);
  }

  static async create(input: CourseCreatePayload, actor: CourseActor) {
    if (input.slug === "mine") {
      throw new ApiError(409, "COURSE_SLUG_TAKEN", "This course address is reserved.", [{ path: "slug", message: "Reserved address." }]);
    }
    const isAdmin = actor.role === UserRole.ADMIN;
    if (!isAdmin && input.isPublished) {
      throw new ApiError(400, "COURSE_NEEDS_LESSONS", "Add and publish at least one lesson before submitting a course for review.");
    }
    const taken = await CourseModel.exists({ slugHistory: input.slug });
    if (taken) {
      throw new ApiError(409, "COURSE_SLUG_TAKEN", `The address "${input.slug}" redirects to an existing course.`, [{ path: "slug", message: "Reserved redirect address." }]);
    }
    const mentorId = await this.resolveMentorId(input.mentorId ?? null, actor);
    const payload = isAdmin
      ? {
          ...input,
          mentorId,
          archivedAt: null,
          reviewStatus: input.isPublished ? ("approved" as const) : ("draft" as const),
          lockedByAdmin: false,
        }
      : {
          ...input,
          mentorId,
          order: 999,
          isPublished: false,
          reviewStatus: "draft" as const,
          lockedByAdmin: false,
          archivedAt: null,
        };
    try {
      const course = await CourseModel.create(payload);
      await recordAudit({
        actorId: actor.id,
        actorRole: isAdmin ? "admin" : "mentor",
        actorEmail: actor.email ?? null,
        action: "course.created",
        entityType: "Course",
        entityId: course._id,
        summary: `Created course ${course.title}${course.isPublished ? " (published)" : " (draft)"}`,
      });
      return course.toObject();
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ApiError(409, "COURSE_SLUG_TAKEN", `Another course already uses the address "${String(input.slug ?? "")}".`, [{ path: "slug", message: "Already used." }]);
      }
      throw error;
    }
  }

  static async createForStudio(input: CourseCreatePayload, actor: CourseActor) {
    const created = await this.create(input, actor);
    return this.studioCourseWithLessons(created._id);
  }

  static async applyCourseUpdate(
    course: HydratedDocument<ICourse>,
    input: CourseUpdatePayload,
    actor: CourseActor
  ) {
    await this.assertCanManage(course.mentorId, actor);
    const isAdmin = actor.role === UserRole.ADMIN;

    if (input.expectedUpdatedAt) {
      const expectedMs = new Date(input.expectedUpdatedAt).getTime();
      const actualMs = course.updatedAt?.getTime?.() ?? 0;
      if (Number.isFinite(expectedMs) && Math.abs(actualMs - expectedMs) > 100) {
        throw new ApiError(
          409,
          "COURSE_CONFLICT",
          "This course was updated in another tab or by an administrator. Reload the course before saving your changes."
        );
      }
    }

    if (input.format && input.format !== course.format) {
      await LessonAuthoring.assertFormatFits(course._id, input.format);
    }

    const currentReview = effectiveReviewStatus(course);
    if (!isAdmin && input.isPublished === true) {
      const hasLiveLesson = await LessonModel.exists(liveLessonFilter({ courseId: course._id }));
      if (!hasLiveLesson) {
        throw new ApiError(400, "COURSE_NEEDS_LESSONS", "Add and publish at least one lesson before publishing a course.");
      }
      if (course.lockedByAdmin) {
        throw new ApiError(
          403,
          "COURSE_LOCKED",
          course.lockReason
            ? `Unpublished by moderator: ${course.lockReason}. Update the course and submit it for review.`
            : "This course was locked by an administrator. Update the course and submit it for review."
        );
      }
      if (currentReview !== "approved") {
        throw new ApiError(
          403,
          "COURSE_REVIEW_REQUIRED",
          "Submit this course for admin review before publishing it to the live catalog."
        );
      }
    }

    const { slug: nextSlug, expectedUpdatedAt: _expectedUpdatedAt, ...rest } = input;
    const changes: Partial<CourseUpdatePayload> & { slug?: string } = { ...rest };
    if (typeof nextSlug === "string" && nextSlug !== course.slug) {
      if (nextSlug === "mine") {
        throw new ApiError(409, "COURSE_SLUG_TAKEN", "This course address is reserved.", [{ path: "slug", message: "Reserved address." }]);
      }
      const taken = await CourseModel.exists({
        $or: [{ slug: nextSlug }, { slugHistory: nextSlug }],
        _id: op({ $ne: course._id }),
      });
      if (taken) {
        throw new ApiError(409, "COURSE_SLUG_TAKEN", `Another course already uses or redirects "${nextSlug}".`, [{ path: "slug", message: "Already used." }]);
      }
      if (course.isPublished || currentReview === "approved" || (course.slugHistory?.length ?? 0) > 0) {
        const nextHistory = [...new Set([...(course.slugHistory ?? []), course.slug].filter((s) => s && s !== nextSlug))].slice(-20);
        course.slugHistory = nextHistory;
      }
      changes.slug = nextSlug;
    }

    const wasPublished = course.isPublished;
    if (!isAdmin) {
      delete changes.order;
      delete changes.mentorId;
    } else if (changes.isPublished === true && currentReview !== "approved") {
      course.reviewStatus = "approved";
      course.lockedByAdmin = false;
      course.lockReason = null;
      course.reviewedBy = actor.id as never;
      course.reviewedAt = new Date();
    }

    const mentorId = !isAdmin || changes.mentorId === undefined ? undefined : await this.resolveMentorId(changes.mentorId, actor);
    Object.assign(course, { ...changes, ...(mentorId === undefined ? {} : { mentorId }) });
    await course.save();

    const visibilityNote =
      wasPublished !== course.isPublished
        ? course.isPublished
          ? " (published)"
          : " (unpublished)"
        : "";
    await recordAudit({
      actorId: actor.id,
      actorRole: isAdmin ? "admin" : "mentor",
      actorEmail: actor.email ?? null,
      action: wasPublished !== course.isPublished ? (course.isPublished ? "course.published" : "course.unpublished") : "course.updated",
      entityType: "Course",
      entityId: course._id,
      summary: `Updated course ${course.title}${visibilityNote}`,
    });
    return course;
  }

  static async update(slug: string, input: CourseUpdatePayload, actor: CourseActor) {
    const course = await CourseModel.findOne({ slug, archivedAt: null });
    if (!course) throw notFound("Course");
    await this.applyCourseUpdate(course, input, actor);
    return course.toObject();
  }

  static async updateByIdForStudio(courseId: string, input: CourseUpdatePayload, actor: CourseActor) {
    if (!isValidObjectId(courseId)) throw notFound("Course");
    const course = await CourseModel.findOne({ _id: courseId, archivedAt: null });
    if (!course) throw notFound("Course");
    await this.applyCourseUpdate(course, input, actor);
    return this.studioCourseWithLessons(course._id);
  }

  static async submitForReview(courseId: string, actor: CourseActor) {
    if (!isValidObjectId(courseId)) throw notFound("Course");
    const course = await CourseModel.findOne({ _id: courseId, archivedAt: null });
    if (!course) throw notFound("Course");
    await this.assertCanManage(course.mentorId, actor);

    if (!course.title?.trim() || !course.tagline?.trim() || !course.description?.trim()) {
      throw new ApiError(400, "COURSE_INCOMPLETE", "Complete title, tagline, and description before submitting for review.");
    }
    const hasLiveLesson = await LessonModel.exists(liveLessonFilter({ courseId: course._id }));
    if (!hasLiveLesson) {
      throw new ApiError(400, "COURSE_NEEDS_LESSONS", "Publish at least one lesson inside the course before submitting for review.");
    }

    course.reviewStatus = "in_review";
    course.submittedForReviewAt = new Date();
    course.reviewNote = null;
    course.isPublished = false;
    await course.save();

    const mentor = course.mentorId ? await MentorModel.findById(course.mentorId).select("name").lean() : null;
    await recordAudit({
      actorId: actor.id,
      actorRole: actor.role === UserRole.ADMIN ? "admin" : "mentor",
      actorEmail: actor.email ?? null,
      action: "course.submitted_for_review",
      entityType: "Course",
      entityId: course._id,
      summary: `Submitted course "${course.title}" for publishing review`,
    });
    if (env.ADMIN_EMAILS.size > 0) {
      await EmailService.sendCourseSubmittedEmail({
        to: [...env.ADMIN_EMAILS],
        courseTitle: course.title,
        courseSlug: course.slug,
        mentorName: mentor?.name ?? actor.email ?? "A mentor",
      });
    }
    return this.studioCourseWithLessons(course._id);
  }

  static async archive(ref: { slug?: string; courseId?: string }, actor: CourseActor) {
    const course = await this.manageable(ref, actor);
    await CourseModel.updateOne({ _id: course._id, archivedAt: null }, { $set: { archivedAt: new Date(), isPublished: false } });
    await recordAudit({
      actorId: actor.id,
      actorRole: actor.role === UserRole.ADMIN ? "admin" : "mentor",
      actorEmail: actor.email ?? null,
      action: "course.archived",
      entityType: "Course",
      entityId: course._id,
      summary: `Archived course "${course.title}"`,
    });
  }

  static async restore(ref: { slug?: string; courseId?: string }, actor: CourseActor) {
    if (ref.courseId && !isValidObjectId(ref.courseId)) throw notFound("Course");
    const filter = ref.courseId
      ? { _id: ref.courseId, archivedAt: op({ $ne: null }) }
      : { slug: ref.slug, archivedAt: op({ $ne: null }) };
    const course = await CourseModel.findOne(filter);
    if (!course) throw notFound("Archived course");
    await this.assertCanManage(course.mentorId, actor);
    course.archivedAt = null;
    course.isPublished = false;
    await course.save();
    await recordAudit({
      actorId: actor.id,
      actorRole: actor.role === UserRole.ADMIN ? "admin" : "mentor",
      actorEmail: actor.email ?? null,
      action: "course.restored",
      entityType: "Course",
      entityId: course._id,
      summary: `Restored archived course "${course.title}" as unpublished`,
    });
    return this.studioCourseWithLessons(course._id);
  }

  static async addLesson(slug: string, input: LessonCreateInput, actor: CourseActor) {
    const course = await this.manageable({ slug }, actor);
    const lesson = await LessonAuthoring.create(course, input);
    await recordAudit({
      actorId: actor.id,
      actorRole: actor.role === UserRole.ADMIN ? "admin" : "mentor",
      actorEmail: actor.email ?? null,
      action: "lesson.created",
      entityType: "Lesson",
      entityId: lesson._id,
      summary: `Added lesson "${lesson.title}" to "${course.title}"`,
    });
    return lesson;
  }

  static async addLessonForStudio(courseId: string, input: LessonCreateInput, actor: CourseActor) {
    const course = await this.manageable({ courseId }, actor);
    const lesson = await LessonAuthoring.create(course, input);
    await recordAudit({
      actorId: actor.id,
      actorRole: actor.role === UserRole.ADMIN ? "admin" : "mentor",
      actorEmail: actor.email ?? null,
      action: "lesson.created",
      entityType: "Lesson",
      entityId: lesson._id,
      summary: `Added lesson "${lesson.title}" to "${course.title}"`,
    });
    return studioLessonView(lesson);
  }

  static async updateLesson(slug: string, lessonId: string, input: LessonPatch, actor: CourseActor) {
    const course = await this.manageable({ slug }, actor);
    const lesson = await LessonAuthoring.update(course, lessonId, input);
    const actorRole = actor.role === UserRole.ADMIN ? "admin" : "mentor";
    await recordAudit({
      actorId: actor.id,
      actorRole,
      actorEmail: actor.email ?? null,
      action: "lesson.updated",
      entityType: "Lesson",
      entityId: lesson._id,
      summary: `Updated lesson "${lesson.title}" in "${course.title}"`,
    });
    if (input.isPublished === false) {
      await LessonAuthoring.unpublishCourseIfNoLiveLessons(course._id, { id: actor.id, role: actorRole, email: actor.email });
    }
    return lesson;
  }

  static async updateLessonForStudio(courseId: string, lessonId: string, input: LessonPatch, actor: CourseActor) {
    if (!isValidObjectId(lessonId)) throw notFound("Lesson");
    const course = await this.manageable({ courseId }, actor);
    const lesson = await LessonAuthoring.update(course, lessonId, input);
    const actorRole = actor.role === UserRole.ADMIN ? "admin" : "mentor";
    await recordAudit({
      actorId: actor.id,
      actorRole,
      actorEmail: actor.email ?? null,
      action: "lesson.updated",
      entityType: "Lesson",
      entityId: lesson._id,
      summary: `Updated lesson "${lesson.title}" in "${course.title}"`,
    });
    if (input.isPublished === false) {
      await LessonAuthoring.unpublishCourseIfNoLiveLessons(course._id, { id: actor.id, role: actorRole, email: actor.email });
    }
    return studioLessonView(lesson);
  }

  static async reorderLessons(slug: string, lessonIds: string[], actor: CourseActor) {
    const course = await this.manageable({ slug }, actor);
    const res = await LessonAuthoring.reorder(course, lessonIds);
    if (res.changed) {
      await recordAudit({
        actorId: actor.id,
        actorRole: actor.role === UserRole.ADMIN ? "admin" : "mentor",
        actorEmail: actor.email ?? null,
        action: "lesson.reordered",
        entityType: "Course",
        entityId: course._id,
        summary: `Reordered lessons in "${course.title}"`,
      });
    }
    return res;
  }

  static async reorderLessonsForStudio(courseId: string, lessonIds: string[], actor: CourseActor) {
    const course = await this.manageable({ courseId }, actor);
    const res = await LessonAuthoring.reorder(course, lessonIds);
    if (res.changed) {
      await recordAudit({
        actorId: actor.id,
        actorRole: actor.role === UserRole.ADMIN ? "admin" : "mentor",
        actorEmail: actor.email ?? null,
        action: "lesson.reordered",
        entityType: "Course",
        entityId: course._id,
        summary: `Reordered lessons in "${course.title}"`,
      });
    }
    return this.studioCourseWithLessons(course._id);
  }

  static async archiveLesson(ref: { slug?: string; courseId?: string }, lessonId: string, actor: CourseActor) {
    if (!isValidObjectId(lessonId)) throw notFound("Lesson");
    const course = await this.manageable(ref, actor);
    const lesson = await LessonModel.findOneAndUpdate(
      { _id: lessonId, courseId: course._id, isDeleted: false },
      { $set: { isDeleted: true } },
      { new: true }
    ).lean();
    if (!lesson) throw notFound("Lesson");
    await LessonAuthoring.unlinkDeletedLessonTag(course._id, lesson.order);
    const actorRole = actor.role === UserRole.ADMIN ? "admin" : "mentor";
    await recordAudit({
      actorId: actor.id,
      actorRole,
      actorEmail: actor.email ?? null,
      action: "lesson.archived",
      entityType: "Lesson",
      entityId: lesson._id,
      summary: `Archived lesson "${lesson.title}" in "${course.title}"`,
    });
    await LessonAuthoring.unpublishCourseIfNoLiveLessons(course._id, { id: actor.id, role: actorRole, email: actor.email });
  }

  static async getPublicLessonNotes(slug: string, lessonId: string) {
    const course = await this.findPublicCourse(slug, "_id").lean();
    if (!course) throw notFound("Course");
    const lesson = await LessonModel.findOne(liveLessonFilter({ _id: lessonId, courseId: course._id })).select("notesMarkdown").lean();
    if (!lesson) throw notFound("Lesson");
    return { notesMarkdown: lesson.notesMarkdown ?? "" };
  }

  static async studioCourseWithLessons(courseId: Types.ObjectId | string) {
    const course = await CourseModel.findById(courseId).populate("mentorId", "name slug").lean();
    if (!course) throw notFound("Course");
    const videos = await LessonModel.find({ courseId: course._id, isDeleted: false }).sort({ order: 1 }).lean();
    return studioCourseView(course, videos);
  }

  private static async manageable(ref: { slug?: string; courseId?: string }, actor: CourseActor) {
    if (ref.courseId && !isValidObjectId(ref.courseId)) throw notFound("Course");
    const filter = ref.courseId ? { _id: ref.courseId, archivedAt: null } : { slug: ref.slug, archivedAt: null };
    const course = await CourseModel.findOne(filter).select("_id title format mentorId").lean();
    if (!course) throw notFound("Course");
    await this.assertCanManage(course.mentorId, actor);
    return course;
  }

  private static async resolveMentorId(requestedMentorId: string | null, actor: CourseActor): Promise<Types.ObjectId | null> {
    if (actor.role === UserRole.ADMIN) {
      if (!requestedMentorId) return null;
      const mentor = await MentorModel.findById(requestedMentorId).select("_id").lean();
      if (!mentor) throw notFound("Mentor");
      return mentor._id;
    }
    const mentor = await MentorModel.findOne({ userId: actor.id }).select("_id isSuspended suspensionReason").lean();
    if (!mentor) throw forbidden();
    if (mentor.isSuspended) {
      throw new ApiError(403, "MENTOR_SUSPENDED", mentor.suspensionReason ? `Your mentor access is suspended: ${mentor.suspensionReason}` : "Your mentor access is currently suspended.");
    }
    return mentor._id;
  }

  private static async assertCanManage(mentorId: Types.ObjectId | null | undefined, actor: CourseActor): Promise<void> {
    if (actor.role === UserRole.ADMIN) return;
    if (!mentorId || !isValidObjectId(actor.id)) throw forbidden();
    const owned = await MentorModel.findOne({ _id: mentorId, userId: actor.id }).select("isSuspended suspensionReason").lean();
    if (!owned) throw forbidden();
    if (owned.isSuspended) {
      throw new ApiError(403, "MENTOR_SUSPENDED", owned.suspensionReason ? `Your mentor access is suspended: ${owned.suspensionReason}` : "Your mentor access is currently suspended.");
    }
  }
}
