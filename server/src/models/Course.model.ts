import { Schema, model, Types } from "mongoose";

export type CourseReviewStatus = "draft" | "in_review" | "changes_requested" | "approved";

export interface ICourse {
  legacyId?: string | null;
  slug: string;
  slugHistory: string[];
  title: string;
  tagline: string;
  description: string;
  playlistUrl?: string | null;
  mentorId?: Types.ObjectId | null;
  startDate?: Date | null;
  language: string;
  isPublished: boolean;
  reviewStatus: CourseReviewStatus;
  submittedForReviewAt?: Date | null;
  reviewedAt?: Date | null;
  reviewedBy?: Types.ObjectId | null;
  reviewNote?: string | null;
  lockedByAdmin: boolean;
  lockReason?: string | null;
  order: number;
  format: "video" | "written" | "both";
  syllabusMarkdown?: string | null;
  archivedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const CourseSchema = new Schema<ICourse>(
  {
    legacyId: { type: String, unique: true, sparse: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 120 },
    slugHistory: { type: [String], default: [], index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    tagline: { type: String, required: true, trim: true, maxlength: 280 },
    description: { type: String, required: true, maxlength: 20_000 },
    playlistUrl: { type: String, default: null, maxlength: 2048 },
    mentorId: { type: Schema.Types.ObjectId, ref: "Mentor", default: null, index: true },
    startDate: { type: Date, default: null },
    language: { type: String, default: "Hindi", trim: true, maxlength: 64 },
    isPublished: { type: Boolean, default: true, index: true },
    reviewStatus: {
      type: String,
      enum: ["draft", "in_review", "changes_requested", "approved"],
      default: "draft",
      index: true,
    },
    submittedForReviewAt: { type: Date, default: null },
    reviewedAt: { type: Date, default: null },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewNote: { type: String, default: null, maxlength: 1_000 },
    lockedByAdmin: { type: Boolean, default: false, index: true },
    lockReason: { type: String, default: null, maxlength: 1_000 },
    order: { type: Number, default: 0 },
    format: { type: String, enum: ["video", "written", "both"], default: "both" },
    syllabusMarkdown: { type: String, default: null, maxlength: 100_000 },
    // Keep removed courses for auditability and safe recovery. Public queries always
    // exclude archived records.
    archivedAt: { type: Date, default: null, index: true },
  },
  { timestamps: true, versionKey: false }
);

CourseSchema.index({ isPublished: 1, archivedAt: 1, order: 1 });
CourseSchema.index({ reviewStatus: 1, archivedAt: 1, updatedAt: -1 });
CourseSchema.index({ mentorId: 1, updatedAt: -1 });

export const CourseModel = model<ICourse>("Course", CourseSchema);
