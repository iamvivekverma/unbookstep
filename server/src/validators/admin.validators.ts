import { z } from "zod";
import { objectId, slug } from "./common.validators.js";
import { courseCreateSchema, courseFields, lessonCreateSchema, lessonReorderSchema, lessonUpdateSchema } from "./course.validators.js";

export const adminCourseParamsSchema = z.object({ courseId: objectId }).strict();
export const adminLessonParamsSchema = z.object({ lessonId: objectId }).strict();

/** The studio sends "" for a cleared box; the database stores null. */
const blankToNull = (value: unknown) => (typeof value === "string" && value.trim() === "" ? null : value);
const optionalNullable = <T extends z.ZodTypeAny>(schema: T) => z.preprocess(blankToNull, schema);

export const adminCourseCreateSchema = courseCreateSchema.extend({
  playlistUrl: optionalNullable(courseFields.playlistUrl).optional(),
  startDate: optionalNullable(courseFields.startDate).optional(),
  syllabusMarkdown: optionalNullable(courseFields.syllabusMarkdown).optional(),
}).strict();

/**
 * The studio saves the whole form, so `slug` arrives with every save. It is accepted here (and the service
 * only acts on it when it actually changed), because a strict schema would otherwise reject every save.
 */
export const adminCourseUpdateSchema = z.object({
  ...courseFields,
  slug,
  playlistUrl: optionalNullable(courseFields.playlistUrl).optional(),
  startDate: optionalNullable(courseFields.startDate).optional(),
  syllabusMarkdown: optionalNullable(courseFields.syllabusMarkdown).optional(),
  expectedUpdatedAt: z.string().datetime().optional(),
}).partial().strict();

export const adminCourseReviewSchema = z.object({
  action: z.enum(["approve", "request_changes", "lock", "unlock"]),
  note: optionalNullable(z.string().trim().max(1_000)).optional(),
  publish: z.boolean().optional(),
}).strict();

export const adminLessonCreateSchema = lessonCreateSchema;
export const adminLessonUpdateSchema = lessonUpdateSchema;
export const adminLessonReorderSchema = lessonReorderSchema;
