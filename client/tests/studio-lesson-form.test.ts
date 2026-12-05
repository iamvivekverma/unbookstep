import test from "node:test";
import assert from "node:assert/strict";
import { ago, clearCourseDraft, clearDraft, courseDraftKey, draftKey, emptyLessonForm, formFromLesson, formsDiffer, groupBySection, lessonPayload, moveItem, readCourseDraft, readDraft, sectionNames, validateLessonForm, writeCourseDraft, writeDraft, type LessonForm, type StudioLesson } from "../src/lib/admin/lesson-form";
import { autoSlug, slugifyTitle } from "../src/lib/admin/slug";

const ID = "dQw4w9WgXcQ";
const article = (over: Partial<LessonForm> = {}): LessonForm => ({ ...emptyLessonForm("article"), title: "Intro", notesMarkdown: "Some text.", ...over });
const video = (over: Partial<LessonForm> = {}): LessonForm => ({ ...emptyLessonForm("video"), title: "Welcome", youtubeId: ID, ...over });
const stored = (over: Partial<StudioLesson> = {}): StudioLesson => ({ id: "l1", courseId: "c1", kind: "article", youtubeId: null, slug: "intro", section: "Basics", title: "Intro", description: "Summary", order: 1, durationSecs: null, notesMarkdown: "Text", readingMinutes: 1, isPublished: true, ...over });

/* Slugs ---------------------------------------------------------------- */

test("the address shown while typing is the one the server will make", () => {
  assert.equal(slugifyTitle("Multi-stage Docker Builds!"), "multi-stage-docker-builds");
  assert.equal(slugifyTitle("Chapter 1: Café & Crème"), "chapter-1-cafe-and-creme");
  assert.equal(slugifyTitle("डॉकर"), "");
  assert.equal(autoSlug("डॉकर क्या है", 4), "lesson-4");
  assert.equal(autoSlug("2024", 9), "lesson-2024");
  assert.equal(autoSlug("Intro to DNS", 1), "intro-to-dns");
});

/* A new lesson ------------------------------------------------------------ */

test("a new written lesson starts as a draft, a new video as published", () => {
  assert.equal(emptyLessonForm("article").isPublished, false);
  assert.equal(emptyLessonForm("video").isPublished, true);
  assert.equal(emptyLessonForm("article", "Basics").section, "Basics");
});

test("editing a lesson fills the form from it", () => {
  const form = formFromLesson(stored({ kind: "video", youtubeId: ID, durationSecs: 725, notesMarkdown: null, description: null, section: null }));
  assert.equal(form.youtubeId, ID);
  assert.equal(form.duration, "12:05");
  assert.equal(form.notesMarkdown, "");
  assert.equal(form.section, "");
  assert.equal(form.slugTouched, false);
});

/* What is sent ------------------------------------------------------------- */

test("creating a written lesson sends no video and leaves the address to the server", () => {
  const body = lessonPayload(article({ section: " Basics " }), "create");
  assert.deepEqual(body, { kind: "article", title: "Intro", section: "Basics", description: null, notesMarkdown: "Some text.", isPublished: false, youtubeId: null, durationSecs: null });
  assert.equal("slug" in body, false);
});

test("creating with an address sends it", () => {
  assert.equal(lessonPayload(article({ slug: "my-address" }), "create").slug, "my-address");
});

test("a video lesson sends the pasted link as typed and the duration in seconds", () => {
  const body = lessonPayload(video({ youtubeId: ` https://youtu.be/${ID}?si=x `, duration: "1:30" }), "create");
  assert.equal(body.youtubeId, `https://youtu.be/${ID}?si=x`, "the server turns a link into the id");
  assert.equal(body.durationSecs, 90);
  assert.equal(body.kind, "video");
});

test("updating sends the address only when it was touched, so renaming never moves a URL", () => {
  assert.equal("slug" in lessonPayload(article({ slug: "intro", title: "Renamed" }), "update"), false);
  assert.equal(lessonPayload(article({ slug: "new-one", slugTouched: true }), "update").slug, "new-one");
  assert.equal(lessonPayload(article({ slug: "", slugTouched: true }), "update").slug, null, "an emptied box asks for a new address");
});

test("whitespace-only text is sent as nothing", () => {
  assert.equal(lessonPayload(article({ notesMarkdown: "  \n " }), "update").notesMarkdown, null);
});

/* Checking before asking the server --------------------------------------------- */

test("a good lesson has no problems", () => {
  assert.deepEqual(validateLessonForm(article()), {});
  assert.deepEqual(validateLessonForm(video()), {});
});

test("every problem names the field and says what to do", () => {
  assert.equal(validateLessonForm(article({ title: "  " })).title, "Give the lesson a title.");
  assert.match(validateLessonForm(video({ youtubeId: "" })).youtubeId!, /Add the YouTube link/);
  assert.match(validateLessonForm(video({ youtubeId: "written" })).youtubeId!, /not a YouTube link/);
  assert.match(validateLessonForm(video({ duration: "abc" })).duration!, /minutes and seconds/);
  assert.match(validateLessonForm(article({ isPublished: true, notesMarkdown: "" })).notesMarkdown!, /Save it as a draft/);
});

