import { z } from "zod";
import { honeypot, httpUrl, objectId, otpCode, permanentEmail, slug } from "./common.validators.js";

const nullableUrl = httpUrl.nullable().optional();
export const mentorSlugParamsSchema = z.object({ slug });
const mentorApplicationBase = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  roleTitle: z.string().trim().max(120).nullable().optional(),
  youtubeChannel: z.string().trim().max(160).nullable().optional(),
  channelUrl: nullableUrl,
  portfolioUrl: nullableUrl,
  subscribers: z.string().trim().max(50).nullable().optional(),
  topics: z.string().trim().min(2).max(300),
  bio: z.string().trim().max(3_000).nullable().optional(),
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
export const rejectionSchema = z.object({ reason: z.string().trim().min(1).max(1_000) }).strict();
