import { z } from "zod";
import { httpUrl, objectId, slug, youtubeReference } from "./common.validators.js";

const nullableUrl = httpUrl.nullable().optional();

export const courseParamsSchema = z.object({ slug });
export const courseListQuerySchema = z.object({
  format: z.enum(["video", "written", "both", "all"]).optional(),
  language: z.string().trim().max(64).optional(),
  q: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

/* ------------------------------------------------------------------ */
/* Courses                                                             */
/* ------------------------------------------------------------------ */

/**
 * Every editable course field, with NO defaults. Defaults belong to the create schema only.
 * (In zod 4 a default inside `.partial()` is still applied, so an update built from a schema with
 * defaults would quietly reset `isPublished`, `order`, `language` and `format` on every small edit.)
 */
const blankToNullValue = (value: unknown) => (typeof value === "string" && value.trim() === "" ? null : value);

export const courseFields = {
  title: z.string().trim().min(1, "Give the course a title.").max(160, "Course title cannot exceed 160 characters."),
  tagline: z.string().trim().min(1, "Give the course a short tagline.").max(280, "Course tagline cannot exceed 280 characters."),
  description: z.string().trim().min(1, "Add a course description.").max(20_000, "Course description cannot exceed 20,000 characters."),
  playlistUrl: z.preprocess(blankToNullValue, nullableUrl),
  mentorId: objectId.nullable().optional(),
  startDate: z.preprocess(blankToNullValue, z.coerce.date().nullable().optional()),
  language: z.string().trim().min(1, "Specify the course language.").max(64),
  isPublished: z.boolean(),
  order: z.coerce.number().int().min(0).max(1_000_000),
  format: z.enum(["video", "written", "both"]),
  syllabusMarkdown: z.preprocess(blankToNullValue, z.string().max(100_000).nullable().optional()),
};

export const courseCreateSchema = z.object({
  slug,
  ...courseFields,
  language: courseFields.language.default("Hindi"),
  isPublished: courseFields.isPublished.default(false),
  order: courseFields.order.default(0),
  format: courseFields.format.default("both"),
}).strict();

/** A partial update. The slug is not here: a course's address does not change through the mentor API. */
export const courseUpdateSchema = z
  .object({
    ...courseFields,
    expectedUpdatedAt: z.string().datetime().optional(),
  })
  .partial()
  .strict();

/* ------------------------------------------------------------------ */
/* Lessons                                                             */
/* ------------------------------------------------------------------ */

export const lessonParamsSchema = z.object({ slug, lessonId: objectId });

/** A lesson is addressed by its slug, its number in the course, or its id: /courses/docker/lessons/multi-stage-builds */
export const lessonRefParamsSchema = z.object({
  slug,
  lessonRef: z.string().trim().min(1).max(120).regex(/^[A-Za-z0-9_-]+$/, "Not a lesson address."),
});

const lessonKind = z.enum(["video", "article"]);

const lessonSlug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase words separated by hyphens.")
  .max(100)
  .refine((value) => !/^\d+$/.test(value), "An address cannot be only digits: a number means the Nth lesson.");

/** "" from a form field means "nothing", so it is stored as null. */
const blankToNull = (value: unknown) => (typeof value === "string" && value.trim() === "" ? null : value);

/** Lesson fields without defaults, for the same reason as courseFields. */
export const lessonFields = {
  kind: lessonKind,
  youtubeId: z.preprocess(blankToNull, youtubeReference.nullable()),
  title: z.string().trim().min(1, "Give the lesson a title.").max(240),
  slug: z.preprocess(blankToNull, lessonSlug.nullable()),
  section: z.preprocess(blankToNull, z.string().trim().max(120).nullable()),
  description: z.preprocess(blankToNull, z.string().trim().max(10_000).nullable()),
  order: z.coerce.number().int().min(1),
  durationSecs: z.preprocess(blankToNull, z.coerce.number().int().min(0).nullable()),
  notesMarkdown: z.preprocess(blankToNull, z.string().max(100_000).nullable()),
  isPublished: z.boolean(),
};

export type LessonShape = {
  kind?: "video" | "article" | null;
  youtubeId?: string | null;
  notesMarkdown?: string | null;
  isPublished?: boolean | null;
};

/**
 * The rules that depend on more than one field:
 *   - a video lesson needs a video;
 *   - a written lesson that students can see needs some text (keep it a draft while you write).
 * Returns the problems as `{ path, message }`, so the create schema and the update service share one set of rules.
 */
export function lessonShapeProblems(lesson: LessonShape): Array<{ path: string; message: string }> {
  const problems: Array<{ path: string; message: string }> = [];
  const kind = lesson.kind ?? "video";
  if (kind === "video" && lesson.isPublished !== false && !lesson.youtubeId) {
    problems.push({ path: "youtubeId", message: "A published video lesson needs a YouTube link or video ID. Save it as a draft until the video is ready." });
  }
  if (kind === "article" && lesson.isPublished !== false && !(lesson.notesMarkdown ?? "").trim()) {
    problems.push({ path: "notesMarkdown", message: "A published written lesson needs some text. Save it as a draft until it is ready." });
  }
  return problems;
}

export const lessonCreateSchema = z
  .object({
    kind: lessonFields.kind.default("video"),
    youtubeId: lessonFields.youtubeId.optional(),
    title: lessonFields.title,
    slug: lessonFields.slug.optional(),
    section: lessonFields.section.optional(),
    description: lessonFields.description.optional(),
    order: lessonFields.order.optional(),
    durationSecs: lessonFields.durationSecs.optional(),
    notesMarkdown: lessonFields.notesMarkdown.optional(),
    isPublished: lessonFields.isPublished.default(true),
  })
  .strict()
  .superRefine((lesson, ctx) => {
    for (const problem of lessonShapeProblems(lesson)) ctx.addIssue({ code: "custom", path: [problem.path], message: problem.message });
  });

/** A partial update. Rules that need the stored lesson (its kind, its course type) are checked in the service. */
export const lessonUpdateSchema = z.object(lessonFields).partial().strict();

export const lessonReorderSchema = z.object({ lessonIds: z.array(objectId).min(1).max(500) }).strict();
