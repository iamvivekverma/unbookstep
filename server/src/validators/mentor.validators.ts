import { z } from "zod";
import { honeypot, httpUrl, objectId, otpCode, permanentEmail, slug } from "./common.validators.js";

const nullableUrl = httpUrl.nullable().optional();
export const mentorSlugParamsSchema = z.object({ slug });
const mentorApplicationBase = z.object({
  name: z.string().trim().min(2, "Enter your full name (at least 2 characters).").max(120, "Name cannot exceed 120 characters."),
  email: z.string().trim().toLowerCase().email("Enter a valid email address.").max(254),
  roleTitle: z.string().trim().max(120, "Role / headline cannot exceed 120 characters.").nullable().optional(),
  youtubeChannel: z.string().trim().max(160, "Channel name cannot exceed 160 characters.").nullable().optional(),
  channelUrl: nullableUrl,
  portfolioUrl: nullableUrl,
  subscribers: z.string().trim().max(50, "Audience size note cannot exceed 50 characters.").nullable().optional(),
  topics: z.string().trim().min(2, "List the technical topics you want to teach.").max(300, "Topics list cannot exceed 300 characters."),
  bio: z.string().trim().max(3_000, "Bio cannot exceed 3,000 characters.").nullable().optional(),
  githubUrl: nullableUrl,
  instagramUrl: nullableUrl,
  twitterUrl: nullableUrl,
  linkedinUrl: nullableUrl,
  website: honeypot,
});
/** "Send me a code": the whole form is checked first, so nobody gets an email for a form that would be refused. Nothing is saved. */
export const mentorApplicationCodeRequestSchema = mentorApplicationBase.extend({ email: permanentEmail }).strict();
/** The final submit: the same form plus the 6-digit code that proves the email address is theirs. */
export const mentorApplicationSchema = mentorApplicationBase.extend({ email: permanentEmail, code: otpCode }).strict();
export const applicationListQuerySchema = z.object({ status: z.enum(["pending", "approved", "rejected", "all"]).optional(), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) }).strict();
export const applicationIdParamsSchema = z.object({ id: objectId });
export const mentorIdParamsSchema = z.object({ id: objectId });
export const rejectionSchema = z.object({ reason: z.string().trim().min(2, "Enter a brief reason to send to the applicant.").max(1_000) }).strict();
export const suspendMentorSchema = z.object({ reason: z.string().trim().min(2, "Enter a reason for suspending this mentor.").max(500) }).strict();
export const myMentorProfileUpdateSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters.").max(120).optional(),
    title: z.string().trim().min(2, "Title must be at least 2 characters.").max(160).optional(),
    bio: z.string().trim().min(10, "Write at least 10 characters for your bio.").max(10_000).optional(),
    youtubeChannel: z.string().trim().max(160).nullable().optional(),
    youtubeUrl: nullableUrl,
    subscribers: z.string().trim().max(50).nullable().optional(),
    topics: z.array(z.string().trim().min(1).max(60)).max(12).optional(),
    githubUrl: nullableUrl,
    twitterUrl: nullableUrl,
    linkedinUrl: nullableUrl,
    websiteUrl: nullableUrl,
  })
  .strict();
