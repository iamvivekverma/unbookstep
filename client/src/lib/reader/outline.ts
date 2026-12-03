/**
 * The shape of a written course: its lessons in order, grouped into sections (chapters), with the maths a
 * reader screen needs (what is next, how far along am I, which section am I in).
 */

export type LessonKind = "video" | "article";

export type OutlineLesson = {
  id: string;
  slug: string;
  order: number;
  title: string;
  description: string | null;
  kind: LessonKind;
  section: string | null;
  durationSecs: number | null;
  readingMinutes: number | null;
};

export type OutlineSection = {
  id: string;
  /** null for lessons that sit outside any named section (shown without a heading). */
  title: string | null;
  lessons: OutlineLesson[];
};

/**
 * Groups lessons into sections. Lessons keep the course order; a new group starts whenever the section name changes,
 * so the sidebar always matches the order students read in. A course with no section names at all is one untitled group.
 */
export function groupSections(lessons: OutlineLesson[]): OutlineSection[] {
  const groups: OutlineSection[] = [];
  for (const lesson of lessons) {
    const title = lesson.section?.trim() || null;
    const last = groups[groups.length - 1];
    if (last && last.title === title) last.lessons.push(lesson);
    else groups.push({ id: `section-${groups.length + 1}`, title, lessons: [lesson] });
  }
  return groups;
}

export function hasSections(sections: OutlineSection[]): boolean {
  return sections.some((section) => section.title !== null);
}

export function neighbours(lessons: OutlineLesson[], lessonId: string) {
  const index = lessons.findIndex((lesson) => lesson.id === lessonId);
  return {
    index,
    previous: index > 0 ? lessons[index - 1] : null,
    next: index >= 0 && index < lessons.length - 1 ? lessons[index + 1] : null,
  };
}

export type Completed = Record<string, boolean>;

export function progressOf(lessons: OutlineLesson[], completed: Completed) {
  const done = lessons.filter((lesson) => completed[lesson.id]).length;
  const total = lessons.length;
  return {
    done,
    total,
    percent: total ? Math.round((done / total) * 100) : 0,
    /** The first lesson not yet completed: where "Continue" should go. null once everything is done. */
    nextUp: lessons.find((lesson) => !completed[lesson.id]) ?? null,
    finished: total > 0 && done === total,
  };
}

export function sectionProgress(section: OutlineSection, completed: Completed) {
  const done = section.lessons.filter((lesson) => completed[lesson.id]).length;
  return { done, total: section.lessons.length, complete: done === section.lessons.length && done > 0 };
}

export function totalReadingMinutes(lessons: OutlineLesson[]): number {
  return lessons.reduce((sum, lesson) => sum + (lesson.readingMinutes ?? 0), 0);
}

/** Lessons whose title (or summary) contains every word typed. Used by the sidebar's filter box. */
export function filterLessons(lessons: OutlineLesson[], query: string): OutlineLesson[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return lessons;
  return lessons.filter((lesson) => {
    const haystack = `${lesson.title} ${lesson.description ?? ""} ${lesson.section ?? ""}`.toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

/** "Chapter 3 of 12": the position shown above a lesson's title. */
export function positionLabel(index: number, total: number): string {
  return index >= 0 && total > 0 ? `Lesson ${index + 1} of ${total}` : "";
}

/**
 * Finds the lesson a URL means: its address (/courses/docker/multi-stage-builds), its number (/courses/docker/3),
 * or its id. A lesson that has no address of its own answers to `lesson-<number>`. The server uses the same rules.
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
