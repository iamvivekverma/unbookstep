// Syllabus Markdown parser — pure TypeScript (no database, no React), so the
// exact same code validates progress on the server and renders on the client.
//
// Format (all optional except "## " modules and "- " topics):
//   # Course title            (ignored)
//   Intro paragraph           (course overview, before the first module)
//   ## Module title           starts a module
//   > 3 weeks · Beginner      module meta line (several > lines are joined)
//   Plain text line           module summary
//   ### Group name            groups the topics that follow
//   - Topic text              a checkable topic ("- [ ]" / "* " also work)
//   - Project: Build a thing  a topic flagged as a project
//   - Topic [v2]              links the topic to lesson (session) number 2
//   - Topic [v2] [v3]         a topic can cover several lessons
//   - Topic [v2-4]            or a run of them: lessons 2, 3 and 4
//
// "Lesson number" is the order of the video in the course. The editor lets you pick lessons from a list,
// so nobody has to type these by hand.

export type SyllabusTopic = {
  key: string;
  text: string;
  isProject: boolean;
  /** The first linked lesson, or null. Kept so older code keeps working. */
  lesson: number | null;
  /** Every linked lesson, ascending. */
  lessons: number[];
  group: string | null;
  /** Which line of the source text this topic is on (0-based), so tools can edit exactly that line. */
  line: number;
};
export type SyllabusModule = {
  key: string;
  index: number;
  title: string;
  meta: string;
  summary: string;
  topics: SyllabusTopic[];
  /** The "## " line, and the last non-blank line before the next module (0-based). */
  line: number;
  endLine: number;
};
export type Syllabus = {
  overview: string;
  modules: SyllabusModule[];
  topicCount: number;
  projectCount: number;
};

export const MAX_SYLLABUS_CHARS = 30000;
const MAX_MODULES = 60;
const MAX_TOPICS = 600;

/** [v3], [v3-5] and [v3-v5]. Shared by the parser and the editing tools so they can never disagree. */
export const LESSON_TAG = /\[v(\d{1,3})(?:\s*-\s*v?(\d{1,3}))?\]/g;
export const LESSON_TAG_STRIP = /\s*\[v\d{1,3}(?:\s*-\s*v?\d{1,3})?\]/g;
const MAX_RANGE = 30;

/** Every lesson number named in a line, ascending and without repeats. A backwards or huge range counts as its first number only. */
export function readLessonTags(text: string): number[] {
  const found = new Set<number>();
  for (const m of text.matchAll(LESSON_TAG)) {
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (b < a || b - a > MAX_RANGE) found.add(a);
    else for (let n = a; n <= b; n++) found.add(n);
  }
  return [...found].sort((x, y) => x - y);
}

// A topic's key comes from its words only, never from its lesson links, so re-pointing a topic at a
// different lesson does not change the key (which would silently wipe students' saved ticks).
const slug = (s: string) => {
  const cleaned = s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\[v\d+(?:\s*-\s*v?\d+)?\]/g, "")
    .replace(/[`*_]/g, "")
    .trim();
  const ascii = cleaned
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  if (ascii) return ascii;
  if (!cleaned) return "item";
  let hash = 2166136261;
  for (let i = 0; i < cleaned.length; i += 1) {
    hash ^= cleaned.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `t-${(hash >>> 0).toString(36)}`;
};

export function parseSyllabus(md?: string | null): Syllabus {
  const out: Syllabus = { overview: "", modules: [], topicCount: 0, projectCount: 0 };
  if (!md) return out;

  const used = new Set<string>();
  const uniq = (k: string) => {
    let n = k;
    let i = 2;
    while (used.has(n)) n = `${k}-${i++}`;
    used.add(n);
    return n;
  };

  const intro: string[] = [];
  let mod: SyllabusModule | null = null;
  let group: string | null = null;

  const rows = md.replace(/\r/g, "").split("\n");
  for (let lineNo = 0; lineNo < rows.length; lineNo++) {
    const line = rows[lineNo].trim();
    if (!line) continue;
    if (mod && !/^##\s+/.test(line)) mod.endLine = lineNo;

    const h2 = line.match(/^##\s+(.+)$/);
    if (h2) {
      if (out.modules.length >= MAX_MODULES) break;
      const title = h2[1].trim();
      mod = { key: uniq(`m-${slug(title)}`), index: out.modules.length + 1, title, meta: "", summary: "", topics: [], line: lineNo, endLine: lineNo };
      out.modules.push(mod);
      group = null;
      continue;
    }
    const h3 = line.match(/^###\s+(.+)$/);
    if (h3) { group = h3[1].trim(); continue; }
    if (/^#\s/.test(line)) continue;

    const item = line.match(/^[-*]\s+(?:\[[ xX]\]\s+)?(.+)$/);
    if (item) {
      if (!mod || out.topicCount >= MAX_TOPICS) continue;
      let text = item[1].trim();
      const lessons = readLessonTags(text);
      text = text.replace(LESSON_TAG_STRIP, "").trim();
      const proj = text.match(/^(?:\*\*)?project:?(?:\*\*)?:?\s*/i);
      const isProject = !!proj && text.length > proj[0].length;
      if (isProject && proj) text = text.slice(proj[0].length);
      if (!text) continue;
      const key = uniq(`${mod.key}/${slug(text)}`);
      mod.topics.push({ key, text, isProject, lesson: lessons[0] ?? null, lessons, group, line: lineNo });
      out.topicCount += 1;
      if (isProject) out.projectCount += 1;
      continue;
    }

    if (!mod) { intro.push(line); continue; }
    if (line.startsWith(">")) {
      const t = line.replace(/^>\s?/, "").trim();
      if (t) mod.meta = mod.meta ? `${mod.meta} · ${t}` : t;
      continue;
    }
    mod.summary = mod.summary ? `${mod.summary} ${line}` : line;
  }
  out.overview = intro.join(" ");
  return out;
}

export const SYLLABUS_TEMPLATE = `# Course title
One or two sentences on who this course is for and what they will be able to do by the end.

## Module 1 — Getting started
> 1 week · Beginner
A short summary of what this module covers.
### Basics
- What this course covers [v1]
- Setting up your tools [v2]
- A topic that takes two sessions [v3] [v4]
### Practice
- Project: Build something small with what you just learned

## Module 2 — Going deeper
> 2 weeks
- A topic with no session yet (a reading or practice topic)
- Project: A bigger project
`;
