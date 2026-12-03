import { Schema, model, Types } from "mongoose";

export interface IRefreshToken {
  userId: Types.ObjectId;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt?: Date | null;
  replacedByHash?: string | null;
  createdByIp?: string | null;
  userAgent?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const RefreshTokenSchema = new Schema<IRefreshToken>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    familyId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true, select: false },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    revokedAt: { type: Date, default: null },
    replacedByHash: { type: String, default: null, select: false },
    createdByIp: { type: String, default: null, maxlength: 128 },
    userAgent: { type: String, default: null, maxlength: 512 },
  },
  { timestamps: true, versionKey: false }
);
RefreshTokenSchema.index({ familyId: 1, revokedAt: 1 });
export const RefreshTokenModel = model<IRefreshToken>("RefreshToken", RefreshTokenSchema);
