import { Router } from "express";
import { AdminController } from "../controllers/admin.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { requireAdminAccess } from "../middlewares/rbac.js";
import { requireCsrf } from "../middlewares/csrf.js";
import { adminRateLimit } from "../middlewares/rate-limit.js";
import { asyncHandler } from "../utils/async-handler.js";
import { validate } from "../middlewares/validate.js";
import { adminCourseCreateSchema, adminCourseParamsSchema, adminCourseReviewSchema, adminCourseUpdateSchema, adminLessonCreateSchema, adminLessonParamsSchema, adminLessonReorderSchema, adminLessonUpdateSchema } from "../validators/admin.validators.js";
import { postParamsSchema, replyParamsSchema } from "../validators/community.validators.js";
import { z } from "zod";
import { objectId } from "../validators/common.validators.js";

const router = Router();
router.use(authenticate, requireAdminAccess, adminRateLimit);

router.get("/courses", asyncHandler(AdminController.dashboard));
router.post("/courses", requireCsrf, validate({ body: adminCourseCreateSchema }), asyncHandler(AdminController.createCourse));
router.patch("/courses/:courseId", requireCsrf, validate({ params: adminCourseParamsSchema, body: adminCourseUpdateSchema }), asyncHandler(AdminController.updateCourse));
router.post("/courses/:courseId/review", requireCsrf, validate({ params: adminCourseParamsSchema, body: adminCourseReviewSchema }), asyncHandler(AdminController.reviewCourse));
router.post("/courses/:courseId/restore", requireCsrf, validate({ params: adminCourseParamsSchema }), asyncHandler(AdminController.restoreCourse));
router.delete("/courses/:courseId", requireCsrf, validate({ params: adminCourseParamsSchema }), asyncHandler(AdminController.archiveCourse));
router.post("/courses/:courseId/lessons", requireCsrf, validate({ params: adminCourseParamsSchema, body: adminLessonCreateSchema }), asyncHandler(AdminController.addLesson));
router.put("/courses/:courseId/lessons/order", requireCsrf, validate({ params: adminCourseParamsSchema, body: adminLessonReorderSchema }), asyncHandler(AdminController.reorderLessons));
router.get("/lessons/:lessonId", validate({ params: adminLessonParamsSchema }), asyncHandler(AdminController.getLesson));
router.patch("/lessons/:lessonId", requireCsrf, validate({ params: adminLessonParamsSchema, body: adminLessonUpdateSchema }), asyncHandler(AdminController.updateLesson));
router.delete("/lessons/:lessonId", requireCsrf, validate({ params: adminLessonParamsSchema }), asyncHandler(AdminController.archiveLesson));

// Content Moderation (P0-10)
router.get("/reviews", validate({ query: z.object({ status: z.enum(["pending", "published", "all"]).default("pending"), page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(20) }).strict() }), asyncHandler(AdminController.listReviews));
router.delete("/reviews/:reviewId", requireCsrf, validate({ params: z.object({ reviewId: objectId }) }), asyncHandler(AdminController.deleteReview));
router.patch("/reviews/:reviewId", requireCsrf, validate({ params: z.object({ reviewId: objectId }), body: z.object({ isPublished: z.boolean() }) }), asyncHandler(AdminController.moderateReview));
router.delete("/posts/:postId", requireCsrf, validate({ params: postParamsSchema }), asyncHandler(AdminController.deletePost));
router.delete("/replies/:replyId", requireCsrf, validate({ params: replyParamsSchema }), asyncHandler(AdminController.deleteReply));
router.patch("/posts/:postId", requireCsrf, validate({ params: postParamsSchema, body: z.object({ isPinned: z.boolean().optional(), isLocked: z.boolean().optional() }) }), asyncHandler(AdminController.moderatePost));

export default router;
