/**
 * Small pure helpers for lessons. Nothing here touches the database, so all of it is unit-tested
 * (tests/lesson-content.test.ts) and shared by the admin studio routes, the mentor routes and the seed.
 *
 * A lesson is one of two kinds:
 *   - "video":   a YouTube video, with optional written notes underneath.
 *   - "article": a written lesson. There is no video, and the text is the lesson.
 * The written text of BOTH kinds lives in `notesMarkdown`. (The name is older than written lessons;
 * keeping it means student notes search, the study assistant and the quiz keep working unchanged.)
 */

export const LESSON_KINDS = ["video", "article"] as const;
export type LessonKind = (typeof LESSON_KINDS)[number];

export const COURSE_FORMATS = ["video", "written", "both"] as const;
export type CourseFormat = (typeof COURSE_FORMATS)[number];

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

export const isYouTubeId = (value: unknown): value is string => typeof value === "string" && YOUTUBE_ID.test(value);

/**
 * Accepts a bare 11-character id or any usual YouTube link (watch, youtu.be, embed, shorts, live, mobile)
 * and returns the id, or null when it is neither. Never throws.
 */
export function extractYouTubeId(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const raw = input.trim();
  if (!raw) return null;
  if (YOUTUBE_ID.test(raw)) return raw;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  let candidate: string | null = null;
  if (host === "youtu.be") {
    candidate = url.pathname.split("/")[1] ?? null;
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    candidate = url.searchParams.get("v") ?? /^\/(?:embed|shorts|live|v)\/([^/?#]+)/.exec(url.pathname)?.[1] ?? null;
  }
  return candidate && YOUTUBE_ID.test(candidate) ? candidate : null;
}

/**
 * Lessons written before `kind` existed. Written lessons were stored with the placeholder id "written"
 * (or nothing), so: a real YouTube id means video, anything else means article.
 */
export function resolveKind(lesson: { kind?: string | null; youtubeId?: string | null }): LessonKind {
  if (lesson.kind === "video" || lesson.kind === "article") return lesson.kind;
  return isYouTubeId(lesson.youtubeId ?? "") ? "video" : "article";
}

/** What a course of this type may contain. "both" is a mix, so anything goes. */
export function kindAllowedIn(format: CourseFormat | null | undefined, kind: LessonKind): boolean {
  if (format === "written") return kind === "article";
  if (format === "video") return kind === "video";
  return true;
}

/* ------------------------------------------------------------------ */
/* Slugs                                                               */
/* ------------------------------------------------------------------ */

const MAX_SLUG = 80;

/** "Multi-stage Docker builds!" -> "multi-stage-docker-builds". Returns "" when nothing usable is left (for example a Hindi title). */
export function slugifyTitle(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG)
    .replace(/-+$/g, "");
}

/** A slug for a new lesson. Falls back to `lesson-<order>`; never purely numeric, because a number in a URL means "the Nth lesson". */
export function lessonSlugFor(title: string, order: number): string {
  const base = slugifyTitle(title);
  if (!base) return `lesson-${order}`;
  return /^\d+$/.test(base) ? `lesson-${base}` : base;
}

/** `base`, or `base-2`, `base-3`... whichever is free. */
export function uniqueSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; n < 10_000; n += 1) {
    const candidate = `${base.slice(0, MAX_SLUG - String(n).length - 1)}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/**
 * Finds the lesson a URL means. A lesson can be addressed by its slug (/courses/docker/multi-stage-builds),
 * its id, or its number in the course (/courses/docker/3). Lessons saved before slugs existed are shown as
 * `lesson-<number>`, so that form works too.
 */
export function resolveLessonRef<T extends { id: string; slug?: string | null; order: number }>(lessons: readonly T[], ref: string): T | null {
  const wanted = ref.trim().toLowerCase();
  if (!wanted) return null;
  const bySlug = lessons.find((lesson) => lesson.slug === wanted);
  if (bySlug) return bySlug;
  if (/^[0-9a-f]{24}$/.test(wanted)) {
    const byId = lessons.find((lesson) => lesson.id.toLowerCase() === wanted);
    if (byId) return byId;
  }
  const digits = /^(\d{1,6})$/.exec(wanted) ?? /^lesson-(\d{1,6})$/.exec(wanted);
  if (digits) return lessons.find((lesson) => lesson.order === Number(digits[1])) ?? null;
  return null;
}

/**
 * Where a student goes to open a lesson. Written tutorials have an address per lesson; video courses show
 * every lesson on the one course page and pick it with ?lesson=<number>.
 */
export function lessonHref(course: { slug: string; format?: string | null }, lesson: { slug?: string | null; order: number }): string {
  return course.format === "written"
    ? `/courses/${course.slug}/${lesson.slug ?? `lesson-${lesson.order}`}`
    : `/courses/${course.slug}?lesson=${lesson.order}`;
}

/* ------------------------------------------------------------------ */
/* Reading time                                                        */
/* ------------------------------------------------------------------ */

const WORDS_PER_MINUTE = 200;
const CODE_LINES_PER_MINUTE = 40;

/**
 * Minutes to read a Markdown lesson: prose at 200 words a minute, code at 40 lines a minute, and a
 * few seconds per image. null for an empty lesson, otherwise at least 1. (The browser has an identical copy,
 * client/src/lib/reader/reading-time.ts, so the editor shows the same number the student will see.)
 */
export function estimateReadingMinutes(markdown: string | null | undefined): number | null {
  const text = (markdown ?? "").replace(/\r/g, "");
  if (!text.trim()) return null;
  let codeLines = 0;
  let inFence = false;
  const prose: string[] = [];
  for (const line of text.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      if (line.trim()) codeLines += 1;
      continue;
    }
    prose.push(line);
  }
  const body = prose.join(" ");
  const images = (body.match(/!\[[^\]]*\]\([^)]*\)/g) ?? []).length;
  const words = body
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~|\-]+/g, " ")
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
  const minutes = words / WORDS_PER_MINUTE + codeLines / CODE_LINES_PER_MINUTE + images * 0.1;
  return Math.min(600, Math.max(1, Math.ceil(minutes)));
}

/* ------------------------------------------------------------------ */
/* Syllabus lesson links                                               */
/* ------------------------------------------------------------------ */

const LESSON_TAG = /\[v(\d{1,3})(?:\s*-\s*v?(\d{1,3}))?\]/g;
const MAX_RANGE = 30;

/**
 * A syllabus topic links to lessons by number: "Closures [v3]", "Scope [v4-6]". When lessons are
 * reordered those numbers would silently point at the wrong lessons, so this rewrites every tag
 * through `renumber` (old number -> new number). Runs of consecutive numbers are written as a range again.
 * Lesson numbers that are not in the map are left alone.
 */
export function remapSyllabusLessonTags(markdown: string, renumber: ReadonlyMap<number, number>): string {
  return markdown.replace(/((?:\s*\[v\d{1,3}(?:\s*-\s*v?\d{1,3})?\])+)/g, (group) => {
    const numbers = new Set<number>();
    const addMapped = (n: number) => {
      const mapped = renumber.get(n);
      const next = mapped === undefined ? n : mapped;
      if (next > 0) numbers.add(next);
    };
    for (const m of group.matchAll(LESSON_TAG)) {
      const a = Number(m[1]);
      const b = m[2] ? Number(m[2]) : a;
      if (b < a || b - a > MAX_RANGE) addMapped(a);
      else for (let n = a; n <= b; n += 1) addMapped(n);
    }
    if (numbers.size === 0) return "";
    const sorted = [...numbers].sort((x, y) => x - y);
    const tags: string[] = [];
    for (let i = 0; i < sorted.length; ) {
      let j = i;
      while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
      tags.push(j > i ? `[v${sorted[i]}-${sorted[j]}]` : `[v${sorted[i]}]`);
      i = j + 1;
    }
    return ` ${tags.join(" ")}`;
  });
}
