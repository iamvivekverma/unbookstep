import { isValidObjectId } from "mongoose";
import { AdminAuditLogModel } from "../models/AdminAuditLog.model.js";
import { CourseModel } from "../models/Course.model.js";
import { LessonModel } from "../models/Lesson.model.js";
import { MentorApplicationModel } from "../models/MentorApplication.model.js";
import { MentorModel } from "../models/Mentor.model.js";
import { UserModel, UserRole } from "../models/User.model.js";
import { PostModel, ReplyModel } from "../models/Community.model.js";
import { LearningProgressModel } from "../models/Learning.model.js";
import { ApiError, notFound } from "../utils/api-error.js";
import { recordAudit } from "../utils/audit-log.js";
import { isDuplicateKeyError, op } from "../utils/mongo.js";
import { groupStudioLessonsByCourse, studioCourseView, studioLessonView } from "../utils/studio-view.js";
import { CourseService, type CourseUpdatePayload } from "./course.service.js";
import { EmailService } from "./email.service.js";
import { LessonAuthoring } from "./lesson-authoring.service.js";
import type { LessonCreateInput, LessonPatch } from "./lesson-planning.js";

type CourseInput = Record<string, unknown>;

const asId = (value: unknown) => String(value);

export class AdminService {
  static async dashboard() {
    const activeCourseFilter = { archivedAt: null };
    const [courses, lessonsByCourse, mentors, courseCount, publishedCourses, pendingReviewCourses, archivedCourses, pendingApplications, videoCount, users, posts, replies, completions, activity] = await Promise.all([
      CourseModel.find({}).populate("mentorId", "name slug").sort({ archivedAt: 1, order: 1, title: 1 }).lean(),
      groupStudioLessonsByCourse(),
      MentorModel.find({ isSuspended: op({ $ne: true }) }).select("name slug title").sort({ name: 1 }).lean(),
      CourseModel.countDocuments(activeCourseFilter),
      CourseModel.countDocuments({ ...activeCourseFilter, isPublished: true }),
      CourseModel.countDocuments({ ...activeCourseFilter, reviewStatus: "in_review" }),
      CourseModel.countDocuments({ archivedAt: op({ $ne: null }) }),
      MentorApplicationModel.countDocuments({ status: "pending" }),
      LessonModel.countDocuments({ isDeleted: false }),
      UserModel.countDocuments(),
      PostModel.countDocuments(),
      ReplyModel.countDocuments(),
      LearningProgressModel.countDocuments({ isCompleted: true }),
      AdminAuditLogModel.find()
        .populate<{ adminId: { _id: unknown; name?: string | null; email?: string | null; role?: string | null } | null }>("adminId", "name email role")
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
    ]);
    return {
      courses: courses.map((course) => studioCourseView(course, lessonsByCourse.get(asId(course._id)) ?? [])),
      mentors: mentors.map((mentor) => ({
        id: asId(mentor._id),
        name: mentor.name,
        slug: mentor.slug,
        title: mentor.title,
      })),
      overview: {
        counts: {
          courses: courseCount,
          publishedCourses,
          pendingReviewCourses,
          archivedCourses,
          pendingApplications,
          videos: videoCount,
          users,
          posts,
          replies,
          completions,
        },
        activity: activity.map((event) => {
          const actorObj = event.adminId && typeof event.adminId === "object" && "email" in event.adminId ? event.adminId : null;
          const actorEmail = event.actorEmail ?? actorObj?.email ?? null;
          const actorRole = event.actorRole ?? (actorObj?.role === "mentor" ? "mentor" : actorObj?.role === "admin" ? "admin" : "system");
          return {
            id: asId(event._id),
            action: event.action,
            entityType: event.entityType,
            summary: event.summary,
            actorRole,
            actorEmail,
            actorName: actorObj?.name ?? null,
            createdAt: event.createdAt.toISOString(),
          };
        }),
      },
    };
  }

