import { z } from "zod";
import { honeypot, otpCode, permanentEmail } from "./common.validators.js";

const email = z.string().trim().toLowerCase().email().max(254);
export const password = z.string().min(12, "Password must contain at least 12 characters.").max(128, "Password is too long.");
const name = z.string().trim().min(1).max(120);

/** Step 1 of sign-up. Everything is checked now, but nothing is saved until the emailed code is entered. */
export const registerSchema = z.object({ name, email: permanentEmail, password, website: honeypot }).strict();
/** Step 2 of sign-up. The details are sent again with the code, so the server never had to keep them. */
export const registerVerifySchema = z.object({ name, email, password, code: otpCode }).strict();

export const loginSchema = z.object({ email, password: z.string().min(1).max(128) }).strict();
export const emailSchema = z.object({ email }).strict();
export const resetPasswordSchema = z.object({ token: z.string().min(32).max(256), password }).strict();
export const deleteAccountSchema = z.object({
  confirmation: z.literal("DELETE"),
  // Password accounts need this additional confirmation. OAuth-only accounts
  // do not possess a local password and still require an active session + CSRF.
  currentPassword: z.string().min(1).max(128).optional(),
}).strict();
