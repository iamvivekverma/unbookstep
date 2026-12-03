import mongoose from "mongoose";
import argon2 from "argon2";
import { AdminAuditLogModel } from "../models/AdminAuditLog.model.js";
import { AdminAiConversationModel, AdminAiDraftModel, AdminAiMessageModel } from "../models/AdminAi.model.js";
import { PostModel, ReplyModel } from "../models/Community.model.js";
import { CourseModel } from "../models/Course.model.js";
import { LessonModel } from "../models/Lesson.model.js";
import { LearningProgressModel, StudentNoteModel, SyllabusProgressModel } from "../models/Learning.model.js";
import { MentorApplicationModel } from "../models/MentorApplication.model.js";
import { MentorModel } from "../models/Mentor.model.js";
import { OAuthAccountModel } from "../models/OAuthAccount.model.js";
import { EmailOtpModel } from "../models/EmailOtp.model.js";
import { OneTimeTokenModel } from "../models/OneTimeToken.model.js";
import { RefreshTokenModel } from "../models/RefreshToken.model.js";
import { ReviewModel } from "../models/Review.model.js";
import { LessonQuizModel, StudentAiFeedbackModel, StudentAiMessageModel, StudentQuizAttemptModel } from "../models/StudentAi.model.js";
import { UserModel, UserRole, UserStatus } from "../models/User.model.js";
import { ApiError, notFound } from "../utils/api-error.js";
import { EmailService } from "./email.service.js";
import { op } from "../utils/mongo.js";

const deletedPostTitle = "Deleted account";
const deletedPostBody = "This post was removed when its author deleted their account.";

/** All currently persisted user data has an explicit entry here. Add new
 * user-linked models to both exportData and deleteAccount before release. */
