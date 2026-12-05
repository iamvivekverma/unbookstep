import { LESSON_TAG_STRIP, parseSyllabus, type Syllabus } from "./syllabus";
import { tokenize } from "./tokenize";

/**
 * Helpers for connecting a course's lessons (videos) to its syllabus topics.
 *
 * Everything here is pure: text in, text or a report out. The editor uses it to show
 * what is wrong and to rewrite exactly one line when you pick a lesson from a list,
 * so nobody has to type [v3] by hand and mistakes cannot go unnoticed.
 */

export interface LessonRef {
  order: number;
  title: string;
  hasNotes?: boolean;
  isPublished?: boolean;
}

export type IssueLevel = "error" | "warning" | "info";

export interface Issue {
  id: string;
  level: IssueLevel;
  message: string;
  /** For a link to a lesson that does not exist: the line and the number to take out. */
  fix?: { label: string; line: number; remove: number };
}

export interface Placement {
  topic: string;
  module: string;
  line: number;
}

export interface Analysis {
  total: number;
  placed: number;
  unplaced: LessonRef[];
  /** For each lesson that exists: the topics it appears in. */
  usage: Map<number, Placement[]>;
  issues: Issue[];
  /** True when nothing needs attention (information notes do not count). */
  ok: boolean;
}

const quote = (s: string) => `“${s.length > 48 ? s.slice(0, 45) + "…" : s}”`;
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const list = (items: string[], max = 3) => (items.length <= max ? items.join(", ") : `${items.slice(0, max).join(", ")} and ${items.length - max} more`);

/** Read the syllabus against the lessons and say, plainly, what lines up and what does not. */
export function analyzeSyllabus(syllabus: Syllabus, lessons: LessonRef[]): Analysis {
  const known = new Map(lessons.map((l) => [l.order, l]));
  const usage = new Map<number, Placement[]>();
  const issues: Issue[] = [];
  const topics = syllabus.modules.flatMap((m) => m.topics.map((t) => ({ t, m })));

  for (const { t, m } of topics) {
    for (const n of t.lessons) {
      if (!known.has(n)) {
        issues.push({
          id: `missing-${t.line}-${n}`,
          level: "error",
          message: `${quote(t.text)} points to lesson ${n}, but this course has ${lessons.length ? `lessons 1 to ${Math.max(...lessons.map((l) => l.order))}` : "no lessons yet"}. Students will see no link for it.`,
          fix: { label: "Remove this link", line: t.line, remove: n },
        });
        continue;
      }
      const target = known.get(n);
      if (target?.isPublished === false) {
        issues.push({
          id: `draft-${t.line}-${n}`,
          level: "warning",
          message: `${quote(t.text)} links to lesson ${n}, which is still a draft and hidden from students until published.`,
        });
      }
      const at = usage.get(n) ?? [];
      at.push({ topic: t.text, module: m.title, line: t.line });
      usage.set(n, at);
    }
  }

  const unplaced = lessons.filter((l) => !usage.has(l.order)).sort((a, b) => a.order - b.order);
  if (unplaced.length) {
    issues.push({
      id: "unplaced",
      level: "warning",
      message: `${plural(unplaced.length, "lesson is", "lessons are")} not in the syllabus yet: ${list(unplaced.map((l) => `${l.order}`))}. Students can watch ${unplaced.length === 1 ? "it" : "them"}, but no topic leads there.`,
    });
  }

  for (const [n, at] of [...usage.entries()].sort((a, b) => a[0] - b[0])) {
    if (at.length > 1) {
      issues.push({
        id: `shared-${n}`,
        level: "warning",
        message: `Lesson ${n} is used by ${at.length} topics (${list(at.map((a) => quote(a.topic)), 2)}). That is fine if it truly covers both; otherwise one of them is probably a mix-up.`,
      });
    }
  }

  // Lessons should run forwards through the syllabus.
  let highest = 0;
  let highestTopic = "";
  const backwards: string[] = [];
  for (const { t } of topics) {
    const mine = t.lessons.filter((n) => known.has(n));
    if (!mine.length) continue;
    const first = Math.min(...mine);
    if (highest && first < highest) backwards.push(`${quote(t.text)} (lesson ${first}) comes after ${quote(highestTopic)} (lesson ${highest})`);
    const top = Math.max(...mine);
    if (top > highest) {
      highest = top;
      highestTopic = t.text;
    }
  }
  if (backwards.length) {
    issues.push({
      id: "order",
      level: "warning",
      message: `Lessons go backwards here: ${list(backwards, 2)}. Students following the syllabus top to bottom would watch them out of order.`,
    });
  }

  for (const m of syllabus.modules) {
    if (!m.topics.length) issues.push({ id: `empty-${m.key}`, level: "warning", message: `${quote(m.title)} has no topics yet.` });
  }

  const bare = topics.filter(({ t }) => !t.isProject && t.lessons.length === 0).length;
  if (bare) {
    issues.push({
      id: "no-lesson",
      level: "info",
      message: `${plural(bare, "topic has", "topics have")} no lesson. That is fine for reading or practice topics, where students just will not see a Watch button.`,
    });
  }

  const placed = lessons.length - unplaced.length;
  return { total: lessons.length, placed, unplaced, usage, issues, ok: !issues.some((i) => i.level !== "info") };
}

