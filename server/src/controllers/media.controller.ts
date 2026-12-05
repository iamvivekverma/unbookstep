import type { Request, Response } from "express";
import { Types } from "mongoose";
import { MediaAssetModel, type AllowedImageMime } from "../models/MediaAsset.model.js";
import { UserRole } from "../models/User.model.js";
import { ApiError, notFound } from "../utils/api-error.js";
import { recordAudit } from "../utils/audit-log.js";
import { sendNoContent, sendOk } from "../utils/api-response.js";

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_ASSETS_PER_OWNER = 100;
export const MAX_TOTAL_BYTES_PER_OWNER = 50 * 1024 * 1024;

/**
 * Verifies exact magic bytes instead of trusting Content-Type or filename extensions.
 * SVG is intentionally excluded so uploaded diagrams can never carry executable script.
 */
export function detectSafeImageMime(buffer: Buffer): AllowedImageMime | null {
  if (buffer.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  // GIF: GIF87a / GIF89a
  const header6 = buffer.subarray(0, 6).toString("ascii");
  if (header6 === "GIF87a" || header6 === "GIF89a") {
    return "image/gif";
  }
  // WEBP: RIFF....WEBP
  if (buffer.subarray(0, 4).toString("ascii") === "RIFF" && buffer.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  return null;
}

export class MediaController {
  static async listImages(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    const filter = req.user.role === UserRole.ADMIN ? {} : { ownerId: req.user.id };
    const assets = await MediaAssetModel.find(filter)
      .select("mimeType byteLength originalName createdAt")
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    sendOk(res, {
      items: assets.map((asset) => {
        const id = asset._id.toString();
        return {
          id,
          path: `/media/images/${id}`,
          mimeType: asset.mimeType,
          byteLength: asset.byteLength,
          originalName: asset.originalName,
          createdAt: asset.createdAt?.toISOString() ?? null,
        };
      }),
    });
  }

  static async uploadImage(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    const body = req.body;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      throw new ApiError(400, "IMAGE_REQUIRED", "Select a PNG, JPEG, WebP, or GIF image up to 2 MB.");
    }
    if (body.length > MAX_IMAGE_BYTES) {
      throw new ApiError(413, "IMAGE_TOO_LARGE", "Images must be 2 MB or smaller.");
    }

    const mimeType = detectSafeImageMime(body);
    if (!mimeType) {
      throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Only PNG, JPEG, WebP, and GIF images are supported.");
    }

    if (req.user.role !== UserRole.ADMIN) {
      const [usage] = await MediaAssetModel.aggregate<{ count: number; totalBytes: number }>([
        { $match: { ownerId: new Types.ObjectId(req.user.id) } },
        { $group: { _id: null, count: { $sum: 1 }, totalBytes: { $sum: "$byteLength" } } },
      ]);
      if ((usage?.count ?? 0) >= MAX_ASSETS_PER_OWNER) {
        throw new ApiError(413, "MEDIA_QUOTA_EXCEEDED", `Upload limit reached (${MAX_ASSETS_PER_OWNER} images max). Delete unused images first.`);
      }
      if ((usage?.totalBytes ?? 0) + body.length > MAX_TOTAL_BYTES_PER_OWNER) {
        throw new ApiError(413, "MEDIA_QUOTA_EXCEEDED", "Media storage quota (50 MB) exceeded. Delete unused images first.");
      }
    }

    const rawName = String(req.headers["x-file-name"] ?? "diagram").replace(/[^A-Za-z0-9._-]/g, "-").slice(0, 120) || "diagram";
    const asset = await MediaAssetModel.create({
      ownerId: req.user.id,
      mimeType,
      byteLength: body.length,
      originalName: rawName,
      data: body,
    });

    const id = asset._id.toString();
    await recordAudit({
      actorId: req.user.id,
      actorRole: req.user.role === UserRole.ADMIN ? "admin" : "mentor",
      actorEmail: req.user.email,
      action: "media.uploaded",
      entityType: "MediaAsset",
      entityId: asset._id,
      summary: `Uploaded image ${rawName} (${Math.max(1, Math.round(body.length / 1024))} KB)`,
    });
    sendOk(res, { id, path: `/media/images/${id}`, mimeType, byteLength: body.length }, 201);
  }

  static async deleteImage(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "Authentication is required.");
    const asset = await MediaAssetModel.findById(String(req.params.id)).select("ownerId originalName").lean();
    if (!asset) throw notFound("Image");
    if (req.user.role !== UserRole.ADMIN && String(asset.ownerId) !== req.user.id) {
      throw new ApiError(403, "FORBIDDEN", "You can only delete images that you uploaded.");
    }
    await MediaAssetModel.deleteOne({ _id: asset._id });
    await recordAudit({
      actorId: req.user.id,
      actorRole: req.user.role === UserRole.ADMIN ? "admin" : "mentor",
      actorEmail: req.user.email,
      action: "media.deleted",
      entityType: "MediaAsset",
      entityId: asset._id,
      summary: `Deleted image ${asset.originalName}`,
    });
    sendNoContent(res);
  }

  static async getImage(req: Request, res: Response): Promise<void> {
    const asset = await MediaAssetModel.findById(String(req.params.id)).select("mimeType byteLength data").lean();
    if (!asset) throw notFound("Image");

    res.setHeader("Content-Type", asset.mimeType);
    res.setHeader("Content-Length", String(asset.byteLength));
    res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=3600");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.send(asset.data);
  }
}
