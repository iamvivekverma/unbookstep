import express, { Router } from "express";
import { z } from "zod";
import { MAX_IMAGE_BYTES, MediaController } from "../controllers/media.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { requireCsrf } from "../middlewares/csrf.js";
import { publicWriteRateLimit } from "../middlewares/rate-limit.js";
import { requireRole } from "../middlewares/rbac.js";
import { validate } from "../middlewares/validate.js";
import { UserRole } from "../models/User.model.js";
import { asyncHandler } from "../utils/async-handler.js";
import { objectId } from "../validators/common.validators.js";

const router = Router();

router.get(
  "/images",
  authenticate,
  requireRole(UserRole.MENTOR, UserRole.ADMIN),
  asyncHandler(MediaController.listImages)
);

router.post(
  "/images",
  authenticate,
  requireRole(UserRole.MENTOR, UserRole.ADMIN),
  requireCsrf,
  publicWriteRateLimit,
  express.raw({
    type: ["image/png", "image/jpeg", "image/webp", "image/gif", "application/octet-stream"],
    limit: MAX_IMAGE_BYTES,
  }),
  asyncHandler(MediaController.uploadImage)
);

router.delete(
  "/images/:id",
  authenticate,
  requireRole(UserRole.MENTOR, UserRole.ADMIN),
  requireCsrf,
  validate({ params: z.object({ id: objectId }).strict() }),
  asyncHandler(MediaController.deleteImage)
);

router.get(
  "/images/:id",
  validate({ params: z.object({ id: objectId }).strict() }),
  asyncHandler(MediaController.getImage)
);

export default router;