/* ------------------------------------------------------------------ */
/* Editing one line at a time                                          */
/* ------------------------------------------------------------------ */

/** [v3] [v4] [v5] reads better as [v3-5]; two or fewer stay separate. */
export function formatLessonTags(orders: number[]): string {
  const sorted = [...new Set(orders)].filter((n) => Number.isInteger(n) && n > 0).sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++;
    if (j - i >= 2) parts.push(`[v${sorted[i]}-${sorted[j]}]`);
    else for (let k = i; k <= j; k++) parts.push(`[v${sorted[k]}]`);
    i = j + 1;
  }
  return parts.join(" ");
}

const TOPIC_LINE = /^(\s*[-*]\s+(?:\[[ xX]\]\s+)?)(.*)$/;

/** Replace the lessons on one topic line. Only that line changes; the topic's words (and so its saved progress) are untouched. */
export function setTopicLessons(md: string, line: number, orders: number[]): string {
  const rows = md.replace(/\r/g, "").split("\n");
  const m = rows[line]?.match(TOPIC_LINE);
  if (!m) return md;
  const words = m[2].replace(LESSON_TAG_STRIP, "").trimEnd();
  const tags = formatLessonTags(orders);
  rows[line] = m[1] + words + (tags ? ` ${tags}` : "");
  return rows.join("\n");
}

const cleanTitle = (s: string) => s.replace(/\[v\d[^\]]*\]/gi, " ").replace(/\s+/g, " ").trim();

/** Add a topic at the end of a module (or start a module if there are none). */
export function addTopic(md: string, moduleIndex: number, text: string, orders: number[] = []): string {
  const title = cleanTitle(text);
  if (!title) return md;
  const tags = formatLessonTags(orders);
  const entry = `- ${title}${tags ? ` ${tags}` : ""}`;
  const syllabus = parseSyllabus(md);
  const rows = md.replace(/\r/g, "").split("\n");
  if (!syllabus.modules.length) return `${md.trimEnd()}${md.trim() ? "\n\n" : ""}## Lessons\n${entry}\n`;
  const mod = syllabus.modules[Math.min(Math.max(moduleIndex, 0), syllabus.modules.length - 1)];
  rows.splice(mod.endLine + 1, 0, entry);
  return rows.join("\n");
}

/* ------------------------------------------------------------------ */
/* Helpers that do the tedious part                                    */
/* ------------------------------------------------------------------ */

