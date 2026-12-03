import { Schema, model, Types } from "mongoose";

export type OneTimeTokenPurpose = "email_verification" | "password_reset";

export interface IOneTimeToken {
  userId: Types.ObjectId;
  purpose: OneTimeTokenPurpose;
  tokenHash: string;
  expiresAt: Date;
  consumedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const OneTimeTokenSchema = new Schema<IOneTimeToken>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    purpose: { type: String, enum: ["email_verification", "password_reset"], required: true },
    tokenHash: { type: String, required: true, unique: true, select: false },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    consumedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);
OneTimeTokenSchema.index({ userId: 1, purpose: 1, consumedAt: 1 });
export const OneTimeTokenModel = model<IOneTimeToken>("OneTimeToken", OneTimeTokenSchema);
