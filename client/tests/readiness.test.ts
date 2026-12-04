import test from "node:test";
import assert from "node:assert/strict";
import { courseReadiness } from "../src/lib/readiness";

const base = { title: "React", tagline: "Build UIs", description: "A course.", lessons: [], syllabusMarkdown: "" };
const lessons = (n: number, notes: string | null | undefined = "notes") => Array.from({ length: n }, (_, i) => ({ order: i + 1, title: `L${i + 1}`, notesMarkdown: notes }));
const SYL = "## A\n- One [v1]\n- Two [v2]\n- Three [v3]";

test("an empty course is not ready, and says what is missing", () => {
  const r = courseReadiness({ ...base, title: "", description: "" });
  assert.equal(r.ready, false);
  assert.match(r.items.find((i) => i.id === "basics")!.detail, /title and a description/);
  assert.equal(r.items.find((i) => i.id === "lessons")!.ok, false);
});

test("basics plus a lesson is enough to publish; the rest is recommended", () => {
  const r = courseReadiness({ ...base, lessons: lessons(2, "") });
  assert.equal(r.ready, true);
  assert.equal(r.done < r.total, true, "recommended items are still outstanding");
});

test("it names the lessons without notes, and skips the check when it cannot tell", () => {
  const withGaps = courseReadiness({ ...base, lessons: [{ order: 1, title: "a", notesMarkdown: "x" }, { order: 2, title: "b", notesMarkdown: "  " }, { order: 3, title: "c", notesMarkdown: null }] });
  assert.match(withGaps.items.find((i) => i.id === "notes")!.detail, /2 lessons have no notes yet: 2, 3/);
  const unknown = courseReadiness({ ...base, lessons: [{ order: 1, title: "a" }] });
  assert.equal(unknown.items.some((i) => i.id === "notes"), false);
});

test("a syllabus that places every lesson completes the course", () => {
  const r = courseReadiness({ ...base, lessons: lessons(3), syllabusMarkdown: SYL });
  assert.equal(r.done, r.total);
  assert.equal(r.ready, true);
});

test("it reports unplaced lessons and broken links in the syllabus", () => {
  const r = courseReadiness({ ...base, lessons: lessons(5), syllabusMarkdown: SYL + "\n- Ghost [v9]" });
  const item = r.items.find((i) => i.id === "syllabus-lessons")!;
  assert.equal(item.ok, false);
  assert.match(item.detail, /2 not placed yet \(4, 5\), 1 broken link/);
});

test("draft-only lessons are not enough for the course to count as ready to publish", () => {
  const r = courseReadiness({
    ...base,
    lessons: [{ order: 1, title: "Draft lesson", notesMarkdown: "content", isPublished: false }],
  });
  assert.equal(r.ready, false);
  const item = r.items.find((i) => i.id === "lessons")!;
  assert.equal(item.ok, false);
  assert.match(item.detail, /All lessons are still drafts/);
});