function placedOrders(syllabus: Syllabus, lessons: LessonRef[]): Set<number> {
  const known = new Set(lessons.map((l) => l.order));
  return new Set(syllabus.modules.flatMap((m) => m.topics.flatMap((t) => t.lessons)).filter((n) => known.has(n)));
}

/**
 * Give each topic that has no lesson the next lesson that is not used yet, in order.
 * Projects are skipped, because they are usually hands-on work rather than a video.
 */
export function fillInOrder(md: string, lessons: LessonRef[]): { md: string; assigned: number; lessonsLeft: number; topicsLeft: number } {
  const syllabus = parseSyllabus(md);
  const used = placedOrders(syllabus, lessons);
  const free = lessons.filter((l) => !used.has(l.order)).sort((a, b) => a.order - b.order);
  const targets = syllabus.modules.flatMap((m) => m.topics).filter((t) => !t.isProject && t.lessons.length === 0);
  const n = Math.min(free.length, targets.length);
  let out = md;
  for (let i = 0; i < n; i++) out = setTopicLessons(out, targets[i].line, [free[i].order]);
  return { md: out, assigned: n, lessonsLeft: free.length - n, topicsLeft: targets.length - n };
}

export interface Suggestion {
  line: number;
  topic: string;
  order: number;
  lessonTitle: string;
  score: number;
}

/** Propose lessons for topics that have none, by how much their words overlap. The caller decides what to accept. */
export function suggestByTitle(syllabus: Syllabus, lessons: LessonRef[]): Suggestion[] {
  const used = placedOrders(syllabus, lessons);
  const free = lessons.filter((l) => !used.has(l.order));
  const topics = syllabus.modules.flatMap((m) => m.topics).filter((t) => !t.isProject && t.lessons.length === 0);

  const pairs: Suggestion[] = [];
  for (const t of topics) {
    const a = new Set(tokenize(t.text));
    if (!a.size) continue;
    for (const l of free) {
      const b = new Set(tokenize(l.title));
      if (!b.size) continue;
      const shared = [...a].filter((x) => b.has(x)).length;
      if (!shared) continue;
      const score = (2 * shared) / (a.size + b.size); // Dice coefficient: 1 = same words
      if (score >= 0.4) pairs.push({ line: t.line, topic: t.text, order: l.order, lessonTitle: l.title, score });
    }
  }
  // Best matches first; each topic and each lesson used at most once.
  pairs.sort((x, y) => y.score - x.score || x.order - y.order);
  const takenTopic = new Set<number>();
  const takenLesson = new Set<number>();
  const chosen: Suggestion[] = [];
  for (const p of pairs) {
    if (takenTopic.has(p.line) || takenLesson.has(p.order)) continue;
    takenTopic.add(p.line);
    takenLesson.add(p.order);
    chosen.push(p);
  }
  return chosen.sort((x, y) => x.line - y.line);
}

/** A starting syllabus built from the real lessons, already linked correctly. */
export function buildFromLessons(lessons: LessonRef[], opts: { title?: string; perModule?: number } = {}): string {
  const sorted = [...lessons].sort((a, b) => a.order - b.order);
  const size = Math.max(1, opts.perModule ?? 5);
  const blocks: string[] = [`# ${cleanTitle(opts.title || "Course title") || "Course title"}`, "One or two sentences on who this course is for and what they will be able to do by the end.", ""];
  const modules = Math.max(1, Math.ceil(sorted.length / size));
  const each = Math.ceil(sorted.length / modules) || 1; // spread evenly instead of leaving a tiny last module
  for (let i = 0; i < modules; i++) {
    const slice = sorted.slice(i * each, (i + 1) * each);
    blocks.push(`## Module ${i + 1}`, "> Rename this module and add how long it takes", "A short summary of what this module covers.");
    for (const l of slice) blocks.push(`- ${cleanTitle(l.title) || `Lesson ${l.order}`} [v${l.order}]`);
    blocks.push("");
  }
  return blocks.join("\n").trimEnd() + "\n";
}
