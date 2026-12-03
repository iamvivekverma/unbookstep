import test from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "../src/utils/api-error.js";
import { checkFormatChange, planLessonCreate, planLessonUpdate, planReorder, type Sibling, type StoredLesson } from "../src/services/lesson-planning.js";

const ID = "dQw4w9WgXcQ";
const sib = (order: number, slug: string | null = `lesson-${order}`, extra: Partial<Sibling> = {}): Sibling => ({ id: `id${order}`, order, slug, ...extra });

function throwsApi(fn: () => unknown, status: number, code: string, field?: string) {
  try {
    fn();
  } catch (error) {
    assert.ok(error instanceof ApiError, `expected an ApiError, got ${String(error)}`);
    assert.equal(error.statusCode, status);
    assert.equal(error.code, code);
    if (field) assert.ok(error.fields?.some((f) => f.path === field), `expected a problem on "${field}", got ${JSON.stringify(error.fields)}`);
    return;
  }
  assert.fail(`expected ${code} but nothing was thrown`);
}

/* Create ----------------------------------------------------------------- */

test("a new lesson goes to the end of the course and gets an address from its title", () => {
  const plan = planLessonCreate("both", [sib(1), sib(2), sib(5)], { kind: "article", title: "Multi-stage Docker builds", notesMarkdown: "## Why\n\nBecause." });
  assert.equal(plan.order, 6, "after the highest number, not the count");
  assert.equal(plan.slug, "multi-stage-docker-builds");
  assert.equal(plan.kind, "article");
  assert.equal(plan.youtubeId, null);
  assert.equal(plan.readingMinutes, 1);
  assert.equal(plan.isPublished, true);
});

test("two lessons with the same title get different addresses", () => {
  const plan = planLessonCreate("written", [sib(1, "intro")], { kind: "article", title: "Intro", notesMarkdown: "x" });
  assert.equal(plan.slug, "intro-2");
});

test("a title with no Latin letters falls back to lesson-<number>", () => {
  const plan = planLessonCreate("written", [sib(1), sib(2)], { kind: "article", title: "डॉकर क्या है", notesMarkdown: "x" });
  assert.equal(plan.slug, "lesson-3");
});

test("asking for a number or an address that is taken is refused, not silently changed", () => {
  throwsApi(() => planLessonCreate("both", [sib(1), sib(2)], { kind: "article", title: "X", notesMarkdown: "x", order: 2 }), 409, "LESSON_ORDER_TAKEN", "order");
  throwsApi(() => planLessonCreate("both", [sib(1, "intro")], { kind: "article", title: "X", notesMarkdown: "x", slug: "intro" }), 409, "LESSON_SLUG_TAKEN", "slug");
  assert.equal(planLessonCreate("both", [sib(1)], { kind: "article", title: "X", notesMarkdown: "x", order: 4, slug: "mine" }).slug, "mine");
});

test("the course type decides what can be added", () => {
  throwsApi(() => planLessonCreate("written", [], { kind: "video", title: "V", youtubeId: ID }), 422, "LESSON_KIND_NOT_ALLOWED", "kind");
  throwsApi(() => planLessonCreate("video", [], { kind: "article", title: "A", notesMarkdown: "x" }), 422, "LESSON_KIND_NOT_ALLOWED", "kind");
  assert.equal(planLessonCreate("video", [], { kind: "video", title: "V", youtubeId: ID }).youtubeId, ID);
  assert.equal(planLessonCreate("both", [], { kind: "video", title: "V", youtubeId: ID }).kind, "video");
  assert.equal(planLessonCreate(undefined, [], { title: "V", youtubeId: ID }).kind, "video", "kind defaults to video");
});

