import { z } from "zod";
import { objectId } from "./common.validators.js";

export const lessonQuerySchema = z.object({ lessonId: objectId }).strict();
export const chatSchema = z.object({ lessonId: objectId, message: z.string().trim().max(3_000).default(""), mode: z.enum(["ask", "recap", "practice"]).default("ask") }).strict();
export const noteSaveSchema = z.object({ lessonId: objectId, body: z.string().max(20_000) }).strict();
export const noteAppendSchema = z.object({ lessonId: objectId, append: z.string().trim().min(1).max(4_000) }).strict();
export const quizSchema = z.object({ lessonId: objectId }).strict();
export const quizAttemptSchema = z.object({ lessonId: objectId, answers: z.array(z.object({ id: z.string().trim().min(1).max(40), choice: z.string().trim().min(1).max(160) }).strict()).min(1).max(10) }).strict();
export const feedbackSchema = z.object({ messageId: objectId, rating: z.union([z.literal(1), z.literal(-1)]), reason: z.string().trim().max(200).optional() }).strict();
