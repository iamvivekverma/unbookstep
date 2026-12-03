import { Router } from "express";
import { CourseController } from "../controllers/course.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { requireRole } from "../middlewares/rbac.js";
import { UserRole } from "../models/User.model.js";
import { asyncHandler } from "../utils/async-handler.js";
import { validate } from "../middlewares/validate.js";
import { courseCreateSchema, courseListQuerySchema, courseParamsSchema, courseUpdateSchema, lessonCreateSchema, lessonParamsSchema, lessonRefParamsSchema, lessonReorderSchema, lessonUpdateSchema } from "../validators/course.validators.js";
import { requireCsrf } from "../middlewares/csrf.js";
import { publicWriteRateLimit } from "../middlewares/rate-limit.js";

const router = Router();

// Public course browsing
router.get("/", validate({ query: courseListQuerySchema }), asyncHandler(CourseController.list));
router.get("/:slug", validate({ params: courseParamsSchema }), asyncHandler(CourseController.getBySlug));
router.get("/:slug/outline", validate({ params: courseParamsSchema }), asyncHandler(CourseController.outline));
router.get("/:slug/lessons/:lessonId/notes", validate({ params: lessonParamsSchema }), asyncHandler(CourseController.notes));
router.get("/:slug/lessons/:lessonRef", validate({ params: lessonRefParamsSchema }), asyncHandler(CourseController.lesson));

// Mentor / Admin course creation and updates
router.post("/", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ body: courseCreateSchema }), asyncHandler(CourseController.create));
router.patch("/:slug", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ params: courseParamsSchema, body: courseUpdateSchema }), asyncHandler(CourseController.update));
router.post("/:slug/lessons", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ params: courseParamsSchema, body: lessonCreateSchema }), asyncHandler(CourseController.addLesson));
router.put("/:slug/lessons/order", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ params: courseParamsSchema, body: lessonReorderSchema }), asyncHandler(CourseController.reorderLessons));
router.patch("/:slug/lessons/:lessonId", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ params: lessonParamsSchema, body: lessonUpdateSchema }), asyncHandler(CourseController.updateLesson));

export default router;