test("a video lesson needs a real video; a published written lesson needs text", () => {
  throwsApi(() => planLessonCreate("both", [], { kind: "video", title: "V" }), 422, "VALIDATION_ERROR", "youtubeId");
  throwsApi(() => planLessonCreate("both", [], { kind: "video", title: "V", youtubeId: "written" }), 422, "VALIDATION_ERROR", "youtubeId");
  throwsApi(() => planLessonCreate("both", [], { kind: "article", title: "A" }), 422, "VALIDATION_ERROR", "notesMarkdown");
  const draft = planLessonCreate("both", [], { kind: "article", title: "A", isPublished: false });
  assert.equal(draft.isPublished, false);
  assert.equal(draft.notesMarkdown, null);
  assert.equal(draft.readingMinutes, null);
});

test("a written lesson ignores a video id and a duration", () => {
  const plan = planLessonCreate("both", [], { kind: "article", title: "A", notesMarkdown: "x", youtubeId: ID, durationSecs: 600 });
  assert.equal(plan.youtubeId, null);
  assert.equal(plan.durationSecs, null);
});

/* Update ----------------------------------------------------------------- */

const stored = (extra: Partial<StoredLesson> = {}): StoredLesson => ({
  id: "me", order: 3, slug: "old-address", title: "Old title", kind: "article", notesMarkdown: "Some text.", readingMinutes: 1, isPublished: true, ...extra,
});

test("renaming a lesson keeps its address, so links to it keep working", () => {
  const set = planLessonUpdate("written", stored(), [sib(1)], { title: "A better title" });
  assert.equal(set.title, "A better title");
  assert.equal("slug" in set, false);
});

test("the address changes only when asked, and never to one that is taken", () => {
  assert.equal(planLessonUpdate("written", stored(), [sib(1, "other")], { slug: "new-address" }).slug, "new-address");
  throwsApi(() => planLessonUpdate("written", stored(), [sib(1, "other")], { slug: "other" }), 409, "LESSON_SLUG_TAKEN", "slug");
  assert.equal("slug" in planLessonUpdate("written", stored(), [], { slug: "old-address" }), false, "same address: nothing to do");
  const regenerated = planLessonUpdate("written", stored({ title: "Fresh Start" }), [sib(1, "fresh-start")], { slug: null });
  assert.equal(regenerated.slug, "fresh-start-2", "an empty address means: make one from the title");
});

test("an older lesson with no kind or address gets both the first time it is saved", () => {
  const legacy: StoredLesson = { id: "me", order: 2, title: "Legacy lesson", youtubeId: "written", notesMarkdown: "Text", slug: null, kind: null };
  const set = planLessonUpdate("written", legacy, [], { title: "Legacy lesson" });
  assert.equal(set.kind, "article");
  assert.equal(set.slug, "legacy-lesson");
  assert.equal(set.youtubeId, null, "the old placeholder is cleaned up");
  assert.equal(set.readingMinutes, 1);
});

test("changing the text recalculates the reading time", () => {
  const long = Array.from({ length: 900 }, (_, i) => `w${i}`).join(" ");
  assert.equal(planLessonUpdate("written", stored(), [], { notesMarkdown: long }).readingMinutes, 5);
  assert.equal(planLessonUpdate("written", stored(), [], { notesMarkdown: "   ", isPublished: false }).notesMarkdown, null, "whitespace is stored as nothing");
  assert.equal("readingMinutes" in planLessonUpdate("written", stored(), [], { title: "Only the title" }), false);
});

test("a published written lesson cannot be emptied, but a draft can", () => {
  throwsApi(() => planLessonUpdate("written", stored(), [], { notesMarkdown: "" }), 422, "VALIDATION_ERROR", "notesMarkdown");
  throwsApi(() => planLessonUpdate("written", stored({ notesMarkdown: null, isPublished: false }), [], { isPublished: true }), 422, "VALIDATION_ERROR", "notesMarkdown");
  const set = planLessonUpdate("written", stored(), [], { notesMarkdown: "", isPublished: false });
  assert.equal(set.isPublished, false);
  assert.equal(set.notesMarkdown, null);
});

