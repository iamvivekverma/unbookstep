import { Schema, model, Types } from "mongoose";

export interface IReview {
  legacyId?: string | null;
  body: string;
  /** What the learner calls themselves, e.g. "MERN Stack learner". Shown under their words. */
  roleLabel?: string | null;
  authorId: Types.ObjectId;
  isPublished: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ReviewSchema = new Schema<IReview>(
  {
    legacyId: { type: String, unique: true, sparse: true },
    body: { type: String, required: true, trim: true, maxlength: 600 },
    roleLabel: { type: String, trim: true, maxlength: 50, default: null },
    authorId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    isPublished: { type: Boolean, default: false, index: true },
  },
  { timestamps: true, versionKey: false }
);
ReviewSchema.index({ isPublished: 1, createdAt: -1 });
export const ReviewModel = model<IReview>("Review", ReviewSchema);
