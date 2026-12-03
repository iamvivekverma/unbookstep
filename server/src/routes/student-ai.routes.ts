import { Router } from "express";
import { StudentAiController } from "../controllers/student-ai.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import { requireCsrf } from "../middlewares/csrf.js";
import { aiRateLimit, publicWriteRateLimit } from "../middlewares/rate-limit.js";
import { asyncHandler } from "../utils/async-handler.js";
import { validate } from "../middlewares/validate.js";
import { chatSchema, feedbackSchema, lessonQuerySchema, noteAppendSchema, noteSaveSchema, quizAttemptSchema, quizSchema } from "../validators/student-ai.validators.js";

const router = Router();

router.get("/thread", authenticate, validate({ query: lessonQuerySchema }), asyncHandler(StudentAiController.thread));
router.delete("/thread", authenticate, requireCsrf, publicWriteRateLimit, validate({ query: lessonQuerySchema }), asyncHandler(StudentAiController.clearThread));
router.get("/notes", authenticate, validate({ query: lessonQuerySchema }), asyncHandler(StudentAiController.notes));
router.put("/notes", authenticate, requireCsrf, publicWriteRateLimit, validate({ body: noteSaveSchema }), asyncHandler(StudentAiController.saveNotes));
router.post("/notes", authenticate, requireCsrf, publicWriteRateLimit, validate({ body: noteAppendSchema }), asyncHandler(StudentAiController.appendNote));
router.post("/chat", authenticate, requireCsrf, aiRateLimit, validate({ body: chatSchema }), asyncHandler(StudentAiController.chat));
router.post("/feedback", authenticate, requireCsrf, publicWriteRateLimit, validate({ body: feedbackSchema }), asyncHandler(StudentAiController.feedback));
router.post("/quiz", authenticate, requireCsrf, aiRateLimit, validate({ body: quizSchema }), asyncHandler(StudentAiController.quiz));
router.post("/quiz/attempt", authenticate, requireCsrf, publicWriteRateLimit, validate({ body: quizAttemptSchema }), asyncHandler(StudentAiController.submitQuiz));

export default router;
