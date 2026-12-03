import { HydratedDocument, Schema, model } from "mongoose";

export enum UserRole {
  STUDENT = "student",
  MENTOR = "mentor",
  ADMIN = "admin",
}

export enum UserStatus {
  ACTIVE = "active",
  SUSPENDED = "suspended",
  PENDING_VERIFICATION = "pending_verification",
}

export interface IUser {
  name: string;
  email: string;
  role: UserRole;
  permissions: string[];
  avatarUrl?: string | null;
  passwordHash?: string | null;
  emailVerifiedAt?: Date | null;
  status: UserStatus;
  tokenVersion: number;
  legacyId?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<IUser>;

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    role: {
      type: String,
      enum: Object.values(UserRole),
      default: UserRole.STUDENT,
      index: true,
    },
    permissions: { type: [String], default: [] },
    avatarUrl: { type: String, default: null, maxlength: 2048 },
    passwordHash: { type: String, default: null, select: false },
    emailVerifiedAt: { type: Date, default: null },
    status: { type: String, enum: Object.values(UserStatus), default: UserStatus.PENDING_VERIFICATION, index: true },
    tokenVersion: { type: Number, default: 0, min: 0 },
    legacyId: { type: String, unique: true, sparse: true },
  },
  { timestamps: true, versionKey: false }
);

// Before email codes existed, sign-up created the account first and verified later, so junk
// accounts that never verified could pile up. New sign-ups can no longer create them; this
// quietly deletes any that are still left after 7 days. Verified accounts are never touched
// (the partial filter only matches "pending_verification").
UserSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: 7 * 24 * 60 * 60, partialFilterExpression: { status: UserStatus.PENDING_VERIFICATION } }
);

export const UserModel = model<IUser>("User", UserSchema);
