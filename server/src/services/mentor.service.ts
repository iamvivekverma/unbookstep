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
const normalizeChannelUrl = (url: string) => url.trim().toLowerCase().replace(/\/+$/, "");

export class MentorService {
  static async listFeatured(page: number, limit: number) {
    const filter = { isFeatured: true };
    const [items, total] = await Promise.all([
      MentorModel.find(filter).sort({ order: 1, name: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      MentorModel.countDocuments(filter),
    ]);
    return { items, meta: paginationMeta(page, limit, total) };
  }

  static async getBySlug(slug: string) {
    const mentor = await MentorModel.findOne({ slug }).lean();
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
    const [items, total] = await Promise.all([
      MentorApplicationModel.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      MentorApplicationModel.countDocuments(filter),
    ]);
    return {
      items: items.map((application) => ({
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
        reviewedAt: application.reviewedAt?.toISOString() ?? null,
        reviewedBy: application.reviewedBy?.toString() ?? null,
        createdAt: application.createdAt.toISOString(),
      })),
      meta: paginationMeta(page, limit, total),
    };
  }

  static async approve(applicationId: string, adminId: string) {
    const application = await MentorApplicationModel.findById(applicationId);
    if (!application) throw notFound("Mentor application");
    if (application.status === "approved") throw new ApiError(409, "APPLICATION_ALREADY_APPROVED", "This application has already been approved.");

    const user = await UserModel.findOne({ email: application.email });

    // Reuse an existing profile only when we can prove it is the same person: the same account,
    // the same channel, or the same GitHub. Never match on display name: two different people
    // can share a name, and that would hand one of them the other's profile.
    const channelUrl = application.channelUrl ? normalizeChannelUrl(application.channelUrl) : "";
    const sameIdentity = [
      ...(user ? [{ userId: user._id }] : []),
      ...(channelUrl ? [{ youtubeUrl: application.channelUrl! }, { youtubeUrl: channelUrl }, { youtubeUrl: `${channelUrl}/` }] : []),
      ...(application.socialLinks?.github ? [{ "social.github": application.socialLinks.github }] : []),
    ];
    let mentor = sameIdentity.length ? await MentorModel.findOne({ $or: sameIdentity }) : null;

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