  static async createCourse(input: CourseInput, adminId: string, adminEmail?: string) {
    if (input.slug === "mine") {
      throw new ApiError(409, "COURSE_SLUG_TAKEN", "This course address is reserved.", [{ path: "slug", message: "Reserved address." }]);
    }
    const takenHistory = await CourseModel.exists({ slugHistory: String(input.slug ?? "") });
    if (takenHistory) {
      throw new ApiError(409, "COURSE_SLUG_TAKEN", `The address "${String(input.slug ?? "")}" redirects to another course.`, [{ path: "slug", message: "Reserved redirect address." }]);
    }
    try {
      const course = await CourseModel.create({
        ...input,
        archivedAt: null,
        reviewStatus: input.isPublished ? "approved" : "draft",
        lockedByAdmin: false,
      });
      await this.audit(adminId, "course.created", "Course", course._id, `Created course ${course.title}`, adminEmail);
      return this.courseWithLessons(course._id.toString());
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ApiError(409, "COURSE_SLUG_TAKEN", `Another course already uses the address "${String(input.slug ?? "")}".`, [{ path: "slug", message: "Already used." }]);
      }
      throw error;
    }
  }

  static async updateCourse(courseId: string, input: CourseInput, adminId: string, adminEmail?: string) {
    if (!isValidObjectId(courseId)) throw notFound("Course");
    const course = await CourseModel.findOne({ _id: courseId, archivedAt: null });
    if (!course) throw notFound("Course");
    await CourseService.applyCourseUpdate(course, input as CourseUpdatePayload, { id: adminId, role: UserRole.ADMIN, email: adminEmail ?? null });
    return this.courseWithLessons(courseId);
  }

  static async reviewCourse(
    courseId: string,
    adminId: string,
    payload: { action: "approve" | "request_changes" | "lock" | "unlock"; note?: string | null; publish?: boolean },
    adminEmail?: string
  ) {
    if (!isValidObjectId(courseId)) throw notFound("Course");
    const course = await CourseModel.findOne({ _id: courseId, archivedAt: null });
    if (!course) throw notFound("Course");

    const trimmedNote = payload.note?.trim() || null;
    course.reviewedBy = adminId as never;
    course.reviewedAt = new Date();
    if (payload.action === "approve") {
      course.reviewStatus = "approved";
      course.lockedByAdmin = false;
      course.lockReason = null;
      course.reviewNote = trimmedNote;
      if (payload.publish) course.isPublished = true;
    } else if (payload.action === "request_changes") {
      course.reviewStatus = "changes_requested";
      course.isPublished = false;
      course.reviewNote = trimmedNote ?? "Please address the reviewer feedback and resubmit.";
    } else if (payload.action === "lock") {
      course.lockedByAdmin = true;
      course.isPublished = false;
      course.reviewStatus = "changes_requested";
      course.lockReason = trimmedNote ?? "Unpublished by moderator.";
      course.reviewNote = course.lockReason;
    } else {
      course.lockedByAdmin = false;
      course.lockReason = null;
      course.reviewNote = trimmedNote;
    }
    await course.save();

    const actionLabels = {
      approve: payload.publish ? "Approved & published" : "Approved",
      request_changes: "Requested changes for",
      lock: "Unpublished & locked",
      unlock: "Unlocked",
    };
    await this.audit(
      adminId,
      `course.review_${payload.action}`,
      "Course",
      course._id,
      `${actionLabels[payload.action]} course "${course.title}"`,
      adminEmail
    );

    if (course.mentorId) {
      const mentor = await MentorModel.findById(course.mentorId).populate<{ userId: { email?: string | null } | null }>("userId", "email").lean();
      const mentorEmail = mentor?.userId && typeof mentor.userId === "object" ? mentor.userId.email : null;
      if (mentorEmail) {
        await EmailService.sendCourseReviewedEmail({
          to: mentorEmail,
          mentorName: mentor?.name ?? "Mentor",
          courseTitle: course.title,
          action: payload.action,
          note: trimmedNote ?? course.lockReason ?? course.reviewNote,
        });
      }
    }
    return this.courseWithLessons(courseId);
  }

  static async archiveCourse(courseId: string, adminId: string, adminEmail?: string) {
    const course = await CourseModel.findOneAndUpdate({ _id: courseId, archivedAt: null }, { $set: { archivedAt: new Date(), isPublished: false } }, { new: true }).lean();
    if (!course) throw notFound("Course");
    await this.audit(adminId, "course.archived", "Course", course._id, `Archived course ${course.title}`, adminEmail);
  }

  static async restoreCourse(courseId: string, adminId: string, adminEmail?: string) {
    return CourseService.restore({ courseId }, { id: adminId, role: UserRole.ADMIN, email: adminEmail ?? null });
  }

  static async addLesson(courseId: string, input: LessonCreateInput, adminId: string, adminEmail?: string) {
    if (!isValidObjectId(courseId)) throw notFound("Course");
    const course = await CourseModel.findOne({ _id: courseId, archivedAt: null }).select("_id title format").lean();
    if (!course) throw notFound("Course");
    const lesson = await LessonAuthoring.create(course, input);
    await this.audit(adminId, "lesson.created", "Lesson", lesson._id, `Added lesson ${lesson.title} to ${course.title}`, adminEmail);
    return studioLessonView(lesson);
  }

  /** Puts a course's lessons in the order of `lessonIds` (all of them) and renumbers them. */
  static async reorderLessons(courseId: string, lessonIds: string[], adminId: string, adminEmail?: string) {
    if (!isValidObjectId(courseId)) throw notFound("Course");
    const course = await CourseModel.findOne({ _id: courseId, archivedAt: null }).select("_id title format").lean();
    if (!course) throw notFound("Course");
    const { changed } = await LessonAuthoring.reorder(course, lessonIds);
    if (changed) await this.audit(adminId, "lesson.reordered", "Course", course._id, `Reordered the lessons of ${course.title}`, adminEmail);
    return this.courseWithLessons(courseId);
  }

  /** Full lesson (notes and description included) for the editor. The dashboard omits them to stay light. */
  static async getLesson(lessonId: string) {
    if (!isValidObjectId(lessonId)) throw notFound("Lesson");
    const lesson = await LessonModel.findOne({ _id: lessonId, isDeleted: false }).lean();
    if (!lesson) throw notFound("Lesson");
    return studioLessonView(lesson);
  }

  static async updateLesson(lessonId: string, input: LessonPatch, adminId: string, adminEmail?: string) {
    if (!isValidObjectId(lessonId)) throw notFound("Lesson");
    const existing = await LessonModel.findOne({ _id: lessonId, isDeleted: false }).select("courseId").lean();
    if (!existing) throw notFound("Lesson");
    const course = await CourseModel.findOne({ _id: existing.courseId, archivedAt: null }).select("_id format").lean();
    if (!course) throw notFound("Course");
    const lesson = await LessonAuthoring.update(course, lessonId, input);
    await this.audit(adminId, "lesson.updated", "Lesson", lesson._id, `Updated lesson ${lesson.title}`, adminEmail);
    if (input.isPublished === false) {
      await LessonAuthoring.unpublishCourseIfNoLiveLessons(course._id, { id: adminId, role: "admin", email: adminEmail ?? null });
    }
    return studioLessonView(lesson);
  }

  static async archiveLesson(lessonId: string, adminId: string, adminEmail?: string) {
    if (!isValidObjectId(lessonId)) throw notFound("Lesson");
    const lesson = await LessonModel.findOneAndUpdate({ _id: lessonId, isDeleted: false }, { $set: { isDeleted: true } }, { new: true }).lean();
    if (!lesson) throw notFound("Lesson");
    await LessonAuthoring.unlinkDeletedLessonTag(lesson.courseId, lesson.order);
    await this.audit(adminId, "lesson.archived", "Lesson", lesson._id, `Archived lesson ${lesson.title}`, adminEmail);
    await LessonAuthoring.unpublishCourseIfNoLiveLessons(lesson.courseId, { id: adminId, role: "admin", email: adminEmail ?? null });
  }

  private static async courseWithLessons(courseId: string) {
    if (!isValidObjectId(courseId)) throw new ApiError(400, "INVALID_ID", "Invalid course identifier.");
    return CourseService.studioCourseWithLessons(courseId);
  }

  static async audit(adminId: string, action: string, entityType: string, entityId: unknown, summary: string, actorEmail?: string | null) {
    await recordAudit({
      actorId: adminId,
      actorRole: "admin",
      actorEmail: actorEmail ?? null,
      action,
      entityType,
      entityId,
      summary,
    });
  }
}
