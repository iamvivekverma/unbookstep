import { logger } from "../config/logger.js";
import { MentorApplicationModel } from "../models/MentorApplication.model.js";
import { MentorModel } from "../models/Mentor.model.js";
import { UserModel, UserRole } from "../models/User.model.js";
import { AdminAuditLogModel } from "../models/AdminAuditLog.model.js";
import { EmailService } from "./email.service.js";
import { OtpService } from "./otp.service.js";
import { ApiError, notFound } from "../utils/api-error.js";
import { paginationMeta } from "../utils/pagination.js";

const toSlug = (name: string) => name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 110) || "mentor";
const PUBLIC_MENTOR_FIELDS = "name slug title bio avatarUrl youtubeChannel youtubeUrl subscribers topics rating reviewsCount studentsCount social isFeatured order createdAt updatedAt";

export class MentorService {
  static async listFeatured(page: number, limit: number) {
    const filter = { isFeatured: true };
    const [items, total] = await Promise.all([
      MentorModel.find(filter).select(PUBLIC_MENTOR_FIELDS).sort({ order: 1, name: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      MentorModel.countDocuments(filter),
    ]);
    return { items, meta: paginationMeta(page, limit, total) };
  }

  static async getBySlug(slug: string) {
    const mentor = await MentorModel.findOne({ slug }).select(PUBLIC_MENTOR_FIELDS).lean();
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
    return { id: application._id.toString(), message: "Technical mentor application submitted successfully." };
  }

  static async listApplications(status: "pending" | "approved" | "rejected" | "all" | undefined, page: number, limit: number) {
    const filter = status && status !== "all" ? { status } : {};
    const [items, total, statusBuckets] = await Promise.all([
      MentorApplicationModel.find(filter)
        .populate<{ reviewedBy: { _id: unknown; name?: string | null; email?: string | null } | null }>("reviewedBy", "name email")
        .sort({ createdAt: -1 })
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
    } else if (user && !mentor.userId) {
      mentor.userId = user._id as never;
      if (!mentor.sourceApplicationId) mentor.sourceApplicationId = application._id as never;
      await mentor.save();
    }

    if (user && user.role !== UserRole.ADMIN) {
      user.role = UserRole.MENTOR;
      await user.save();
    }

    // Mark the application approved last, so a failure above can simply be retried.
    application.status = "approved";
    application.reviewedBy = adminId as never;
    application.reviewedAt = new Date();
    await application.save();

    await AdminAuditLogModel.create({ adminId, action: "mentor_application.approved", entityType: "MentorApplication", entityId: application._id, summary: `Approved technical mentor application for ${application.email}` });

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
    await AdminAuditLogModel.create({ adminId, action: "mentor_application.rejected", entityType: "MentorApplication", entityId: application._id, summary: `Rejected mentor application for ${application.email}` });
  }
}
