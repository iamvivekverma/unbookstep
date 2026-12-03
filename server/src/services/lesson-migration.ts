/**
 * Brings lessons saved before written tutorials existed up to date. Pure, so it is unit-tested
 * (tests/lesson-migration.test.ts); scripts/migrate-lessons.ts loads the lessons and writes what this decides.
 *
 * What it fills in, and only where a value is missing:
 *   - kind          a real YouTube id means "video", anything else (including the old "written" placeholder) "article"
 *   - youtubeId     the "written" placeholder is cleared
 *   - slug          a unique address made from the title
 *   - readingMinutes  worked out from the text
 *   - section       taken from the course syllabus: a lesson linked as [v3] under "## Basics" goes in "Basics"
 *   - isPublished   true (lessons that existed were visible)
 */
import { estimateReadingMinutes, isYouTubeId, lessonSlugFor, resolveKind, uniqueSlug } from "../utils/lesson-content.js";

export type MigratableLesson = {
  id: string;
  order: number;
  title: string;
  kind?: string | null;
  youtubeId?: string | null;
  slug?: string | null;
  section?: string | null;
  notesMarkdown?: string | null;
  readingMinutes?: number | null;
  isPublished?: boolean | null;
};

const TAG = /\[v(\d{1,3})(?:\s*-\s*v?(\d{1,3}))?\]/g;

/** "## Basics" then "- Closures [v3]" gives { 3 => "Basics" }. The first module that mentions a lesson wins. */
export function syllabusSectionsByLesson(syllabusMarkdown: string | null | undefined): Map<number, string> {
  const sections = new Map<number, string>();
  let current: string | null = null;
  for (const line of (syllabusMarkdown ?? "").replace(/\r/g, "").split("\n")) {
    const heading = /^##\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      current = heading[1].trim();
      continue;
    }
    if (!current || !/^\s*(?:[-*+]|\d+[.)])\s+/.test(line)) continue;
    for (const match of line.matchAll(TAG)) {
      const from = Number(match[1]);
      const to = match[2] ? Number(match[2]) : from;
      if (to < from || to - from > 30) continue;
      for (let n = from; n <= to; n += 1) if (!sections.has(n)) sections.set(n, current.slice(0, 120));
    }
  }
  return sections;
}

export function planLessonMigration(syllabusMarkdown: string | null | undefined, lessons: MigratableLesson[]) {
  const sections = syllabusSectionsByLesson(syllabusMarkdown);
  const taken = lessons.map((l) => l.slug).filter((s): s is string => Boolean(s));
  const changes: Array<{ id: string; set: Record<string, unknown> }> = [];

  for (const lesson of [...lessons].sort((a, b) => a.order - b.order)) {
    const set: Record<string, unknown> = {};
    const kind = resolveKind(lesson);
    if (lesson.kind !== "video" && lesson.kind !== "article") set.kind = kind;
    if (kind === "article" && lesson.youtubeId) set.youtubeId = null;
    if (kind === "video" && lesson.youtubeId && !isYouTubeId(lesson.youtubeId)) set.kind = "article";
    if (!lesson.slug) {
      const slug = uniqueSlug(lessonSlugFor(lesson.title, lesson.order), taken);
      taken.push(slug);
      set.slug = slug;
    }
    if (lesson.readingMinutes == null) {
      const minutes = estimateReadingMinutes(lesson.notesMarkdown);
      if (minutes != null) set.readingMinutes = minutes;
    }
    if (!lesson.section && sections.has(lesson.order)) set.section = sections.get(lesson.order);
    if (lesson.isPublished == null) set.isPublished = true;
    if (Object.keys(set).length) changes.push({ id: lesson.id, set });
  }
  return changes;
}
