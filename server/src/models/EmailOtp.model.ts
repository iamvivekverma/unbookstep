import { Schema, model } from "mongoose";

export type EmailOtpPurpose = "signup" | "mentor_apply";

/**
 * A one-time code that proves someone can read an inbox, BEFORE we store anything about them.
 *
 * This is the only thing written to the database before an email address is proven:
 * no user, no mentor application, no password hash. At most one record exists per
 * (email, purpose), so a bot cannot grow the collection by hammering one address, and every
 * record deletes itself shortly after its hourly window ends (TTL index below).
 */
export interface IEmailOtp {
  email: string;
  purpose: EmailOtpPurpose;
  /** HMAC of the code (never the code itself). */
  codeHash: string;
  /** The current code stops working at this time. */
  codeExpiresAt: Date;
  /** Wrong guesses against the current code. Reset when a new code is sent. */
  attempts: number;
  /** Codes sent in the current hour-long window (resend cap). */
  sendCount: number;
  lastSentAt: Date;
  windowStartedAt: Date;
  /** TTL: the whole record disappears when this passes (the hourly window plus one code lifetime). */
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const EmailOtpSchema = new Schema<IEmailOtp>(
  {
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    purpose: { type: String, enum: ["signup", "mentor_apply"], required: true },
    codeHash: { type: String, required: true, select: false },
    codeExpiresAt: { type: Date, required: true },
    attempts: { type: Number, required: true, min: 0 },
    sendCount: { type: Number, required: true, min: 1 },
    lastSentAt: { type: Date, required: true },
    windowStartedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true, versionKey: false }
);
// One live record per address and purpose. This is also what makes "send a code" race-safe.
EmailOtpSchema.index({ email: 1, purpose: 1 }, { unique: true });

export const EmailOtpModel = model<IEmailOtp>("EmailOtp", EmailOtpSchema);
