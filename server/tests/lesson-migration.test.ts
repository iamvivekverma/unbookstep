import test from "node:test";
import assert from "node:assert/strict";
import { planLessonMigration, syllabusSectionsByLesson } from "../src/services/lesson-migration.js";

const ID = "dQw4w9WgXcQ";

test("a syllabus module becomes the section of the lessons it links", () => {
  const md = ["# Handbook", "", "## Basics", "- Closures [v1]", "- Scope [v2-3]", "", "## Advanced", "1. Proxies [v4]", "- Not linked", "- Also Basics again [v1]"].join("\n");
  const sections = syllabusSectionsByLesson(md);
  assert.deepEqual([...sections], [[1, "Basics"], [2, "Basics"], [3, "Basics"], [4, "Advanced"]]);
});

test("topics before the first module, and bad ranges, are ignored", () => {
  assert.equal(syllabusSectionsByLesson("- Loose topic [v1]\n## M\n- Backwards [v5-2]").size, 0);
  assert.equal(syllabusSectionsByLesson(null).size, 0);
  assert.equal(syllabusSectionsByLesson("## M\nJust a paragraph [v1]").size, 0, "a paragraph is not a topic");
});

test("old written lessons become articles, with an address, a reading time and a section", () => {
  const changes = planLessonMigration("## Foundations\n- Intro [v1]", [
    { id: "a", order: 1, title: "Intro to DNS", youtubeId: "written", notesMarkdown: "Some text here." },
  ]);
  assert.deepEqual(changes, [
    { id: "a", set: { kind: "article", youtubeId: null, slug: "intro-to-dns", readingMinutes: 1, section: "Foundations", isPublished: true } },
  ]);
});

test("old video lessons become videos and keep their id", () => {
  const [change] = planLessonMigration(null, [{ id: "a", order: 1, title: "Welcome", youtubeId: ID, notesMarkdown: null }]);
  assert.equal(change.set.kind, "video");
  assert.equal("youtubeId" in change.set, false);
  assert.equal("readingMinutes" in change.set, false, "no text, no reading time");
});

test("lessons with the same title get different addresses, and existing addresses are respected", () => {
  const changes = planLessonMigration(null, [
    { id: "a", order: 1, title: "Intro", youtubeId: ID, slug: "intro", kind: "video", isPublished: true },
    { id: "b", order: 2, title: "Intro", youtubeId: ID },
    { id: "c", order: 3, title: "Intro", youtubeId: ID },
  ]);
  assert.deepEqual(changes.map((c) => [c.id, c.set.slug]), [["b", "intro-2"], ["c", "intro-3"]]);
});

test("a lesson that is already up to date is left alone, so running it twice changes nothing", () => {
  const done = { id: "a", order: 1, title: "Intro", kind: "article", youtubeId: null, slug: "intro", section: "Basics", notesMarkdown: "Text", readingMinutes: 1, isPublished: true };
  assert.deepEqual(planLessonMigration("## Basics\n- Intro [v1]", [done]), []);
});

test("a section that was set by hand is never overwritten", () => {
  const [change] = planLessonMigration("## From syllabus\n- Intro [v1]", [{ id: "a", order: 1, title: "Intro", kind: "article", slug: "intro", section: "By hand", notesMarkdown: "x", readingMinutes: 1, isPublished: true, youtubeId: null }]);
  assert.equal(change, undefined);
});
