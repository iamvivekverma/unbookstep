import { z } from "zod";
import { objectId } from "./common.validators.js";

export const lessonProgressParamsSchema = z.object({ lessonId: objectId });
export const lessonProgressSchema = z.object({ isCompleted: z.boolean() }).strict();
export const courseProgressParamsSchema = z.object({ courseId: objectId });
export const syllabusProgressSchema = z.object({ keys: z.array(z.string().min(1).max(200)).min(1).max(200), isCompleted: z.boolean() }).strict();