export class AccountService {
  static async exportData(userId: string) {
    const user = await UserModel.findById(userId).select("name email avatarUrl role permissions emailVerifiedAt status createdAt updatedAt").lean();
    if (!user) throw notFound("Account");
    const mentor = await MentorModel.findOne({ userId }).lean();
    const mentorId = mentor?._id;
    const courseIds = mentorId ? (await CourseModel.find({ mentorId }).select("_id").lean()).map((course) => course._id) : [];
    const [oauthAccounts, sessions, oneTimeTokens, posts, replies, reviews, progress, syllabusProgress, notes, aiMessages, aiFeedback, quizAttempts, adminAiConversations, adminAiMessages, adminAiDrafts, applications, courses, lessons, auditEvents] = await Promise.all([
      OAuthAccountModel.find({ userId }).select("provider providerAccountId createdAt").lean(),
      RefreshTokenModel.find({ userId }).select("familyId expiresAt revokedAt createdByIp userAgent createdAt").lean(),
      OneTimeTokenModel.find({ userId }).select("purpose expiresAt consumedAt createdAt").lean(),
      PostModel.find({ authorId: userId }).lean(),
      ReplyModel.find({ authorId: userId }).lean(),
      ReviewModel.find({ authorId: userId }).lean(),
      LearningProgressModel.find({ userId }).lean(),
      SyllabusProgressModel.find({ userId }).lean(),
      StudentNoteModel.find({ userId }).lean(),
      StudentAiMessageModel.find({ userId }).lean(),
      StudentAiFeedbackModel.find({ userId }).lean(),
      StudentQuizAttemptModel.find({ userId }).lean(),
      AdminAiConversationModel.find({ adminId: userId }).lean(),
      AdminAiMessageModel.find({ conversationId: op({ $in: await AdminAiConversationModel.find({ adminId: userId }).distinct("_id") }) }).lean(),
      AdminAiDraftModel.find({ adminId: userId }).lean(),
      MentorApplicationModel.find({ email: user.email }).lean(),
      courseIds.length ? CourseModel.find({ _id: op({ $in: courseIds }) }).lean() : [],
      courseIds.length ? LessonModel.find({ courseId: op({ $in: courseIds }) }).lean() : [],
      AdminAuditLogModel.find({ adminId: userId }).lean(),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      account: user,
      signInMethods: oauthAccounts,
      sessionSecurity: sessions,
      oneTimeTokens,
      profile: mentor ?? null,
      mentorApplications: applications,
      courses,
      lessons,
      community: { posts, replies, reviews },
      learning: { progress, syllabusProgress, notes, aiMessages, aiFeedback, quizAttempts },
      adminAi: { conversations: adminAiConversations, messages: adminAiMessages, drafts: adminAiDrafts },
      adminAuditEvents: auditEvents,
    };
  }

  static async deleteAccount(userId: string, currentPassword?: string) {
    const user = await UserModel.findById(userId).select("+passwordHash name email role");
    if (!user) throw notFound("Account");
    if (user.passwordHash) {
      if (!currentPassword || !(await argon2.verify(user.passwordHash, currentPassword))) {
        throw new ApiError(403, "REAUTHENTICATION_REQUIRED", "Enter your current password to delete this account.");
      }
    }
    if (user.role === UserRole.ADMIN) {
      const activeAdmins = await UserModel.countDocuments({ role: UserRole.ADMIN, status: UserStatus.ACTIVE });
      if (activeAdmins <= 1) throw new ApiError(409, "LAST_ADMIN", "The final active administrator cannot delete their account. Assign another administrator first.");
    }

    const name = user.name;
    const email = user.email;
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const mentor = await MentorModel.findOne({ userId }).session(session).lean();
        const courseIds = mentor ? (await CourseModel.find({ mentorId: mentor._id }).session(session).select("_id").lean()).map((course) => course._id) : [];
        const courseLessonIds = courseIds.length ? (await LessonModel.find({ courseId: op({ $in: courseIds }) }).session(session).select("_id").lean()).map((lesson) => lesson._id) : [];
        const applications = await MentorApplicationModel.find({ email }).session(session).select("_id").lean();
        const applicationIds = applications.map((application) => application._id);

        if (courseIds.length) {
          await LessonQuizModel.deleteMany({ lessonId: op({ $in: courseLessonIds }) }).session(session);
          await LessonModel.deleteMany({ courseId: op({ $in: courseIds }) }).session(session);
          await CourseModel.deleteMany({ _id: op({ $in: courseIds }) }).session(session);
        }
        if (mentor) await MentorModel.deleteOne({ _id: mentor._id }).session(session);
        await MentorApplicationModel.deleteMany({ email }).session(session);

        // Retain replies written by other people, but replace this account's
        // public post text and identity instead of retaining it.
        await PostModel.updateMany({ authorId: user._id }, { $set: { authorId: null, title: deletedPostTitle, body: deletedPostBody, tag: null, isPinned: false, isLocked: true } }).session(session);
        await ReplyModel.deleteMany({ authorId: user._id }).session(session);
        await ReviewModel.deleteMany({ authorId: user._id }).session(session);
        await LearningProgressModel.deleteMany({ userId: user._id }).session(session);
        await SyllabusProgressModel.deleteMany({ userId: user._id }).session(session);
        await StudentNoteModel.deleteMany({ userId: user._id }).session(session);
        const aiMessages = await StudentAiMessageModel.find({ userId: user._id }).session(session).select("_id").lean();
        await StudentAiFeedbackModel.deleteMany({ $or: [{ userId: user._id }, ...(aiMessages.length ? [{ messageId: op({ $in: aiMessages.map((message) => message._id) }) }] : [])] }).session(session);
        await StudentAiMessageModel.deleteMany({ userId: user._id }).session(session);
        await StudentQuizAttemptModel.deleteMany({ userId: user._id }).session(session);
        const adminConversations = await AdminAiConversationModel.find({ adminId: user._id }).session(session).select("_id").lean();
        await AdminAiMessageModel.deleteMany({ conversationId: op({ $in: adminConversations.map((conversation) => conversation._id) }) }).session(session);
        await AdminAiConversationModel.deleteMany({ adminId: user._id }).session(session);
        await AdminAiDraftModel.deleteMany({ adminId: user._id }).session(session);
        await OAuthAccountModel.deleteMany({ userId: user._id }).session(session);
        await OneTimeTokenModel.deleteMany({ userId: user._id }).session(session);
        await EmailOtpModel.deleteMany({ email }).session(session);
        await RefreshTokenModel.deleteMany({ userId: user._id }).session(session);
        await AdminAuditLogModel.updateMany({ adminId: user._id }, { $set: { adminId: null } }).session(session);
        if (applicationIds.length) {
          await AdminAuditLogModel.deleteMany({ entityType: "MentorApplication", entityId: op({ $in: applicationIds }) }).session(session);
        }
        await UserModel.deleteOne({ _id: user._id }).session(session);
      });
    } finally {
      await session.endSession();
    }

    // A delivery failure must not roll back an already-completed deletion.
    await EmailService.sendAccountDeletionEmail({ to: email, name });
  }
}
