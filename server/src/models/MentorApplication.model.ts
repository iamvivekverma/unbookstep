import { Schema, model, Types } from "mongoose";

export interface IMentorApplication {
  legacyId?: string | null;
  name: string;
  email: string;
  roleTitle?: string | null;
  youtubeChannel?: string | null;
  channelUrl?: string | null;
  portfolioUrl?: string | null;
  subscribers?: string | null;
  topics: string;
  bio?: string | null;
  socialLinks?: {
    github?: string | null;
    instagram?: string | null;
    twitter?: string | null;
    linkedin?: string | null;
    website?: string | null;
  };
  /** Set when the applicant entered the emailed code. Applications from before codes existed have none. */
  emailVerifiedAt?: Date | null;
  status: "pending" | "approved" | "rejected";
  reviewedBy?: Types.ObjectId | null;
  reviewedAt?: Date | null;
  approvalEmailSent?: boolean | null;
  revokedAt?: Date | null;
  suspensionReason?: string | null;
  notes?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const MentorApplicationSchema = new Schema<IMentorApplication>(
  {
    legacyId: { type: String, unique: true, sparse: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    roleTitle: { type: String, default: null, trim: true, maxlength: 120 },
    youtubeChannel: { type: String, default: null, trim: true, maxlength: 160 },
    channelUrl: { type: String, default: null, trim: true, maxlength: 2048 },
    portfolioUrl: { type: String, default: null, trim: true, maxlength: 2048 },
    subscribers: { type: String, default: null },
    topics: { type: String, required: true, maxlength: 300 },
    bio: { type: String, default: null, maxlength: 3_000 },
    socialLinks: {
      github: { type: String, default: null },
      instagram: { type: String, default: null },
      twitter: { type: String, default: null },
      linkedin: { type: String, default: null },
      website: { type: String, default: null },
    },
    emailVerifiedAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      index: true,
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewedAt: { type: Date, default: null },
    approvalEmailSent: { type: Boolean, default: null },
    revokedAt: { type: Date, default: null },
    suspensionReason: { type: String, default: null, maxlength: 500 },
    notes: { type: String, default: null },
  },
  { timestamps: true, versionKey: false }
);

MentorApplicationSchema.index({ status: 1, createdAt: 1 });
MentorApplicationSchema.index({ status: 1, createdAt: -1 });

export const MentorApplicationModel = model<IMentorApplication>(
  "MentorApplication",
  MentorApplicationSchema
);
