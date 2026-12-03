import test from "node:test";
import assert from "node:assert/strict";
import {
  estimateReadingMinutes,
  extractYouTubeId,
  kindAllowedIn,
  lessonSlugFor,
  remapSyllabusLessonTags,
  resolveKind,
  slugifyTitle,
  uniqueSlug,
} from "../src/utils/lesson-content.js";

/* YouTube ids ------------------------------------------------------- */

test("extractYouTubeId takes a bare id or any usual link", () => {
  const id = "dQw4w9WgXcQ";
  assert.equal(extractYouTubeId(id), id);
  assert.equal(extractYouTubeId(`  ${id}  `), id);
  assert.equal(extractYouTubeId(`https://www.youtube.com/watch?v=${id}&t=42s`), id);
  assert.equal(extractYouTubeId(`https://youtu.be/${id}?si=abc`), id);
  assert.equal(extractYouTubeId(`https://m.youtube.com/watch?v=${id}`), id);
  assert.equal(extractYouTubeId(`https://www.youtube.com/embed/${id}`), id);
  assert.equal(extractYouTubeId(`https://www.youtube.com/shorts/${id}`), id);
  assert.equal(extractYouTubeId(`https://www.youtube-nocookie.com/embed/${id}`), id);
  assert.equal(extractYouTubeId(`youtu.be/${id}`), id, "a link pasted without https");
});

test("extractYouTubeId refuses everything that is not a video", () => {
  assert.equal(extractYouTubeId(""), null);
  assert.equal(extractYouTubeId("written"), null);
  assert.equal(extractYouTubeId("https://example.com/watch?v=dQw4w9WgXcQ"), null, "another site");
  assert.equal(extractYouTubeId("https://www.youtube.com/playlist?list=PL123"), null);
  assert.equal(extractYouTubeId("https://www.youtube.com/watch?v=short"), null);
  assert.equal(extractYouTubeId("javascript:alert(1)"), null);
  assert.equal(extractYouTubeId(undefined), null);
  assert.equal(extractYouTubeId(42), null);
});

/* Kinds ------------------------------------------------------------- */

test("older lessons get a kind from their video id", () => {
  assert.equal(resolveKind({ youtubeId: "dQw4w9WgXcQ" }), "video");
  assert.equal(resolveKind({ youtubeId: "written" }), "article", "the old placeholder for written lessons");
  assert.equal(resolveKind({ youtubeId: null }), "article");
  assert.equal(resolveKind({}), "article");
  assert.equal(resolveKind({ kind: "video", youtubeId: null }), "video", "an explicit kind always wins");
  assert.equal(resolveKind({ kind: "article", youtubeId: "dQw4w9WgXcQ" }), "article");
});

test("a course type decides which lessons it may hold", () => {
  assert.equal(kindAllowedIn("written", "article"), true);
  assert.equal(kindAllowedIn("written", "video"), false);
  assert.equal(kindAllowedIn("video", "video"), true);
  assert.equal(kindAllowedIn("video", "article"), false);
  assert.equal(kindAllowedIn("both", "video"), true);
  assert.equal(kindAllowedIn("both", "article"), true);
  assert.equal(kindAllowedIn(null, "article"), true, "unknown type: do not block");
});

/* Slugs ------------------------------------------------------------- */

test("slugifyTitle makes clean URL words", () => {
  assert.equal(slugifyTitle("Multi-stage Docker Builds!"), "multi-stage-docker-builds");
  assert.equal(slugifyTitle("  Chapter 1: Café & Crème  "), "chapter-1-cafe-and-creme");
  assert.equal(slugifyTitle("C++ / C#"), "c-c");
  assert.equal(slugifyTitle("***"), "");
  assert.equal(slugifyTitle("डॉकर क्या है"), "", "scripts without Latin letters have no slug of their own");
  assert.ok(slugifyTitle("word ".repeat(60)).length <= 80);
  assert.ok(!slugifyTitle("word ".repeat(60)).endsWith("-"));
});

test("lessonSlugFor falls back to lesson-<order> and is never purely numeric", () => {
  assert.equal(lessonSlugFor("Intro to DNS", 1), "intro-to-dns");
  assert.equal(lessonSlugFor("डॉकर क्या है", 4), "lesson-4");
  assert.equal(lessonSlugFor("2024", 9), "lesson-2024", "a bare number in a URL means the Nth lesson");
});

test("uniqueSlug adds the smallest free number", () => {
  assert.equal(uniqueSlug("intro", []), "intro");
  assert.equal(uniqueSlug("intro", ["intro"]), "intro-2");
  assert.equal(uniqueSlug("intro", ["intro", "intro-2", "intro-3"]), "intro-4");
  assert.equal(uniqueSlug("intro", new Set(["other"])), "intro");
});

