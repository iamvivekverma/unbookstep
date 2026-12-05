import { Schema, model, Types } from "mongoose";

export interface IMentorSocialLinks {
  youtube?: string | null;
  github?: string | null;
  twitter?: string | null;
  linkedin?: string | null;
  website?: string | null;
}

export interface IMentor {
  legacyId?: string | null;
  userId?: Types.ObjectId;
  /** The mentor application this profile was created from (used to link the account later). */
  sourceApplicationId?: Types.ObjectId | null;
  name: string;
  slug: string;
  title: string;
  bio: string;
  avatarUrl?: string;
  youtubeChannel: string;
  youtubeUrl: string;
  subscribers: string;
  rating: number;
  reviewsCount: number;
  studentsCount: number;
  topics: string[];
  social: IMentorSocialLinks;
  isFeatured: boolean;
  isSuspended: boolean;
  suspendedAt?: Date | null;
  suspensionReason?: string | null;
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

const MentorSchema = new Schema<IMentor>(
  {
    legacyId: { type: String, unique: true, sparse: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: undefined },
    sourceApplicationId: { type: Schema.Types.ObjectId, ref: "MentorApplication", default: null, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 120 },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    bio: { type: String, required: true, maxlength: 10_000 },
    avatarUrl: { type: String, default: null, maxlength: 2048 },
    youtubeChannel: { type: String, default: "", trim: true, maxlength: 160 },
    youtubeUrl: { type: String, default: "", trim: true, maxlength: 2048 },
    subscribers: { type: String, default: "0 Learners" },
    rating: { type: Number, default: 5.0, min: 1, max: 5 },
    reviewsCount: { type: Number, default: 0 },
    studentsCount: { type: Number, default: 0 },
    topics: [{ type: String }],
    social: {
      youtube: { type: String, default: null },
      github: { type: String, default: null },
      twitter: { type: String, default: null },
      linkedin: { type: String, default: null },
      website: { type: String, default: null },
    },
    isFeatured: { type: Boolean, default: true },
    isSuspended: { type: Boolean, default: false, index: true },
    suspendedAt: { type: Date, default: null },
    suspensionReason: { type: String, default: null, maxlength: 500 },
    order: { type: Number, default: 0 },
  },
  { timestamps: true, versionKey: false }
);

export const MentorModel = model<IMentor>("Mentor", MentorSchema);
