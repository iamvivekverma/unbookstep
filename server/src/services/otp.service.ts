import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import type { Types } from "mongoose";
import { env } from "../config/env.js";
import { EmailOtpModel, type EmailOtpPurpose } from "../models/EmailOtp.model.js";
import { ApiError } from "../utils/api-error.js";
import { op } from "../utils/mongo.js";

export const OTP_LENGTH = 6;
/** Resend cap window: at most OTP_MAX_SENDS_PER_HOUR codes per address inside this window. */
const WINDOW_MS = 60 * 60 * 1000;

// A dedicated key, so a leaked database cannot be used to brute-force the six digits offline.
const hmacKey = createHmac("sha256", env.COOKIE_SECRET).update("unbookstep:email-otp:v1").digest();

const hashCode = (email: string, purpose: EmailOtpPurpose, code: string): string =>
  createHmac("sha256", hmacKey).update(`${purpose}\n${email}\n${code}`).digest("hex");

const sameHash = (a: string, b: string): boolean => {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
};

export const generateOtpCode = (): string => String(randomInt(0, 10 ** OTP_LENGTH)).padStart(OTP_LENGTH, "0");

const isDuplicateKey = (error: unknown): boolean =>
  typeof error === "object" && error !== null && (error as { code?: number }).code === 11000;

const waitText = (seconds: number): string => (seconds < 90 ? `${seconds} second${seconds === 1 ? "" : "s"}` : `${Math.ceil(seconds / 60)} minutes`);

export type IssuedOtp = {
  /** The plain code. It goes into the email and nowhere else; only its hash is stored. */
  code: string;
  recordId: Types.ObjectId;
  resendAfterSeconds: number;
  expiresInMinutes: number;
};

export class OtpService {
  /**
   * Creates or refreshes the code for this address. Safe to call concurrently: the cooldown and
   * the hourly cap are enforced inside one atomic database write, so two simultaneous requests
   * can never both get a code.
   *
   * Throws 429 OTP_COOLDOWN / OTP_LIMIT when the address is being asked for codes too quickly.
   */
  static async issue(email: string, purpose: EmailOtpPurpose): Promise<IssuedOtp> {
    const now = Date.now();
    const code = generateOtpCode();
    const codeHash = hashCode(email, purpose, code);

    // An expired window can linger until MongoDB's TTL job (about once a minute) removes it.
    // Clear it so a finished window never blocks a fresh start.
    await EmailOtpModel.deleteOne({ email, purpose, windowStartedAt: op({ $lte: new Date(now - WINDOW_MS) }) });

    try {
      const record = await EmailOtpModel.findOneAndUpdate(
        {
          email,
          purpose,
          // Only an eligible record matches: cooled down and under the hourly cap.
          lastSentAt: op({ $lte: new Date(now - env.OTP_RESEND_COOLDOWN_SECONDS * 1000) }),
          sendCount: op({ $lt: env.OTP_MAX_SENDS_PER_HOUR }),
        },
        {
          $set: { codeHash, codeExpiresAt: new Date(now + env.OTP_TTL_MINUTES * 60_000), lastSentAt: new Date(now), attempts: 0 },
          $inc: { sendCount: 1 },
          // Outlives the last code that can be issued inside the window, so cleanup never cuts a code short.
          $setOnInsert: { windowStartedAt: new Date(now), expiresAt: new Date(now + WINDOW_MS + env.OTP_TTL_MINUTES * 60_000) },
        },
        // If no eligible record matched, the upsert tries to insert a second record for the same
        // (email, purpose). The unique index rejects it, which is how "too soon" is detected.
        { upsert: true, new: true }
      );
      return { code, recordId: record._id, resendAfterSeconds: env.OTP_RESEND_COOLDOWN_SECONDS, expiresInMinutes: env.OTP_TTL_MINUTES };
    } catch (error) {
      if (isDuplicateKey(error)) throw await this.throttleError(email, purpose);
      throw error;
    }
  }

  /** Forgets a code that could not be delivered, so the person can try again straight away. */
  static async discard(recordId: Types.ObjectId): Promise<void> {
    await EmailOtpModel.deleteOne({ _id: recordId });
  }

  /**
   * Checks the code and, if it is right, uses it up. Every call counts as an attempt BEFORE the
   * code is compared, so parallel guesses cannot sneak past the attempt limit.
   *
   * Every failure looks the same (400 INVALID_OTP) so nobody can learn whether a code was ever
   * requested for an address.
   */
  static async verifyAndConsume(email: string, purpose: EmailOtpPurpose, code: string): Promise<void> {
    const now = new Date();
    const record = await EmailOtpModel.findOneAndUpdate(
      { email, purpose, codeExpiresAt: op({ $gt: now }), attempts: op({ $lt: env.OTP_MAX_ATTEMPTS }) },
      { $inc: { attempts: 1 } },
      { new: true }
    ).select("+codeHash");

    if (!record) {
      const locked = await EmailOtpModel.exists({ email, purpose, codeExpiresAt: op({ $gt: now }), attempts: op({ $gte: env.OTP_MAX_ATTEMPTS }) });
      throw this.invalid(Boolean(locked));
    }

    if (!sameHash(record.codeHash, hashCode(email, purpose, code))) {
      throw this.invalid(record.attempts >= env.OTP_MAX_ATTEMPTS);
    }

    // Right code. Delete the record; if a parallel request already did, only one of them wins.
    const consumed = await EmailOtpModel.findOneAndDelete({ _id: record._id, codeHash: record.codeHash });
    if (!consumed) throw this.invalid(false);
  }

  private static invalid(locked: boolean): ApiError {
    return new ApiError(
      400,
      "INVALID_OTP",
      locked
        ? "Too many incorrect attempts. Please request a new code."
        : "That code is incorrect or has expired. Check the latest email we sent, or request a new code."
    );
  }

  private static async throttleError(email: string, purpose: EmailOtpPurpose): Promise<ApiError> {
    const record = await EmailOtpModel.findOne({ email, purpose }).lean();
    const now = Date.now();
    if (record && record.sendCount >= env.OTP_MAX_SENDS_PER_HOUR) {
      const seconds = Math.max(1, Math.ceil((record.windowStartedAt.getTime() + WINDOW_MS - now) / 1000));
      return new ApiError(429, "OTP_LIMIT", `Too many codes were requested for this email. Please try again in ${waitText(seconds)}.`, undefined, seconds);
    }
    const seconds = record ? Math.max(1, Math.ceil((record.lastSentAt.getTime() + env.OTP_RESEND_COOLDOWN_SECONDS * 1000 - now) / 1000)) : 1;
    return new ApiError(429, "OTP_COOLDOWN", `Please wait ${waitText(seconds)} before requesting another code.`, undefined, seconds);
  }
}