test("a draft may be empty (even video drafts without youtubeId yet), and a published video needs a YouTube link", () => {
  assert.deepEqual(validateLessonForm(article({ isPublished: false, notesMarkdown: "" })), {});
  assert.deepEqual(validateLessonForm(video({ isPublished: false, youtubeId: "" })), {});
  assert.match(validateLessonForm(video({ isPublished: true, youtubeId: "" })).youtubeId!, /Add the YouTube link/);
  assert.deepEqual(validateLessonForm(video({ notesMarkdown: "" })), {});
});

test("course drafts persist and clear cleanly", () => {
  const storage = {
    map: new Map<string, string>(),
    getItem(k: string) { return this.map.get(k) ?? null; },
    setItem(k: string, v: string) { this.map.set(k, v); },
    removeItem(k: string) { this.map.delete(k); },
  };
  const key = courseDraftKey("course-1");
  writeCourseDraft(storage, key, { title: "Draft Title", slug: "draft-title" }, 12345);
  const loaded = readCourseDraft<{ title: string; slug: string }>(storage, key);
  assert.equal(loaded?.form.title, "Draft Title");
  assert.equal(loaded?.savedAt, 12345);
  clearCourseDraft(storage, key);
  assert.equal(readCourseDraft(storage, key), null);
});

test("bad addresses are refused", () => {
  for (const bad of ["Has Spaces", "under_score", "-lead", "trail-", "2024", "a--b"]) assert.ok(validateLessonForm(article({ slug: bad })).slug, bad);
  assert.equal(validateLessonForm(article({ slug: "ok-address" })).slug, undefined);
  assert.equal(validateLessonForm(article({ slug: "" })).slug, undefined);
});

test("lesson markdown longer than 100,000 characters is refused before submit", () => {
  const err = validateLessonForm(article({ isPublished: true, notesMarkdown: "a".repeat(100_001) }));
  assert.match(err.notesMarkdown!, /100,000 characters/);
});

/* Changes ------------------------------------------------------------------------ */

test("typing and undoing is not a change; real edits are", () => {
  const base = formFromLesson(stored());
  assert.equal(formsDiffer(base, { ...base }), false);
  assert.equal(formsDiffer(base, { ...base, title: "Intro " }), false, "trailing space");
  assert.equal(formsDiffer(base, { ...base, title: "Intro 2" }), true);
  assert.equal(formsDiffer(base, { ...base, isPublished: false }), true);
  assert.equal(formsDiffer(base, { ...base, notesMarkdown: "Text\n\n" }), false);
});

/* The lesson list ------------------------------------------------------------------ */

test("moveItem swaps neighbours and refuses to leave the list", () => {
  assert.deepEqual(moveItem(["a", "b", "c"], 1, -1), ["b", "a", "c"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 1, 1), ["a", "c", "b"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 0, -1), ["a", "b", "c"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 2, 1), ["a", "b", "c"]);
  assert.deepEqual(moveItem(["a"], 5, 1), ["a"]);
});

test("section names are suggested in order, once each", () => {
  assert.deepEqual(sectionNames([{ section: "A" }, { section: null }, { section: " B " }, { section: "A" }]), ["A", "B"]);
});

test("the list groups like the sidebar does", () => {
  const groups = groupBySection([{ section: "A" }, { section: "A" }, { section: null }, { section: "A" }]);
  assert.deepEqual(groups.map((g) => [g.title, g.items.length]), [["A", 2], [null, 1], ["A", 1]]);
});

/* Unsaved work ------------------------------------------------------------------------ */

function fakeStorage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k), data };
}

test("a draft is kept and restored, and cleared", () => {
  const storage = fakeStorage();
  const key = draftKey("c1", "new");
  assert.equal(readDraft(storage, key), null);
  writeDraft(storage, key, article({ title: "Half written" }), 1000);
  const back = readDraft(storage, key)!;
  assert.equal(back.form.title, "Half written");
  assert.equal(back.savedAt, 1000);
  clearDraft(storage, key);
  assert.equal(readDraft(storage, key), null);
});

test("a damaged or foreign draft is ignored instead of crashing the editor", () => {
  const storage = fakeStorage();
  storage.setItem("k", "{not json");
  assert.equal(readDraft(storage, "k"), null);
  storage.setItem("k", JSON.stringify({ savedAt: "yesterday", form: {} }));
  assert.equal(readDraft(storage, "k"), null);
  assert.equal(readDraft(null, "k"), null, "no storage at all");
  assert.doesNotThrow(() => writeDraft(null, "k", article()));
  const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("full"); }, removeItem() { throw new Error("blocked"); } };
  assert.equal(readDraft(broken, "k"), null);
  assert.doesNotThrow(() => writeDraft(broken, "k", article()));
  assert.doesNotThrow(() => clearDraft(broken, "k"));
});

test("drafts of different lessons and kinds do not collide", () => {
  assert.notEqual(draftKey("c1", "new", "article"), draftKey("c1", "new", "video"));
  assert.notEqual(draftKey("c1", "a"), draftKey("c1", "b"));
  assert.notEqual(draftKey("c1", "a"), draftKey("c2", "a"));
});

test("how long ago a draft was saved", () => {
  const now = 10_000_000;
  assert.equal(ago(now - 10_000, now), "just now");
  assert.equal(ago(now - 5 * 60_000, now), "5 min ago");
  assert.equal(ago(now - 3 * 3_600_000, now), "3 h ago");
  assert.equal(ago(now - 5 * 86_400_000, now), "5 days ago");
});
