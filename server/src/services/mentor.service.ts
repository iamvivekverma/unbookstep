import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { MentorApplicationModel } from "../models/MentorApplication.model.js";
import { MentorModel } from "../models/Mentor.model.js";
import { CourseModel } from "../models/Course.model.js";
import { UserModel, UserRole, UserStatus } from "../models/User.model.js";
import { EmailService } from "./email.service.js";
import { OtpService } from "./otp.service.js";
import { ApiError, notFound } from "../utils/api-error.js";
import { recordAudit } from "../utils/audit-log.js";
import { op } from "../utils/mongo.js";
import { paginationMeta } from "../utils/pagination.js";

const toSlug = (name: string) => name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 110) || "mentor";
const PUBLIC_MENTOR_FIELDS = "name slug title bio avatarUrl youtubeChannel youtubeUrl subscribers topics rating reviewsCount studentsCount social isFeatured order createdAt updatedAt";

export class MentorService {
  static async listFeatured(page: number, limit: number) {
    const filter = { isFeatured: true, isSuspended: op({ $ne: true }) };
    const [items, total] = await Promise.all([
      MentorModel.find(filter).select(PUBLIC_MENTOR_FIELDS).sort({ order: 1, name: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      MentorModel.countDocuments(filter),
    ]);
    return { items, meta: paginationMeta(page, limit, total) };
  }

  static async getBySlug(slug: string) {
    const mentor = await MentorModel.findOne({ slug, isSuspended: op({ $ne: true }) }).select(PUBLIC_MENTOR_FIELDS).lean();
    if (!mentor) throw notFound("Mentor");
    return mentor;
  }

  /**
   * Step 1 of applying: emails a code to the applicant. The form was already checked by the route's
   * validator, but nothing from it is saved, so the database only grows after the email is proven.
   */
  static async requestApplyCode(input: { name: string; email: string }): Promise<{ resendAfterSeconds: number; expiresInMinutes: number }> {
    const email = input.email.trim().toLowerCase();
    const issued = await OtpService.issue(email, "mentor_apply");
    try {
      await EmailService.sendOtpEmail({ to: email, code: issued.code, purpose: "mentor_apply", name: input.name, ttlMinutes: issued.expiresInMinutes });
    } catch (error) {
      await OtpService.discard(issued.recordId);
      logger.error({ err: error, purpose: "mentor_apply" }, "failed to send mentor application code");
      throw new ApiError(503, "EMAIL_UNAVAILABLE", "We could not send the email. Please try again shortly.");
    }
    return { resendAfterSeconds: issued.resendAfterSeconds, expiresInMinutes: issued.expiresInMinutes };
  }

  /**
   * Step 2: the application is saved only after the emailed code is correct. This matters because
   * approving an application gives the account with that email the mentor role, and emails it.
   */
  static async apply(input: {
    name: string;
    email: string;
    code: string;
    roleTitle?: string | null;
    youtubeChannel?: string | null;
    channelUrl?: string | null;
    portfolioUrl?: string | null;
    subscribers?: string | null;
    topics: string;
    bio?: string | null;
    githubUrl?: string | null;
    instagramUrl?: string | null;
    twitterUrl?: string | null;
    linkedinUrl?: string | null;
  }) {
    const email = input.email.trim().toLowerCase();
    await OtpService.verifyAndConsume(email, "mentor_apply", input.code);

    // Only the owner of this inbox gets this far, so it is safe to say what state the email is in.
    const [pending, approved] = await Promise.all([
      MentorApplicationModel.exists({ email, status: "pending" }),
      MentorApplicationModel.exists({ email, status: "approved" }),
    ]);
    if (pending) throw new ApiError(409, "APPLICATION_EXISTS", "An application for this email is already under review.");
    if (approved) throw new ApiError(409, "APPLICATION_ALREADY_APPROVED", "This email is already approved as a mentor. Sign in with it to continue.");

    const application = await MentorApplicationModel.create({
      name: input.name,
      email,
      emailVerifiedAt: new Date(),
      roleTitle: input.roleTitle ?? null,
      youtubeChannel: input.youtubeChannel ?? (input.channelUrl ? "Channel" : null),
      channelUrl: input.channelUrl ?? null,
      portfolioUrl: input.portfolioUrl ?? null,
      subscribers: input.subscribers ?? null,
      topics: input.topics,
      bio: input.bio ?? null,
      socialLinks: {
        github: input.githubUrl ?? null,
        instagram: input.instagramUrl ?? null,
        twitter: input.twitterUrl ?? null,
        linkedin: input.linkedinUrl ?? null,
        website: input.portfolioUrl ?? null,
      },
    });
    if (env.ADMIN_EMAILS.size > 0) {
      await EmailService.sendNewMentorApplicationEmail({
        to: [...env.ADMIN_EMAILS],
        applicantName: input.name,
        applicantEmail: email,
        topics: input.topics,
      });
    }
    return { id: application._id.toString(), message: "Technical mentor application submitted successfully." };
  }

  static async listApplications(status: "pending" | "approved" | "rejected" | "all" | undefined, page: number, limit: number) {
    const filter = status && status !== "all" ? { status } : {};
    const sortOrder = status === "pending" ? { createdAt: 1 as const } : { createdAt: -1 as const };
    const [items, total, statusBuckets] = await Promise.all([
      MentorApplicationModel.find(filter)
        .populate<{ reviewedBy: { _id: unknown; name?: string | null; email?: string | null } | null }>("reviewedBy", "name email")
        .sort(sortOrder)
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      MentorApplicationModel.countDocuments(filter),
      MentorApplicationModel.aggregate<{ _id: string; count: number }>([
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),
    ]);
    const bucketMap = new Map(statusBuckets.map((entry) => [entry._id, entry.count] as const));
    const pending = bucketMap.get("pending") ?? 0;
    const approved = bucketMap.get("approved") ?? 0;
    const rejected = bucketMap.get("rejected") ?? 0;

    return {
      items: items.map((application) => {
        const reviewer = application.reviewedBy;
        const reviewedByLabel = reviewer && typeof reviewer === "object" && "name" in reviewer
          ? [reviewer.name, reviewer.email ? `(${reviewer.email})` : null].filter(Boolean).join(" ") || String(reviewer._id)
          : application.reviewedBy
            ? String(application.reviewedBy)
            : null;
        return {
          id: application._id.toString(),
          name: application.name,
          email: application.email,
          roleTitle: application.roleTitle ?? null,
          youtubeChannel: application.youtubeChannel ?? null,
          channelUrl: application.channelUrl ?? null,
          portfolioUrl: application.portfolioUrl ?? null,
          subscribers: application.subscribers ?? null,
          topics: application.topics,
          bio: application.bio ?? null,
          socialLinks: application.socialLinks ?? null,
          // False for applications sent before email codes existed: the address was never proven.
          emailVerified: Boolean(application.emailVerifiedAt),
          status: application.status,
          notes: application.notes ?? null,
          approvalEmailSent: application.approvalEmailSent ?? null,
          revokedAt: application.revokedAt?.toISOString() ?? null,
          suspensionReason: application.suspensionReason ?? null,
          reviewedAt: application.reviewedAt?.toISOString() ?? null,
          reviewedBy: reviewedByLabel,
          createdAt: application.createdAt.toISOString(),
        };
      }),
      counts: {
        total: pending + approved + rejected,
        pending,
        approved,
        rejected,
      },
      meta: paginationMeta(page, limit, total),
    };
  }

  static async approve(applicationId: string, adminId: string, options?: { allowUnverified?: boolean }) {
    const application = await MentorApplicationModel.findById(applicationId);
    if (!application) throw notFound("Mentor application");
    if (application.status === "approved") throw new ApiError(409, "APPLICATION_ALREADY_APPROVED", "This application has already been approved.");
    if (!application.emailVerifiedAt && !options?.allowUnverified) {
      throw new ApiError(400, "EMAIL_NOT_VERIFIED", "This application's email address was never verified. Confirm ownership before approving.");
    }

    const user = await UserModel.findOne({ email: application.email });

    // Match an existing mentor profile strictly by verified account ownership or prior linkage
    // to this application — never by user-supplied URLs like channelUrl or GitHub.
    let mentor = user ? await MentorModel.findOne({ userId: user._id }) : null;
    if (!mentor) {
      mentor = await MentorModel.findOne({ sourceApplicationId: application._id });
    }
    if (mentor?.userId && user && !mentor.userId.equals(user._id)) {
      throw new ApiError(409, "MENTOR_ACCOUNT_MISMATCH", "This mentor profile is already linked to a different user account.");
    }

    if (!mentor) {
      const base = toSlug(application.name);
      let slug = base;
      let suffix = 2;
      while (await MentorModel.exists({ slug })) slug = `${base}-${suffix++}`;
      mentor = await MentorModel.create({
        userId: user?._id ?? null,
        sourceApplicationId: application._id,
        name: application.name,
        slug,
        title: application.roleTitle || "Technical Mentor",
        bio: application.bio || "Technical Mentor on Un BookStep",
        youtubeChannel: application.youtubeChannel || "",
        youtubeUrl: application.channelUrl || "",
        subscribers: application.subscribers || "Technical Mentor",
        topics: application.topics.split(",").map((topic) => topic.trim()).filter(Boolean).slice(0, 12),
        social: {
          youtube: application.channelUrl ?? null,
          github: application.socialLinks?.github ?? null,
          twitter: application.socialLinks?.twitter ?? null,
          linkedin: application.socialLinks?.linkedin ?? null,
          website: application.portfolioUrl ?? null,
        },
      });
    } else {
      let changed = false;
      if (user && !mentor.userId) {
        mentor.userId = user._id as never;
        if (!mentor.sourceApplicationId) mentor.sourceApplicationId = application._id as never;
        changed = true;
      }
      if (mentor.isSuspended) {
        mentor.isSuspended = false;
        mentor.suspendedAt = null;
        mentor.suspensionReason = null;
        changed = true;
      }
      if (changed) await mentor.save();
    }

    if (user && user.role !== UserRole.ADMIN) {
      user.role = UserRole.MENTOR;
      await user.save();
    }

    // Mark the application approved last, so a failure above can simply be retried.
    application.status = "approved";
    application.revokedAt = null;
    application.suspensionReason = null;
    application.reviewedBy = adminId as never;
    application.reviewedAt = new Date();
    await application.save();

    await recordAudit({
      actorId: adminId,
      actorRole: "admin",
      action: "mentor_application.approved",
      entityType: "MentorApplication",
      entityId: application._id,
      summary: `Approved technical mentor application for ${application.email}`,
    });

    // An email problem must not undo an approval, but the admin should know it happened.
    let emailSent = false;
    try {
      const result = await EmailService.sendMentorApprovalEmail({
        to: application.email,
        name: application.name,
        youtubeChannel: application.youtubeChannel || "Technical Mentorship",
      });
      emailSent = result.ok;
    } catch (error) {
      logger.error({ err: error, applicationId }, "mentor approval email failed");
    }
    await MentorApplicationModel.updateOne({ _id: application._id }, { $set: { approvalEmailSent: emailSent } });
    return { ...mentor.toObject(), emailSent };
  }

  static async reject(applicationId: string, adminId: string, reason: string) {
    const application = await MentorApplicationModel.findById(applicationId);
    if (!application) throw notFound("Mentor application");
    if (application.status === "approved") throw new ApiError(409, "APPLICATION_ALREADY_APPROVED", "An approved application cannot be rejected.");
    application.status = "rejected";
    application.notes = reason;
    application.reviewedBy = adminId as never;
    application.reviewedAt = new Date();
    await application.save();
    await recordAudit({
      actorId: adminId,
      actorRole: "admin",
      action: "mentor_application.rejected",
      entityType: "MentorApplication",
      entityId: application._id,
      summary: `Rejected mentor application for ${application.email}`,
    });
    const emailSent = await EmailService.sendMentorRejectionEmail({
      to: application.email,
      name: application.name,
      reason,
    });
    return { emailSent };
  }

  static async resendWelcomeEmail(applicationId: string, adminId: string) {
    const application = await MentorApplicationModel.findById(applicationId);
    if (!application) throw notFound("Mentor application");
    if (application.status !== "approved" || application.revokedAt) {
      throw new ApiError(400, "NOT_ACTIVE_APPROVED_APPLICATION", "Welcome emails can only be sent for active approved applications.");
    }
    let emailSent = false;
    try {
      const result = await EmailService.sendMentorApprovalEmail({
        to: application.email,
        name: application.name,
        youtubeChannel: application.youtubeChannel || "Technical Mentorship",
      });
      emailSent = result.ok;
    } catch (error) {
      logger.error({ err: error, applicationId }, "resend mentor welcome email failed");
    }
    await MentorApplicationModel.updateOne({ _id: application._id }, { $set: { approvalEmailSent: emailSent } });
    await recordAudit({
      actorId: adminId,
      actorRole: "admin",
      action: "mentor_application.welcome_resent",
      entityType: "MentorApplication",
      entityId: application._id,
      summary: `Resent mentor welcome email to ${application.email}`,
    });
    return { emailSent };
  }

  static async getMyApplicationStatus(email: string) {
    const latest = await MentorApplicationModel.findOne({ email: email.toLowerCase() })
      .sort({ createdAt: -1 })
      .select("name email roleTitle topics status notes reviewedAt revokedAt suspensionReason emailVerifiedAt createdAt")
      .lean();
    if (!latest) return null;
    return {
      id: latest._id.toString(),
      name: latest.name,
      email: latest.email,
      roleTitle: latest.roleTitle ?? null,
      topics: latest.topics,
      status: latest.status,
      notes: latest.notes ?? null,
      emailVerified: Boolean(latest.emailVerifiedAt),
      revokedAt: latest.revokedAt?.toISOString() ?? null,
      suspensionReason: latest.suspensionReason ?? null,
      reviewedAt: latest.reviewedAt?.toISOString() ?? null,
      createdAt: latest.createdAt.toISOString(),
    };
  }

  static async getMyProfile(userId: string) {
    const mentor = await MentorModel.findOne({ userId, isSuspended: op({ $ne: true }) }).lean();
    if (!mentor) throw notFound("Mentor profile");
    return {
      id: mentor._id.toString(),
      name: mentor.name,
      slug: mentor.slug,
      title: mentor.title,
      bio: mentor.bio,
      youtubeChannel: mentor.youtubeChannel ?? "",
      youtubeUrl: mentor.youtubeUrl ?? "",
      subscribers: mentor.subscribers ?? "",
      topics: mentor.topics ?? [],
      social: mentor.social ?? {},
    };
  }

  static async updateMyProfile(
    userId: string,
    input: {
      name?: string;
      title?: string;
      bio?: string;
      youtubeChannel?: string | null;
      youtubeUrl?: string | null;
      subscribers?: string | null;
      topics?: string[];
      githubUrl?: string | null;
      twitterUrl?: string | null;
      linkedinUrl?: string | null;
      websiteUrl?: string | null;
    },
    actorEmail?: string
  ) {
    const mentor = await MentorModel.findOne({ userId });
    if (!mentor) throw notFound("Mentor profile");
    if (mentor.isSuspended) {
      throw new ApiError(403, "MENTOR_SUSPENDED", "Suspended mentor profiles cannot be edited.");
    }
    if (input.name !== undefined) mentor.name = input.name;
    if (input.title !== undefined) mentor.title = input.title;
    if (input.bio !== undefined) mentor.bio = input.bio;
    if (input.youtubeChannel !== undefined) mentor.youtubeChannel = input.youtubeChannel ?? "";
    if (input.youtubeUrl !== undefined) {
      mentor.youtubeUrl = input.youtubeUrl ?? "";
      mentor.social = { ...(mentor.social ?? {}), youtube: input.youtubeUrl ?? null };
    }
    if (input.subscribers !== undefined) mentor.subscribers = input.subscribers ?? "";
    if (input.topics !== undefined) mentor.topics = input.topics.slice(0, 12);
    if (
      input.githubUrl !== undefined ||
      input.twitterUrl !== undefined ||
      input.linkedinUrl !== undefined ||
      input.websiteUrl !== undefined
    ) {
      mentor.social = {
        ...(mentor.social ?? {}),
        ...(input.githubUrl !== undefined ? { github: input.githubUrl } : {}),
        ...(input.twitterUrl !== undefined ? { twitter: input.twitterUrl } : {}),
        ...(input.linkedinUrl !== undefined ? { linkedin: input.linkedinUrl } : {}),
        ...(input.websiteUrl !== undefined ? { website: input.websiteUrl } : {}),
      };
    }
    await mentor.save();
    await recordAudit({
      actorId: userId,
      actorRole: "mentor",
      actorEmail: actorEmail ?? null,
      action: "mentor.profile_updated",
      entityType: "Mentor",
      entityId: mentor._id,
      summary: `Updated public mentor profile for ${mentor.name}`,
    });
    return this.getMyProfile(userId);
  }

  static async listAdminMentors(page: number, limit: number) {
    const [mentors, total] = await Promise.all([
      MentorModel.find({})
        .populate<{ userId: { _id: unknown; email?: string | null; role?: string | null; status?: string | null } | null }>("userId", "email role status")
        .sort({ isSuspended: 1, order: 1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      MentorModel.countDocuments({}),
    ]);
    const mentorIds = mentors.map((m) => m._id);
    const counts = mentorIds.length
      ? await CourseModel.aggregate<{ _id: unknown; total: number; published: number }>([
          { $match: { mentorId: { $in: mentorIds }, archivedAt: null } },
          { $group: { _id: "$mentorId", total: { $sum: 1 }, published: { $sum: { $cond: ["$isPublished", 1, 0] } } } },
        ])
      : [];
    const countMap = new Map(counts.map((c) => [String(c._id), { total: c.total, published: c.published }]));

    return {
      items: mentors.map((mentor) => {
        const userObj = mentor.userId && typeof mentor.userId === "object" && "email" in mentor.userId ? mentor.userId : null;
        const stats = countMap.get(String(mentor._id)) ?? { total: 0, published: 0 };
        return {
          id: mentor._id.toString(),
          name: mentor.name,
          slug: mentor.slug,
          title: mentor.title,
          email: userObj?.email ?? null,
          userRole: userObj?.role ?? null,
          isSuspended: Boolean(mentor.isSuspended),
          suspendedAt: mentor.suspendedAt?.toISOString() ?? null,
          suspensionReason: mentor.suspensionReason ?? null,
          courseCount: stats.total,
          publishedCourseCount: stats.published,
          createdAt: mentor.createdAt.toISOString(),
        };
      }),
      meta: paginationMeta(page, limit, total),
    };
  }

  static async suspendMentor(mentorId: string, adminId: string, reason: string) {
    const mentor = await MentorModel.findById(mentorId);
    if (!mentor) throw notFound("Mentor");
    mentor.isSuspended = true;
    mentor.suspendedAt = new Date();
    mentor.suspensionReason = reason;
    await mentor.save();

    if (mentor.userId) {
      await UserModel.updateOne(
        { _id: mentor.userId, role: UserRole.MENTOR },
        { $set: { role: UserRole.STUDENT }, $inc: { tokenVersion: 1 } }
      );
    }
    if (mentor.sourceApplicationId) {
      await MentorApplicationModel.updateOne(
        { _id: mentor.sourceApplicationId },
        { $set: { revokedAt: new Date(), suspensionReason: reason } }
      );
    }
    await CourseModel.updateMany(
      { mentorId: mentor._id, archivedAt: null },
      { $set: { isPublished: false, lockedByAdmin: true, lockReason: reason } }
    );
    await recordAudit({
      actorId: adminId,
      actorRole: "admin",
      action: "mentor.suspended",
      entityType: "Mentor",
      entityId: mentor._id,
      summary: `Suspended mentor ${mentor.name}: ${reason}`,
    });
  }

  static async reactivateMentor(mentorId: string, adminId: string) {
    const mentor = await MentorModel.findById(mentorId);
    if (!mentor) throw notFound("Mentor");
    mentor.isSuspended = false;
    mentor.suspendedAt = null;
    mentor.suspensionReason = null;
    await mentor.save();

    if (mentor.userId) {
      await UserModel.updateOne(
        { _id: mentor.userId, status: UserStatus.ACTIVE, role: UserRole.STUDENT },
        { $set: { role: UserRole.MENTOR } }
      );
    }
    if (mentor.sourceApplicationId) {
      await MentorApplicationModel.updateOne(
        { _id: mentor.sourceApplicationId },
        { $set: { revokedAt: null, suspensionReason: null } }
      );
    }
    await recordAudit({
      actorId: adminId,
      actorRole: "admin",
      action: "mentor.reactivated",
      entityType: "Mentor",
      entityId: mentor._id,
      summary: `Reactivated mentor ${mentor.name}`,
    });
  }
}
