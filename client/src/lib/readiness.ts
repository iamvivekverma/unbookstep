import { parseSyllabus } from "./syllabus";
import { analyzeSyllabus } from "./syllabusTools";

/**
 * "Is this course ready to publish?" in plain terms. The first group must be done;
 * the rest are strongly recommended, because they are what students notice.
 */
export interface ReadinessInput {
  title: string;
  tagline: string;
  description: string;
  lessons: Array<{ order: number; title: string; notesMarkdown?: string | null; isPublished?: boolean }>;
  syllabusMarkdown: string;
}

export interface ReadinessItem {
  id: string;
  label: string;
  ok: boolean;
  required: boolean;
  detail: string;
}

export interface Readiness {
  items: ReadinessItem[];
  done: number;
  total: number;
  /** Every required item is done. */
  ready: boolean;
}

const list = (nums: number[], max = 5) => (nums.length <= max ? nums.join(", ") : `${nums.slice(0, max).join(", ")} and ${nums.length - max} more`);

export function courseReadiness(input: ReadinessInput): Readiness {
  const items: ReadinessItem[] = [];

  const missing = [
    !input.title.trim() && "title",
    !input.tagline.trim() && "tagline",
    !input.description.trim() && "description",
  ].filter(Boolean) as string[];
  items.push({
    id: "basics",
    label: "Title, tagline and description",
    ok: missing.length === 0,
    required: true,
    detail: missing.length ? `Still needs a ${missing.join(" and a ")}.` : "All written.",
  });

  const liveLessons = input.lessons.filter((lesson) => lesson.isPublished !== false);
  const draftOnly = input.lessons.length > 0 && liveLessons.length === 0;
  items.push({
    id: "lessons",
    label: "At least one published lesson",
    ok: liveLessons.length > 0,
    required: true,
    detail: liveLessons.length
      ? `${liveLessons.length} published lesson${liveLessons.length === 1 ? "" : "s"} ready.`
      : draftOnly
        ? "All lessons are still drafts. Publish at least one lesson before publishing the course."
        : "Add the first lesson.",
  });

  // Only judge notes when the data actually says whether each lesson has them.
  if (input.lessons.length && input.lessons.every((l) => l.notesMarkdown !== undefined)) {
    const bare = input.lessons.filter((l) => !(l.notesMarkdown ?? "").trim()).map((l) => l.order);
    items.push({
      id: "notes",
      label: "Notes for every lesson",
      ok: bare.length === 0,
      required: false,
      detail: bare.length ? `${bare.length} lesson${bare.length === 1 ? " has" : "s have"} no notes yet: ${list(bare)}.` : "Every lesson has notes.",
    });
  }

  const syllabus = parseSyllabus(input.syllabusMarkdown);
  const written = syllabus.modules.length > 0 && syllabus.topicCount > 0;
  items.push({
    id: "syllabus",
    label: "A syllabus",
    ok: written,
    required: false,
    detail: written ? `${syllabus.modules.length} modules, ${syllabus.topicCount} topics.` : "Not written yet. It gives students a map of the course.",
  });

  if (written && input.lessons.length) {
    const a = analyzeSyllabus(syllabus, input.lessons);
    const broken = a.issues.filter((i) => i.level === "error").length;
    const ok = a.unplaced.length === 0 && broken === 0;
    items.push({
      id: "syllabus-lessons",
      label: "Every lesson is in the syllabus",
      ok,
      required: false,
      detail: ok
        ? `All ${a.total} lessons are placed.`
        : [a.unplaced.length && `${a.unplaced.length} not placed yet (${list(a.unplaced.map((l) => l.order))})`, broken && `${broken} broken link${broken === 1 ? "" : "s"}`].filter(Boolean).join(", ") + ". Use Assign lessons below.",
    });
  }

  const done = items.filter((i) => i.ok).length;
  return { items, done, total: items.length, ready: items.filter((i) => i.required).every((i) => i.ok) };
}
