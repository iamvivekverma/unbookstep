import { Schema, model, Types } from "mongoose";

export const ALLOWED_IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export type AllowedImageMime = (typeof ALLOWED_IMAGE_MIMES)[number];

export interface IMediaAsset {
  ownerId: Types.ObjectId;
  mimeType: AllowedImageMime;
  byteLength: number;
  originalName: string;
  data: Buffer;
  createdAt: Date;
}

const MediaAssetSchema = new Schema<IMediaAsset>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    mimeType: { type: String, enum: ALLOWED_IMAGE_MIMES, required: true },
    byteLength: { type: Number, required: true, min: 1, max: 2 * 1024 * 1024 },
    originalName: { type: String, default: "image", trim: true, maxlength: 120 },
    data: { type: Buffer, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false }
);

export const MediaAssetModel = model<IMediaAsset>("MediaAsset", MediaAssetSchema);
