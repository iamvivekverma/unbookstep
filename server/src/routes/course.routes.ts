import { Router } from "express";
import { z } from "zod";
import { CourseController } from "../controllers/course.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { requireRole } from "../middlewares/rbac.js";
import { UserRole } from "../models/User.model.js";
import { asyncHandler } from "../utils/async-handler.js";
import { validate } from "../middlewares/validate.js";
import { objectId } from "../validators/common.validators.js";
import { adminCourseCreateSchema, adminCourseParamsSchema, adminCourseUpdateSchema } from "../validators/admin.validators.js";
import { courseCreateSchema, courseListQuerySchema, courseParamsSchema, courseUpdateSchema, lessonCreateSchema, lessonParamsSchema, lessonRefParamsSchema, lessonReorderSchema, lessonUpdateSchema } from "../validators/course.validators.js";
import { requireCsrf } from "../middlewares/csrf.js";
import { publicWriteRateLimit } from "../middlewares/rate-limit.js";

const router = Router();
const studioLessonParams = z.object({ courseId: objectId, lessonId: objectId }).strict();

// Mentor Studio routes (must be mounted BEFORE `/:slug` so "mine" never resolves as a course slug)
router.get("/mine", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), asyncHandler(CourseController.listMine));
router.post("/mine", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ body: adminCourseCreateSchema }), asyncHandler(CourseController.createStudio));
router.patch("/mine/:courseId", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ params: adminCourseParamsSchema, body: adminCourseUpdateSchema }), asyncHandler(CourseController.updateStudio));
router.post("/mine/:courseId/submit-review", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ params: adminCourseParamsSchema }), asyncHandler(CourseController.submitReviewStudio));
router.post("/mine/:courseId/restore", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ params: adminCourseParamsSchema }), asyncHandler(CourseController.restoreStudio));
router.delete("/mine/:courseId", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ params: adminCourseParamsSchema }), asyncHandler(CourseController.archiveStudio));
router.get("/mine/:courseId/lessons/:lessonId", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), validate({ params: studioLessonParams }), asyncHandler(CourseController.getOwnLesson));
router.post("/mine/:courseId/lessons", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ params: adminCourseParamsSchema, body: lessonCreateSchema }), asyncHandler(CourseController.addLessonStudio));
router.put("/mine/:courseId/lessons/order", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ params: adminCourseParamsSchema, body: lessonReorderSchema }), asyncHandler(CourseController.reorderLessonsStudio));
router.patch("/mine/:courseId/lessons/:lessonId", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ params: studioLessonParams, body: lessonUpdateSchema }), asyncHandler(CourseController.updateLessonStudio));
router.delete("/mine/:courseId/lessons/:lessonId", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ params: studioLessonParams }), asyncHandler(CourseController.archiveLessonStudio));

// Public course browsing
router.get("/", validate({ query: courseListQuerySchema }), asyncHandler(CourseController.list));
router.get("/:slug", validate({ params: courseParamsSchema }), asyncHandler(CourseController.getBySlug));
router.get("/:slug/outline", validate({ params: courseParamsSchema }), asyncHandler(CourseController.outline));
router.get("/:slug/lessons/:lessonId/notes", validate({ params: lessonParamsSchema }), asyncHandler(CourseController.notes));
router.get("/:slug/lessons/:lessonRef", validate({ params: lessonRefParamsSchema }), asyncHandler(CourseController.lesson));

// Mentor / Admin slug-addressed course creation and updates
router.post("/", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ body: courseCreateSchema }), asyncHandler(CourseController.create));
router.patch("/:slug", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ params: courseParamsSchema, body: courseUpdateSchema }), asyncHandler(CourseController.update));
router.delete("/:slug", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ params: courseParamsSchema }), asyncHandler(CourseController.archive));
router.post("/:slug/lessons", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ params: courseParamsSchema, body: lessonCreateSchema }), asyncHandler(CourseController.addLesson));
router.put("/:slug/lessons/order", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ params: courseParamsSchema, body: lessonReorderSchema }), asyncHandler(CourseController.reorderLessons));
router.patch("/:slug/lessons/:lessonId", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ params: lessonParamsSchema, body: lessonUpdateSchema }), asyncHandler(CourseController.updateLesson));
router.delete("/:slug/lessons/:lessonId", authenticate, requireRole(UserRole.MENTOR, UserRole.ADMIN), requireCsrf, publicWriteRateLimit, validate({ params: lessonParamsSchema }), asyncHandler(CourseController.archiveLesson));

export default router;
