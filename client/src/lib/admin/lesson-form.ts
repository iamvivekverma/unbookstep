/**
 * The lesson editor's data: what is in the form, what is sent to the server, what is wrong with it, and what
 * changed. Plain functions with no React in them, so every rule is tested (tests/studio-lesson-form.test.ts).
 */
import { parseDuration, formatDuration, parseYouTubeId } from "@/lib/youtube";
import { SLUG_PATTERN } from "./slug";

export type LessonKind = "video" | "article";

/** A lesson as the studio API returns it. The dashboard list leaves out the text and the summary. */
export type StudioLesson = {
  id: string;
  courseId: string;
  kind: LessonKind;
  youtubeId: string | null;
  slug: string | null;
  section: string | null;
  title: string;
  description: string | null;
  order: number;
  durationSecs: number | null;
  notesMarkdown: string | null;
  readingMinutes: number | null;
  isPublished: boolean;
  hasNotes?: boolean;
  updatedAt?: string | null;
};

export type LessonForm = {
  kind: LessonKind;
  title: string;
  /** The address. Empty means "make one from the title". */
  slug: string;
  /** Once the author has typed in the address box, the title no longer rewrites it. */
  slugTouched: boolean;
  section: string;
  description: string;
  youtubeId: string;
  /** "12:30", "90" or empty. */
  duration: string;
  notesMarkdown: string;
  isPublished: boolean;
};

export function emptyLessonForm(kind: LessonKind, section = ""): LessonForm {
  // A new written lesson starts as a draft: it cannot be published until it has text.
  return { kind, title: "", slug: "", slugTouched: false, section, description: "", youtubeId: "", duration: "", notesMarkdown: "", isPublished: kind === "video" };
}

export function formFromLesson(lesson: StudioLesson): LessonForm {
  return {
    kind: lesson.kind,
    title: lesson.title,
    slug: lesson.slug ?? "",
    slugTouched: false,
    section: lesson.section ?? "",
    description: lesson.description ?? "",
    youtubeId: lesson.youtubeId ?? "",
    duration: formatDuration(lesson.durationSecs),
    notesMarkdown: lesson.notesMarkdown ?? "",
    isPublished: lesson.isPublished,
  };
}

/**
 * The body of the create or update request.
 * Creating: an empty address is left out, so the server makes one. Updating: the address is sent only if the author
 * touched it (an emptied box means "make a new one from the title"), so renaming a lesson never moves its URL by accident.
 */
export function lessonPayload(form: LessonForm, mode: "create" | "update"): Record<string, unknown> {
  const body: Record<string, unknown> = {
    kind: form.kind,
    title: form.title.trim(),
    section: form.section.trim() || null,
    description: form.description.trim() || null,
    notesMarkdown: form.notesMarkdown.trim() ? form.notesMarkdown : null,
    isPublished: form.isPublished,
  };
  if (form.kind === "video") {
    body.youtubeId = form.youtubeId.trim() || null;
    body.durationSecs = parseDuration(form.duration) ?? null;
  } else {
    body.youtubeId = null;
    body.durationSecs = null;
  }
  if (mode === "create") {
    if (form.slug.trim()) body.slug = form.slug.trim();
  } else if (form.slugTouched) {
    body.slug = form.slug.trim() || null;
  }
  return body;
}

export type FormProblems = Partial<Record<"title" | "slug" | "youtubeId" | "duration" | "notesMarkdown" | "section", string>>;

/** What can be said before asking the server. The server checks everything again. */
export function validateLessonForm(form: LessonForm): FormProblems {
  const problems: FormProblems = {};
  if (!form.title.trim()) problems.title = "Give the lesson a title.";
  const slug = form.slug.trim();
  if (slug) {
    if (!SLUG_PATTERN.test(slug)) problems.slug = "Use lowercase words separated by hyphens, for example multi-stage-builds.";
    else if (/^\d+$/.test(slug)) problems.slug = "An address cannot be only digits: a number means the Nth lesson.";
    else if (slug.length > 100) problems.slug = "Keep the address under 100 characters.";
  }
  if (form.section.trim().length > 120) problems.section = "Keep the section name under 120 characters.";
  if (form.kind === "video") {
    if (form.youtubeId.trim()) {
      if (!parseYouTubeId(form.youtubeId)) problems.youtubeId = "That is not a YouTube link or an 11-character video ID.";
    } else if (form.isPublished) {
      problems.youtubeId = "Add the YouTube link or video ID (or save it as a draft until the video is ready).";
    }
    if (parseDuration(form.duration) === undefined) problems.duration = "Use minutes and seconds, like 12:30, or a number of seconds.";
  } else if (form.isPublished && !form.notesMarkdown.trim()) {
    problems.notesMarkdown = "A published written lesson needs some text. Save it as a draft until it is ready.";
  }
  if (form.notesMarkdown.length > 100_000) {
    problems.notesMarkdown = "Keep lesson text under 100,000 characters.";
  }
  return problems;
}