/* Reading time ------------------------------------------------------ */

test("estimateReadingMinutes is null for nothing and at least one minute for anything", () => {
  assert.equal(estimateReadingMinutes(null), null);
  assert.equal(estimateReadingMinutes(""), null);
  assert.equal(estimateReadingMinutes("   \n  "), null);
  assert.equal(estimateReadingMinutes("Hello."), 1);
});

test("estimateReadingMinutes counts prose by words and code by lines", () => {
  const words = Array.from({ length: 600 }, (_, i) => `word${i}`).join(" ");
  assert.equal(estimateReadingMinutes(words), 3, "600 words is 3 minutes");
  const code = ["```js", ...Array.from({ length: 80 }, (_, i) => `const a${i} = ${i};`), "```"].join("\n");
  assert.equal(estimateReadingMinutes(code), 2, "80 lines of code is 2 minutes");
  assert.equal(estimateReadingMinutes(`${words}\n\n${code}`), 5);
});

test("estimateReadingMinutes ignores Markdown punctuation and link targets", () => {
  const link = "[read the guide](https://example.com/a/very/long/path/that/should/not/count)";
  assert.equal(estimateReadingMinutes(link), 1);
  const heavy = `${"## ".repeat(500)}`;
  assert.equal(estimateReadingMinutes(heavy), 1, "heading marks are not words");
});

test("estimateReadingMinutes works on Hindi text", () => {
  const hindi = Array.from({ length: 400 }, () => "यह एक वाक्य है").join(" ");
  assert.equal(estimateReadingMinutes(hindi), 8);
});

/* Syllabus tags ----------------------------------------------------- */

test("remapSyllabusLessonTags follows lessons to their new numbers", () => {
  const md = ["## Basics", "- Closures [v1]", "- Scope [v2] [v3]", "- Everything [v1-3]", "- No link here"].join("\n");
  // lesson 1 moved to the end: 1->3, 2->1, 3->2
  const out = remapSyllabusLessonTags(md, new Map([[1, 3], [2, 1], [3, 2]]));
  assert.deepEqual(out.split("\n"), [
    "## Basics",
    "- Closures [v3]",
    "- Scope [v1-2]",
    "- Everything [v1-3]",
    "- No link here",
  ]);
});

test("remapSyllabusLessonTags leaves unknown numbers and plain text alone", () => {
  const md = "- Topic [v9]\n- Plain text with [brackets] and v3";
  assert.equal(remapSyllabusLessonTags(md, new Map([[1, 2]])), md);
});

test("remapSyllabusLessonTags writes separate runs as separate tags", () => {
  const out = remapSyllabusLessonTags("- X [v1-3]", new Map([[1, 1], [2, 5], [3, 6]]));
  assert.equal(out, "- X [v1] [v5-6]");
});

/* Finding a lesson from a URL --------------------------------------- */

import { resolveLessonRef } from "../src/utils/lesson-content.js";

const outline = [
  { id: "64b7f8a2c1d2e3f4a5b6c7d1", slug: "intro", order: 1 },
  { id: "64b7f8a2c1d2e3f4a5b6c7d2", slug: "multi-stage-builds", order: 2 },
  { id: "64b7f8a2c1d2e3f4a5b6c7d3", slug: null, order: 3 },
  { id: "64b7f8a2c1d2e3f4a5b6c7d4", slug: "lesson-9", order: 4 },
];

test("a lesson can be found by slug, id or number", () => {
  assert.equal(resolveLessonRef(outline, "multi-stage-builds")?.order, 2);
  assert.equal(resolveLessonRef(outline, "MULTI-STAGE-BUILDS")?.order, 2, "case does not matter");
  assert.equal(resolveLessonRef(outline, "64b7f8a2c1d2e3f4a5b6c7d1")?.order, 1);
  assert.equal(resolveLessonRef(outline, "3")?.order, 3);
});

test("a lesson without a slug of its own answers to lesson-<number>", () => {
  assert.equal(resolveLessonRef(outline, "lesson-3")?.id, outline[2].id);
});

test("a real slug wins over the lesson-<number> fallback", () => {
  assert.equal(resolveLessonRef(outline, "lesson-9")?.order, 4, "the slug lesson-9, not a lesson numbered 9");
});

test("an unknown reference finds nothing", () => {
  assert.equal(resolveLessonRef(outline, "nope"), null);
  assert.equal(resolveLessonRef(outline, "99"), null);
  assert.equal(resolveLessonRef(outline, ""), null);
  assert.equal(resolveLessonRef([], "intro"), null);
});
