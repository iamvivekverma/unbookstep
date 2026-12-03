/**
 * The rules for creating, editing and reordering lessons, written as plain functions: they take what is
 * already stored and what was asked for, and either return exactly what to write or throw a clear ApiError.
 * No database, so every rule is unit-tested (tests/lesson-planning.test.ts). lesson-authoring.service.ts
 * does the loading and saving around them, and both the admin studio and the mentor routes use it, so the two
 * can never disagree about what a valid lesson is.
 */
import { ApiError } from "../utils/api-error.js";
import {
  estimateReadingMinutes,
  isYouTubeId,
  kindAllowedIn,
  lessonSlugFor,
  resolveKind,
  uniqueSlug,
  type CourseFormat,
  type LessonKind,
} from "../utils/lesson-content.js";
import { lessonShapeProblems } from "../validators/course.validators.js";

/** What the planners need to know about the other lessons of the course. */
export type Sibling = { id: string; order: number; slug?: string | null; kind?: string | null; youtubeId?: string | null };

export type StoredLesson = Sibling & {
  title: string;
  section?: string | null;
  description?: string | null;
  durationSecs?: number | null;
  notesMarkdown?: string | null;
  readingMinutes?: number | null;
  isPublished?: boolean | null;
};

export type LessonCreateInput = {
  kind?: LessonKind;
  youtubeId?: string | null;
  title: string;
  slug?: string | null;
  section?: string | null;
  description?: string | null;
  order?: number;
  durationSecs?: number | null;
  notesMarkdown?: string | null;
  isPublished?: boolean;
};

export type LessonPatch = Partial<Omit<LessonCreateInput, "title">> & { title?: string };

const KIND_LABEL: Record<LessonKind, string> = { video: "video", article: "written" };

const invalid = (problems: Array<{ path: string; message: string }>) =>
  new ApiError(422, "VALIDATION_ERROR", "The request contains invalid data.", problems);

function assertKindAllowed(format: CourseFormat | null | undefined, kind: LessonKind): void {
  if (kindAllowedIn(format, kind)) return;
  const message =
    format === "written"
      ? "This course is a written tutorial, so every lesson is a written lesson. Change the course type to add videos."
      : "This course is a video course, so every lesson is a video. Change the course type to add written lessons.";
  throw new ApiError(422, "LESSON_KIND_NOT_ALLOWED", message, [{ path: "kind", message }]);
}

function lessonProblems(merged: { kind: LessonKind; youtubeId?: string | null; notesMarkdown?: string | null; isPublished?: boolean | null }) {
  const problems = lessonShapeProblems(merged);
  // A real video id, not the old "written" placeholder or a half-pasted link.
  if (merged.kind === "video" && merged.youtubeId && !isYouTubeId(merged.youtubeId) && !problems.some((p) => p.path === "youtubeId")) {
    problems.push({ path: "youtubeId", message: "That is not a YouTube video link or an 11-character video ID." });
  }
  return problems;
}

const maxOrder = (siblings: Sibling[]) => siblings.reduce((max, s) => Math.max(max, s.order), 0);
const slugsOf = (siblings: Sibling[]) => siblings.map((s) => s.slug).filter((s): s is string => Boolean(s));

/* ------------------------------------------------------------------ */
/* Create                                                              */
/* ------------------------------------------------------------------ */

/** Everything to store for a new lesson, or an ApiError saying what is wrong. `siblings` are the course's other live lessons, drafts included. */
export function planLessonCreate(format: CourseFormat | null | undefined, siblings: Sibling[], input: LessonCreateInput) {
  const kind: LessonKind = input.kind ?? "video";
  assertKindAllowed(format, kind);

  const isPublished = input.isPublished ?? true;
  const problems = lessonProblems({ kind, youtubeId: input.youtubeId, notesMarkdown: input.notesMarkdown, isPublished });
  if (problems.length) throw invalid(problems);

  let order = input.order;
  if (order === undefined) order = maxOrder(siblings) + 1;
  else if (siblings.some((s) => s.order === order)) {
    throw new ApiError(409, "LESSON_ORDER_TAKEN", `Lesson number ${order} is already taken in this course.`, [{ path: "order", message: "Already taken." }]);
  }

  const taken = slugsOf(siblings);
  let slug: string;
  if (input.slug) {
    if (taken.includes(input.slug)) {
      throw new ApiError(409, "LESSON_SLUG_TAKEN", `Another lesson already uses the address "${input.slug}".`, [{ path: "slug", message: "Already used in this course." }]);
    }
    slug = input.slug;
  } else {
    slug = uniqueSlug(lessonSlugFor(input.title, order), taken);
  }

  const notesMarkdown = input.notesMarkdown?.trim() ? input.notesMarkdown : null;
  return {
    kind,
    youtubeId: kind === "video" ? input.youtubeId ?? null : null,
    title: input.title,
    slug,
    section: input.section ?? null,
    description: input.description ?? null,
    order,
    durationSecs: kind === "video" ? input.durationSecs ?? null : null,
    notesMarkdown,
    readingMinutes: estimateReadingMinutes(notesMarkdown),
    isPublished,
  };
}

/* ------------------------------------------------------------------ */
/* Update                                                              */
/* ------------------------------------------------------------------ */

/**
 * The fields to `$set` for an edit. `siblings` are the course's OTHER live lessons (not this one).
 * A lesson keeps its address when its title changes, because a URL that moves breaks every link to it;
 * an address changes only when the editor asks for it (an empty address means "make a new one from the title").
 */