/** Has the form changed since `base`? Compares what is saved, so typing and undoing is not a change. */
export function formsDiffer(a: LessonForm, b: LessonForm): boolean {
  return (
    a.kind !== b.kind ||
    a.title.trim() !== b.title.trim() ||
    a.slug.trim() !== b.slug.trim() ||
    a.section.trim() !== b.section.trim() ||
    a.description.trim() !== b.description.trim() ||
    a.youtubeId.trim() !== b.youtubeId.trim() ||
    a.duration.trim() !== b.duration.trim() ||
    a.notesMarkdown.trim() !== b.notesMarkdown.trim() ||
    a.isPublished !== b.isPublished
  );
}

/** Moves the item at `index` up (-1) or down (+1). Returns the same array contents unchanged when it cannot move. */
export function moveItem<T>(list: readonly T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return [...list];
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** The sections already used in a course, in order of first appearance: suggestions for the Section box. */
export function sectionNames(lessons: ReadonlyArray<{ section: string | null }>): string[] {
  const seen: string[] = [];
  for (const lesson of lessons) {
    const name = lesson.section?.trim();
    if (name && !seen.includes(name)) seen.push(name);
  }
  return seen;
}

/** Consecutive lessons with the same section, so the list reads like the sidebar students see. */
export function groupBySection<T extends { section: string | null }>(lessons: readonly T[]): Array<{ title: string | null; items: T[] }> {
  const groups: Array<{ title: string | null; items: T[] }> = [];
  for (const lesson of lessons) {
    const title = lesson.section?.trim() || null;
    const last = groups[groups.length - 1];
    if (last && last.title === title) last.items.push(lesson);
    else groups.push({ title, items: [lesson] });
  }
  return groups;
}

/* ------------------------------------------------------------------ */
/* Unsaved work                                                        */
/* ------------------------------------------------------------------ */

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type SavedDraft = { form: LessonForm; savedAt: number };

export const draftKey = (courseId: string, lessonId: string | "new", kind: LessonKind = "article") => `unbookstep:studio:draft:${courseId}:${lessonId}:${kind}`;

/** The browser keeps what is being typed, so a closed tab or a crash does not lose a long lesson. Nothing is sent anywhere. */
export function writeDraft(storage: StorageLike | null, key: string, form: LessonForm, now = Date.now()): void {
  try {
    storage?.setItem(key, JSON.stringify({ form, savedAt: now } satisfies SavedDraft));
  } catch {
    /* storage full or blocked: the editor still works */
  }
}

export function readDraft(storage: StorageLike | null, key: string): SavedDraft | null {
  try {
    const parsed = JSON.parse(storage?.getItem(key) ?? "null") as SavedDraft | null;
    if (!parsed || typeof parsed.savedAt !== "number" || !parsed.form || typeof parsed.form.title !== "string" || typeof parsed.form.notesMarkdown !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearDraft(storage: StorageLike | null, key: string): void {
  try {
    storage?.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** "just now", "5 min ago", "2 h ago", "3 days ago" */
export function ago(timestamp: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000));
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

export const courseDraftKey = (courseIdOrNew: string) => `unbookstep:studio:course-draft:${courseIdOrNew}`;

export function writeCourseDraft<T>(storage: StorageLike | null, key: string, form: T, now = Date.now()): void {
  try {
    storage?.setItem(key, JSON.stringify({ form, savedAt: now }));
  } catch {
    /* ignore quota/private mode */
  }
}

export function readCourseDraft<T>(storage: StorageLike | null, key: string): { form: T; savedAt: number } | null {
  try {
    const parsed = JSON.parse(storage?.getItem(key) ?? "null") as { form?: T; savedAt?: number } | null;
    if (!parsed || typeof parsed.savedAt !== "number" || !parsed.form || typeof parsed.form !== "object") return null;
    return { form: parsed.form, savedAt: parsed.savedAt };
  } catch {
    return null;
  }
}

export function clearCourseDraft(storage: StorageLike | null, key: string): void {
  try {
    storage?.removeItem(key);
  } catch {
    /* ignore */
  }
}
