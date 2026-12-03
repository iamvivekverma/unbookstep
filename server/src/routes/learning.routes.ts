import { Router } from "express";
import { LearningController } from "../controllers/learning.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { requireCsrf } from "../middlewares/csrf.js";
import { publicWriteRateLimit } from "../middlewares/rate-limit.js";
import { validate } from "../middlewares/validate.js";
import { courseProgressParamsSchema, lessonProgressParamsSchema, lessonProgressSchema, syllabusProgressSchema } from "../validators/learning.validators.js";
import { asyncHandler } from "../utils/async-handler.js";

const router = Router();
router.get("/resume", authenticate, asyncHandler(LearningController.resume));
router.get("/courses/:courseId/progress", authenticate, validate({ params: courseProgressParamsSchema }), asyncHandler(LearningController.courseProgress));
router.put("/lessons/:lessonId/progress", authenticate, requireCsrf, publicWriteRateLimit, validate({ params: lessonProgressParamsSchema, body: lessonProgressSchema }), asyncHandler(LearningController.setLessonProgress));
router.put("/courses/:courseId/syllabus-progress", authenticate, requireCsrf, publicWriteRateLimit, validate({ params: courseProgressParamsSchema, body: syllabusProgressSchema }), asyncHandler(LearningController.setSyllabusProgress));
export default router;