export function planLessonUpdate(format: CourseFormat | null | undefined, lesson: StoredLesson, siblings: Sibling[], patch: LessonPatch): Record<string, unknown> {
  const kind: LessonKind = patch.kind ?? resolveKind(lesson);
  assertKindAllowed(format, kind);

  const pick = <K extends keyof LessonPatch & keyof StoredLesson>(key: K) => (patch[key] !== undefined ? patch[key] : lesson[key]);
  const merged = {
    kind,
    youtubeId: kind === "video" ? (pick("youtubeId") as string | null | undefined) : null,
    notesMarkdown: pick("notesMarkdown") as string | null | undefined,
    isPublished: (patch.isPublished ?? lesson.isPublished ?? true) as boolean,
  };
  const problems = lessonProblems(merged);
  if (problems.length) throw invalid(problems);

  const set: Record<string, unknown> = {};
  const title = patch.title ?? lesson.title;

  if (patch.kind !== undefined || lesson.kind == null) set.kind = kind;
  if (patch.title !== undefined) set.title = patch.title;
  if (patch.section !== undefined) set.section = patch.section;
  if (patch.description !== undefined) set.description = patch.description;
  if (patch.isPublished !== undefined) set.isPublished = patch.isPublished;

  if (kind === "video") {
    if (patch.youtubeId !== undefined) set.youtubeId = patch.youtubeId;
    if (patch.durationSecs !== undefined) set.durationSecs = patch.durationSecs;
  } else {
    // A written lesson has no video. Turning a video lesson into one clears the video.
    if (lesson.youtubeId || patch.kind === "article") set.youtubeId = null;
    if (lesson.durationSecs || patch.kind === "article") set.durationSecs = null;
  }

  const notesChanged = patch.notesMarkdown !== undefined;
  if (notesChanged) set.notesMarkdown = patch.notesMarkdown?.trim() ? patch.notesMarkdown : null;
  if (notesChanged || lesson.readingMinutes == null) set.readingMinutes = estimateReadingMinutes(merged.notesMarkdown);

  let order = lesson.order;
  if (patch.order !== undefined && patch.order !== lesson.order) {
    if (siblings.some((s) => s.order === patch.order)) {
      throw new ApiError(409, "LESSON_ORDER_TAKEN", `Lesson number ${patch.order} is already taken in this course.`, [{ path: "order", message: "Already taken." }]);
    }
    order = patch.order;
    set.order = order;
  }

  const taken = slugsOf(siblings);
  if (patch.slug) {
    if (patch.slug !== lesson.slug) {
      if (taken.includes(patch.slug)) {
        throw new ApiError(409, "LESSON_SLUG_TAKEN", `Another lesson already uses the address "${patch.slug}".`, [{ path: "slug", message: "Already used in this course." }]);
      }
      set.slug = patch.slug;
    }
  } else if (patch.slug === null || !lesson.slug) {
    // Asked for a fresh address, or an older lesson that never had one: make one from the title.
    set.slug = uniqueSlug(lessonSlugFor(title, order), taken);
  }

  return set;
}

/* ------------------------------------------------------------------ */
/* Reorder                                                             */
/* ------------------------------------------------------------------ */

/**
 * `orderedIds` is the whole course in its new order. Returns what changes, and the old-number -> new-number map
 * used to keep syllabus links pointing at the same lessons. The list must match the stored lessons exactly, so a
 * stale screen cannot silently drop or duplicate a lesson.
 */
export function planReorder(lessons: Array<{ id: string; order: number }>, orderedIds: string[]) {
  const stored = new Map(lessons.map((l) => [l.id, l.order]));
  const seen = new Set<string>();
  const stale = () =>
    new ApiError(409, "LESSON_LIST_CHANGED", "The lessons changed since this screen loaded. Reload the page and try again.", [{ path: "lessonIds", message: "Out of date." }]);
  if (orderedIds.length !== stored.size) throw stale();
  for (const id of orderedIds) {
    if (!stored.has(id) || seen.has(id)) throw stale();
    seen.add(id);
  }
  const moves = orderedIds.map((id, index) => ({ id, from: stored.get(id)!, to: index + 1 }));
  return {
    moves: moves.filter((m) => m.from !== m.to),
    renumber: new Map(moves.map((m) => [m.from, m.to] as const)),
    changed: moves.some((m) => m.from !== m.to),
  };
}

/* ------------------------------------------------------------------ */
/* Changing a course's type                                            */
/* ------------------------------------------------------------------ */

/** Throws 409 when the lessons already in the course do not fit the type it is being changed to. */
export function checkFormatChange(newFormat: CourseFormat, lessons: Array<{ kind?: string | null; youtubeId?: string | null }>): void {
  if (newFormat === "both") return;
  const wanted: LessonKind = newFormat === "written" ? "article" : "video";
  const other: LessonKind = wanted === "article" ? "video" : "article";
  const wrong = lessons.filter((l) => resolveKind(l) === other).length;
  if (!wrong) return;
  const noun = `${KIND_LABEL[other]} lesson${wrong === 1 ? "" : "s"}`;
  const target = newFormat === "written" ? "a written tutorial" : "a video course";
  throw new ApiError(
    409,
    "COURSE_FORMAT_CONFLICT",
    `This course has ${wrong} ${noun}, so it cannot become ${target}. Remove them, or choose "Video + written" to keep both.`,
    [{ path: "format", message: `${wrong} ${noun} in the way.` }]
  );
}
