import test from "node:test";
import assert from "node:assert/strict";
import { filterLessons, groupSections, hasSections, neighbours, positionLabel, progressOf, sectionProgress, totalReadingMinutes, type OutlineLesson } from "../src/lib/reader/outline";
import { estimateReadingMinutes, formatReadingTime } from "../src/lib/reader/reading-time";

const lesson = (order: number, section: string | null, extra: Partial<OutlineLesson> = {}): OutlineLesson => ({
  id: `l${order}`, slug: `lesson-${order}`, order, title: `Lesson ${order}`, description: null, kind: "article", section, durationSecs: null, readingMinutes: order, ...extra,
});

test("lessons are grouped into sections in course order", () => {
  const groups = groupSections([lesson(1, "Basics"), lesson(2, "Basics"), lesson(3, "Advanced"), lesson(4, "Advanced"), lesson(5, "Advanced")]);
  assert.deepEqual(groups.map((g) => [g.title, g.lessons.map((l) => l.order)]), [["Basics", [1, 2]], ["Advanced", [3, 4, 5]]]);
  assert.equal(hasSections(groups), true);
});

test("a course with no section names is one plain list", () => {
  const groups = groupSections([lesson(1, null), lesson(2, "  "), lesson(3, null)]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].title, null);
  assert.equal(hasSections(groups), false);
});

test("lessons before the first named section have no heading", () => {
  const groups = groupSections([lesson(1, null), lesson(2, "Basics"), lesson(3, "Basics")]);
  assert.deepEqual(groups.map((g) => g.title), [null, "Basics"]);
});

test("the same section name split by another section is two groups, so the sidebar matches the reading order", () => {
  const groups = groupSections([lesson(1, "A"), lesson(2, "B"), lesson(3, "A")]);
  assert.deepEqual(groups.map((g) => g.title), ["A", "B", "A"]);
  assert.equal(new Set(groups.map((g) => g.id)).size, 3, "every group has its own id");
});

test("section names are compared after trimming", () => {
  assert.equal(groupSections([lesson(1, "Basics"), lesson(2, " Basics ")]).length, 1);
});

test("neighbours", () => {
  const all = [lesson(1, null), lesson(2, null), lesson(3, null)];
  assert.deepEqual(neighbours(all, "l2"), { index: 1, previous: all[0], next: all[2] });
  assert.equal(neighbours(all, "l1").previous, null);
  assert.equal(neighbours(all, "l3").next, null);
  assert.deepEqual(neighbours(all, "missing"), { index: -1, previous: null, next: null });
  assert.deepEqual(neighbours([], "x"), { index: -1, previous: null, next: null });
});

test("progress, and where Continue should go", () => {
  const all = [lesson(1, null), lesson(2, null), lesson(3, null), lesson(4, null)];
  assert.deepEqual(progressOf(all, {}), { done: 0, total: 4, percent: 0, nextUp: all[0], finished: false });
  const half = progressOf(all, { l1: true, l2: true });
  assert.equal(half.percent, 50);
  assert.equal(half.nextUp, all[2]);
  const skipped = progressOf(all, { l1: true, l3: true });
  assert.equal(skipped.nextUp, all[1], "the first lesson not done, not the one after the last done");
  const finished = progressOf(all, { l1: true, l2: true, l3: true, l4: true });
  assert.equal(finished.finished, true);
  assert.equal(finished.nextUp, null);
  assert.deepEqual(progressOf([], {}), { done: 0, total: 0, percent: 0, nextUp: null, finished: false });
  assert.equal(progressOf(all, { l1: false }).done, 0);
  assert.equal(progressOf(all, { gone: true }).done, 0, "progress for a lesson that no longer exists is ignored");
});

test("section progress", () => {
  const group = groupSections([lesson(1, "A"), lesson(2, "A")])[0];
  assert.deepEqual(sectionProgress(group, { l1: true }), { done: 1, total: 2, complete: false });
  assert.deepEqual(sectionProgress(group, { l1: true, l2: true }), { done: 2, total: 2, complete: true });
});

test("total reading time ignores lessons without one", () => {
  assert.equal(totalReadingMinutes([lesson(1, null), lesson(2, null, { readingMinutes: null }), lesson(3, null)]), 4);
});

test("the sidebar filter needs every word, in the title, summary or section", () => {
  const all = [lesson(1, "Docker", { title: "Multi-stage builds" }), lesson(2, "Kubernetes", { title: "Services", description: "Stable addresses for Pods" })];
  assert.deepEqual(filterLessons(all, "multi").map((l) => l.order), [1]);
  assert.deepEqual(filterLessons(all, "pods stable").map((l) => l.order), [2]);
  assert.deepEqual(filterLessons(all, "kubernetes").map((l) => l.order), [2], "a section name matches too");
  assert.deepEqual(filterLessons(all, "  ").map((l) => l.order), [1, 2]);
  assert.deepEqual(filterLessons(all, "nothing"), []);
});

test("position label", () => {
  assert.equal(positionLabel(2, 12), "Lesson 3 of 12");
  assert.equal(positionLabel(-1, 12), "");
  assert.equal(positionLabel(0, 0), "");
});

test("the browser's reading time matches the server's rules", () => {
  assert.equal(estimateReadingMinutes(""), null);
  assert.equal(estimateReadingMinutes("Hi."), 1);
  const words = Array.from({ length: 600 }, (_, i) => `w${i}`).join(" ");
  assert.equal(estimateReadingMinutes(words), 3);
  const code = ["```js", ...Array.from({ length: 80 }, (_, i) => `a${i}();`), "```"].join("\n");
  assert.equal(estimateReadingMinutes(code), 2);
  assert.equal(estimateReadingMinutes(`${words}\n\n${code}`), 5);
});

test("reading time is shown in plain words", () => {
  assert.equal(formatReadingTime(6), "6 min read");
  assert.equal(formatReadingTime(1), "1 min read");
  assert.equal(formatReadingTime(null), "");
  assert.equal(formatReadingTime(0), "");
  assert.equal(formatReadingTime(45, "course"), "45 min");
  assert.equal(formatReadingTime(130, "course"), "2 h 10 min");
  assert.equal(formatReadingTime(120, "course"), "2 h");
});

import { resolveLessonRef } from "../src/lib/reader/outline";

test("a lesson is found by address, id or number, like on the server", () => {
  const all = [
    { id: "64b7f8a2c1d2e3f4a5b6c7d1", slug: "intro", order: 1 },
    { id: "64b7f8a2c1d2e3f4a5b6c7d2", slug: "lesson-9", order: 2 },
    { id: "64b7f8a2c1d2e3f4a5b6c7d3", slug: null, order: 3 },
  ];
  assert.equal(resolveLessonRef(all, "intro")?.order, 1);
  assert.equal(resolveLessonRef(all, "INTRO")?.order, 1);
  assert.equal(resolveLessonRef(all, "64b7f8a2c1d2e3f4a5b6c7d1")?.order, 1);
  assert.equal(resolveLessonRef(all, "3")?.order, 3);
  assert.equal(resolveLessonRef(all, "lesson-3")?.order, 3);
  assert.equal(resolveLessonRef(all, "lesson-9")?.order, 2, "a real address wins over the lesson-<number> fallback");
  assert.equal(resolveLessonRef(all, "nope"), null);
  assert.equal(resolveLessonRef(all, ""), null);
});
