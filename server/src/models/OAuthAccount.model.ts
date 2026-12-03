import { Schema, model, Types } from "mongoose";

export type OAuthProvider = "google" | "apple";

export interface IOAuthAccount {
  userId: Types.ObjectId;
  provider: OAuthProvider;
  providerAccountId: string;
  createdAt: Date;
  updatedAt: Date;
}

const OAuthAccountSchema = new Schema<IOAuthAccount>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    provider: { type: String, enum: ["google", "apple"], required: true },
    providerAccountId: { type: String, required: true, maxlength: 512 },
  },
  { timestamps: true, versionKey: false }
);
OAuthAccountSchema.index({ provider: 1, providerAccountId: 1 }, { unique: true });
OAuthAccountSchema.index({ userId: 1, provider: 1 }, { unique: true });
export const OAuthAccountModel = model<IOAuthAccount>("OAuthAccount", OAuthAccountSchema);