test("turning a lesson from video to written clears the video; the other way needs one", () => {
  const video = stored({ kind: "video", youtubeId: ID, durationSecs: 300, notesMarkdown: "Notes" });
  const toArticle = planLessonUpdate("both", video, [], { kind: "article" });
  assert.equal(toArticle.kind, "article");
  assert.equal(toArticle.youtubeId, null);
  assert.equal(toArticle.durationSecs, null);
  throwsApi(() => planLessonUpdate("both", stored(), [], { kind: "video" }), 422, "VALIDATION_ERROR", "youtubeId");
  assert.equal(planLessonUpdate("both", stored(), [], { kind: "video", youtubeId: ID }).youtubeId, ID);
});

test("the course type still guards edits", () => {
  throwsApi(() => planLessonUpdate("written", stored(), [], { kind: "video", youtubeId: ID }), 422, "LESSON_KIND_NOT_ALLOWED", "kind");
});

test("moving a lesson to a number that is taken is refused", () => {
  throwsApi(() => planLessonUpdate("written", stored(), [sib(1), sib(7)], { order: 7 }), 409, "LESSON_ORDER_TAKEN", "order");
  assert.equal(planLessonUpdate("written", stored(), [sib(1)], { order: 9 }).order, 9);
  assert.equal("order" in planLessonUpdate("written", stored(), [sib(3)], { order: 3 }), false, "same number: nothing to do");
});

/* Reorder ---------------------------------------------------------------- */

const three = [{ id: "a", order: 1 }, { id: "b", order: 2 }, { id: "c", order: 3 }];

test("reordering returns only the lessons that move, and where every number went", () => {
  const plan = planReorder(three, ["c", "a", "b"]);
  assert.equal(plan.changed, true);
  assert.deepEqual(plan.moves, [{ id: "c", from: 3, to: 1 }, { id: "a", from: 1, to: 2 }, { id: "b", from: 2, to: 3 }]);
  assert.deepEqual([...plan.renumber], [[3, 1], [1, 2], [2, 3]]);
});

test("putting lessons in the order they already have changes nothing", () => {
  const plan = planReorder(three, ["a", "b", "c"]);
  assert.equal(plan.changed, false);
  assert.deepEqual(plan.moves, []);
});

test("gaps in the numbering are closed up", () => {
  const plan = planReorder([{ id: "a", order: 2 }, { id: "b", order: 7 }], ["a", "b"]);
  assert.deepEqual(plan.moves, [{ id: "a", from: 2, to: 1 }, { id: "b", from: 7, to: 2 }]);
});

test("a list that does not match the course is refused", () => {
  throwsApi(() => planReorder(three, ["a", "b"]), 409, "LESSON_LIST_CHANGED");
  throwsApi(() => planReorder(three, ["a", "b", "c", "d"]), 409, "LESSON_LIST_CHANGED");
  throwsApi(() => planReorder(three, ["a", "a", "b"]), 409, "LESSON_LIST_CHANGED");
  throwsApi(() => planReorder(three, ["a", "b", "x"]), 409, "LESSON_LIST_CHANGED");
});

/* Changing the course type ----------------------------------------------------- */

test("a course can only change type when its lessons fit", () => {
  const mixed = [{ kind: "video", youtubeId: ID }, { kind: "article" }, { youtubeId: "written" }];
  checkFormatChange("both", mixed);
  throwsApi(() => checkFormatChange("written", mixed), 409, "COURSE_FORMAT_CONFLICT", "format");
  throwsApi(() => checkFormatChange("video", mixed), 409, "COURSE_FORMAT_CONFLICT", "format");
  checkFormatChange("written", [{ kind: "article" }, { youtubeId: "written" }]);
  checkFormatChange("video", [{ youtubeId: ID }]);
  checkFormatChange("written", []);
});

test("the conflict says how many lessons are in the way", () => {
  try {
    checkFormatChange("written", [{ youtubeId: ID }]);
    assert.fail("should throw");
  } catch (error) {
    assert.match((error as ApiError).message, /1 video lesson,/);
  }
  try {
    checkFormatChange("video", [{ kind: "article" }, { kind: "article" }]);
    assert.fail("should throw");
  } catch (error) {
    assert.match((error as ApiError).message, /2 written lessons,/);
  }
});
