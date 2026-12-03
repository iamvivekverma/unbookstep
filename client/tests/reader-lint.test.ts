import test from "node:test";
import assert from "node:assert/strict";
import { lintLesson } from "../src/lib/reader/lint";
import { formatDuration, parseDuration, parseYouTubeId } from "../src/lib/youtube";
import { DOCKER_HANDBOOK_LESSONS } from "../src/lib/demo/docker-handbook";

const messages = (md: string, options = {}) => lintLesson(md, options).map((i) => `${i.level}: ${i.message}`);
const has = (md: string, pattern: RegExp, options = {}) => lintLesson(md, options).some((i) => pattern.test(i.message));

test("a good lesson has nothing to fix", () => {
  const good = "## Why\n\nSome plain text that explains the idea.\n\n```bash\nls\n```\n\n![A diagram](/images/a.png)\n";
  assert.deepEqual(messages(good), []);
});

test("the sample handbook lessons pass every check", () => {
  for (const lesson of DOCKER_HANDBOOK_LESSONS) {
    const problems = lintLesson(lesson.notesMarkdown, { title: lesson.title }).filter((i) => i.level !== "tip");
    assert.deepEqual(problems, [], lesson.title);
  }
});

test("an empty written lesson is an error when published and only a note for a draft", () => {
  assert.equal(lintLesson("", { published: true })[0].level, "error");
  assert.equal(lintLesson("  \n ", { published: false })[0].level, "tip");
  assert.deepEqual(lintLesson("", { kind: "video" }), [], "a video needs no text");
});

test("a code block that is never closed is an error with its line number", () => {
  const issues = lintLesson("Intro\n\n```js\nconst a = 1;\n\nMore text");
  const error = issues.find((i) => i.level === "error")!;
  assert.match(error.message, /never closed/);
  assert.equal(error.line, 3);
});

test("a closed code block, a tilde fence and a longer fence holding a shorter one are fine", () => {
  assert.equal(has("```js\nx\n```", /never closed/), false);
  assert.equal(has("~~~js\nx\n~~~", /never closed/), false);
  assert.equal(has("````md\n```js\nx\n```\n````", /never closed/), false);
});

test("a code block without a language is a tip", () => {
  assert.equal(has("```\nx\n```", /no language/), true);
  assert.equal(has("```js\nx\n```", /no language/), false);
});

test("a picture on another website is a warning, because students will not see it", () => {
  assert.equal(has("![Diagram](https://i.imgur.com/a.png)", /another website/), true);
  assert.equal(has("![Diagram](/images/a.png)", /another website/), false);
});

test("an unusable picture address is an error", () => {
  assert.equal(lintLesson("![x](javascript:alert(1))").some((i) => i.level === "error"), true);
  assert.equal(lintLesson("![x](relative.png)").some((i) => i.level === "error"), true);
});

test("a picture without a description is a warning", () => {
  assert.equal(has("![](/images/a.png)", /no description/), true);
  assert.equal(has("![Stages](/images/a.png)", /no description/), false);
});

test("links with no address or a forbidden one are reported", () => {
  assert.equal(has("[click]()", /no address/), true);
  assert.equal(lintLesson("[click](javascript:alert(1))").some((i) => i.level === "error"), true);
  assert.equal(has("[ok](https://example.com)", /not allowed|no address/), false);
});

test("raw HTML is reported, but HTML inside code is fine", () => {
  assert.equal(has("Use <div class=\"a\">this</div> here.", /HTML is not supported/), true);
  assert.equal(has("Use `<div>` here.", /HTML is not supported/), false);
  assert.equal(has("```html\n<div>x</div>\n```", /HTML is not supported/), false);
  assert.equal(has("Press <kbd>Ctrl</kbd>.", /HTML is not supported/), false, "kbd is supported");
});

test("a callout type that does not exist is reported", () => {
  assert.equal(has("> [!NOTES]\n> x", /callout type/), true);
  assert.equal(has("> [!NOTE]\n> x", /callout type/), false);
});

test("a long lesson with no headings gets a tip", () => {
  const long = Array.from({ length: 400 }, (_, i) => `word${i}`).join(" ");
  assert.equal(has(long, /Add some ## headings/), true);
  assert.equal(has(`## Heading\n\n${long}`, /Add some ## headings/), false);
  assert.equal(has("short text", /Add some ## headings/), false);
});

test("a first heading that repeats the title is mentioned, not complained about", () => {
  const issues = lintLesson("# Intro to DNS\n\nText here.", { title: "Intro to DNS" });
  assert.equal(issues.find((i) => /repeats the lesson title/.test(i.message))?.level, "tip");
});

test("a very long paragraph and a very long lesson get a tip", () => {
  assert.equal(has(Array.from({ length: 260 }, () => "word").join(" "), /words long/), true);
  const words = Array.from({ length: 6000 }, () => "word").join(" ").replace(/(word ){60}/g, "$&\n\n");
  assert.equal(has(`## H\n\n${words}`, /minutes to read/), true);
});

test("problems come first: errors, then warnings, then tips", () => {
  const md = "```\nunclosed\n![](https://x.com/a.png)";
  const levels = lintLesson(md).map((i) => i.level);
  assert.deepEqual([...levels].sort((a, b) => ({ error: 0, warning: 1, tip: 2 })[a] - ({ error: 0, warning: 1, tip: 2 })[b]), levels);
});

test("odd text never throws", () => {
  for (const odd of ["", "```", "[", "![", "<<<", "> [!", "|||", "\u0000", "a".repeat(100000)]) assert.doesNotThrow(() => lintLesson(odd));
});

/* YouTube and durations ---------------------------------------------------- */

test("parseYouTubeId accepts the id and the usual links", () => {
  const id = "dQw4w9WgXcQ";
  for (const ok of [id, ` ${id} `, `https://www.youtube.com/watch?v=${id}&t=9s`, `https://youtu.be/${id}?si=x`, `https://m.youtube.com/watch?v=${id}`, `https://www.youtube.com/embed/${id}`, `https://www.youtube.com/shorts/${id}`, `youtu.be/${id}`]) {
    assert.equal(parseYouTubeId(ok), id, ok);
  }
  for (const bad of ["", "written", "https://example.com/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/playlist?list=PL1", "javascript:alert(1)", null, undefined]) {
    assert.equal(parseYouTubeId(bad as string), null, String(bad));
  }
});

test("durations are read the way people type them", () => {
  assert.equal(parseDuration("90"), 90);
  assert.equal(parseDuration("1:30"), 90);
  assert.equal(parseDuration("12:05"), 725);
  assert.equal(parseDuration("1:02:03"), 3723);
  assert.equal(parseDuration(""), null);
  assert.equal(parseDuration("  "), null);
  for (const bad of ["abc", "1:75", "1:2:3:4", "-5", "1.5", "1:"]) assert.equal(parseDuration(bad), undefined, bad);
});

test("durations are shown the way people read them", () => {
  assert.equal(formatDuration(90), "1:30");
  assert.equal(formatDuration(725), "12:05");
  assert.equal(formatDuration(3723), "1:02:03");
  assert.equal(formatDuration(0), "0:00");
  assert.equal(formatDuration(null), "");
  assert.equal(formatDuration(parseDuration("1:02:03")), "1:02:03");
});
