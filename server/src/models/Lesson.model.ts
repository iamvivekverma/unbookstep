import { Schema, model, Types } from "mongoose";
import { op } from "../utils/mongo.js";
import type { LessonKind } from "../utils/lesson-content.js";

export interface ILesson {
  legacyId?: string | null;
  courseId: Types.ObjectId;
  /** "video" lessons play a YouTube video; "article" lessons are written (no video at all). */
  kind: LessonKind;
  /** The 11-character YouTube id. Only video lessons have one. */
  youtubeId?: string | null;
  /** The lesson's address inside its course: /courses/<course>/<slug>. Unique per course. */
  slug?: string | null;
  /** The chapter this lesson sits under in the course outline, e.g. "Container foundations". */
  section?: string | null;
  title: string;
  /** A one- or two-sentence summary. Shown under the title, in the outline and in search results. */
  description?: string | null;
  order: number;
  durationSecs?: number | null;
  /** The written text, as Markdown: the whole lesson for an article, the notes for a video. */
  notesMarkdown?: string | null;
  /** Worked out when the text is saved, so the outline can show it without loading every lesson. */
  readingMinutes?: number | null;
  /** Drafts are visible in the studio only. Lessons saved before this field existed count as published. */
  isPublished: boolean;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const LessonSchema = new Schema<ILesson>(
  {
    legacyId: { type: String, unique: true, sparse: true },
    courseId: { type: Schema.Types.ObjectId, ref: "Course", required: true, index: true },
    kind: { type: String, enum: ["video", "article"], default: "video" },
    youtubeId: { type: String, default: null, trim: true, maxlength: 64 },
    slug: { type: String, default: null, trim: true, lowercase: true, maxlength: 100 },
    section: { type: String, default: null, trim: true, maxlength: 120 },
    title: { type: String, required: true, trim: true, maxlength: 240 },
    description: { type: String, default: null, maxlength: 10_000 },
    order: { type: Number, required: true, min: 1 },
    durationSecs: { type: Number, default: null, min: 0 },
    notesMarkdown: { type: String, default: null, maxlength: 100_000 },
    readingMinutes: { type: Number, default: null, min: 0, max: 600 },
    isPublished: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false, index: true },
  },
  { timestamps: true, versionKey: false }
);

LessonSchema.index({ courseId: 1, order: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });
// One address per lesson inside a course. Only live lessons that have a slug take part, so a deleted
// lesson frees its address and older lessons without one do not collide with each other.
LessonSchema.index({ courseId: 1, slug: 1 }, { unique: true, partialFilterExpression: { isDeleted: false, slug: { $type: "string" } } });

export const LessonModel = model<ILesson>("Lesson", LessonSchema);

/**
 * The lessons a student may see: not deleted and not a draft. Use it in every query a student can reach
 * (the course page, progress, the study assistant), so a draft never leaks.
 *
 * It is a function because it holds a query operator, which `sanitizeFilter` (config/database.ts) only
 * lets through when wrapped in op(). Lessons saved before drafts existed have no `isPublished` at all,
 * and `$ne: false` keeps them visible.
 */
export function liveLessonFilter<T extends Record<string, unknown> = Record<string, never>>(extra?: T) {
  return { isDeleted: false as const, isPublished: op({ $ne: false }), ...(extra ?? ({} as T)) };
}

/** The same rule for aggregation pipelines, where mongoose does not sanitise and op() is not needed. */
export const LIVE_LESSON_MATCH = { isDeleted: false, isPublished: { $ne: false } } as const; // spread into a $match stage
