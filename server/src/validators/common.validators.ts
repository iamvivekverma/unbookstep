import { isValidObjectId } from "mongoose";
import { z } from "zod";
import { isDisposableEmail } from "../utils/email-domain.js";
import { extractYouTubeId } from "../utils/lesson-content.js";

export const objectId = z.string().refine(isValidObjectId, "Invalid resource identifier.");
export const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase words separated by hyphens.").max(120);
export const httpUrl = z.string().trim().max(2048).url().refine((u) => /^https?:\/\//i.test(u), "Use an http(s) link.");
export const youtubeId = z.string().trim().regex(/^[A-Za-z0-9_-]{11}$/, "Paste the 11-character video ID.");
/**
 * What a person pastes into the studio: the 11-character id OR any usual YouTube link. The value that
 * comes out is always the bare id, so a pasted link can never be stored and break the player.
 */
export const youtubeReference = z
  .string()
  .trim()
  .min(1, "Add the YouTube link or video ID.")
  .transform((value, ctx) => {
    const id = extractYouTubeId(value);
    if (!id) {
      ctx.addIssue({ code: "custom", message: "That is not a YouTube video link or an 11-character video ID." });
      return z.NEVER;
    }
    return id;
  });

/** The 6 digits a person types in from the email. Spaces around it are ignored. */
export const otpCode = z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code from your email.");
/**
 * A hidden form field that real people never see or fill in. Bots that fill in every field give
 * themselves away; the API then pretends everything worked and quietly does nothing.
 */
export const honeypot = z.string().max(200).optional();
/** An email address we are about to send a code to: throw-away mailbox providers are refused. */
export const permanentEmail = z
  .string()
  .trim()
  .toLowerCase()
  .email()
  .max(254)
  .refine((value) => !isDisposableEmail(value), "Please use a permanent email address. Temporary inboxes are not accepted.");
