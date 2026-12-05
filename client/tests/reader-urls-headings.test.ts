import test from "node:test";
import assert from "node:assert/strict";
import { classifyImage, classifyLink, courseHref, lessonHref, openLessonHref, videoLessonHref } from "../src/lib/reader/urls";
import { firstParagraphText, headingSlug, prepareArticle, repeatsTitle } from "../src/lib/reader/headings";
import { parseMarkdown } from "../src/lib/reader/markdown";

/* Links --------------------------------------------------------------- */

test("ordinary links are classified", () => {
  assert.deepEqual(classifyLink("https://example.com/a"), { kind: "external", href: "https://example.com/a" });
  assert.deepEqual(classifyLink("http://example.com"), { kind: "external", href: "http://example.com" });
  assert.deepEqual(classifyLink("/courses/docker"), { kind: "internal", href: "/courses/docker" });
  assert.deepEqual(classifyLink("#why-one-stage"), { kind: "anchor", href: "#why-one-stage" });
  assert.deepEqual(classifyLink("mailto:team@example.com"), { kind: "mail", href: "mailto:team@example.com" });
  assert.deepEqual(classifyLink("tel:+911234567890"), { kind: "mail", href: "tel:+911234567890" });
  assert.deepEqual(classifyLink("../next-lesson"), { kind: "internal", href: "../next-lesson" });
  assert.deepEqual(classifyLink("  /spaces  "), { kind: "internal", href: "/spaces" });
});

test("a link that could run script or leave the site by a trick is refused", () => {
  for (const bad of [
    "javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\tscript:alert(1)", "java\nscript:alert(1)", " \u0001javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>", "vbscript:msgbox(1)", "file:///etc/passwd", "blob:https://x/y", "ftp://example.com",
    "//evil.example", "/\\evil.example", "\\\\evil.example", "/\t/evil.example", "",
  ]) {
    assert.equal(classifyLink(bad), null, JSON.stringify(bad));
  }
});

/* Images -------------------------------------------------------------- */

test("images from this site and embedded images are shown", () => {
  assert.deepEqual(classifyImage("/images/diagram.png"), { kind: "local", src: "/images/diagram.png" });
  assert.equal(classifyImage("data:image/png;base64,iVBORw0KGgo=").kind, "local");
  assert.equal(classifyImage("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=").kind, "local");
});

test("an image on another website is not loaded", () => {
  assert.deepEqual(classifyImage("https://i.imgur.com/a.png"), { kind: "external", src: "https://i.imgur.com/a.png" });
  assert.equal(classifyImage("http://example.com/a.png").kind, "external");
  assert.equal(classifyImage("https://evil.example/api/v1/media/images/507f1f77bcf86cd799439011").kind, "external");
});

test("uploaded studio media images on our API base or rewritten relative path are shown", () => {
  assert.deepEqual(
    classifyImage("http://localhost:5001/api/v1/media/images/507f1f77bcf86cd799439011"),
    { kind: "local", src: "http://localhost:5001/api/v1/media/images/507f1f77bcf86cd799439011" }
  );
  assert.deepEqual(
    classifyImage("/media/images/507f1f77bcf86cd799439011"),
    { kind: "local", src: "/media/images/507f1f77bcf86cd799439011" }
  );
});

test("an image address that is not safe is refused", () => {
  for (const bad of ["javascript:alert(1)", "data:text/html;base64,PHNjcmlwdD4=", "data:image/png,not-base64", "//evil.example/a.png", "/\\evil.example/a.png", "relative/path.png", "", "ftp://x/a.png"]) {
    assert.equal(classifyImage(bad).kind, "blocked", JSON.stringify(bad));
  }
});

/* Addresses ------------------------------------------------------------ */

test("the reader's addresses", () => {
  assert.equal(courseHref("docker"), "/courses/docker");
  assert.equal(lessonHref("docker", "multi-stage-builds"), "/courses/docker/multi-stage-builds");
  assert.equal(videoLessonHref("mern", 3), "/courses/mern?lesson=3");
  assert.equal(openLessonHref({ slug: "docker", format: "written" }, { slug: "intro", order: 1 }), "/courses/docker/intro");
  assert.equal(openLessonHref({ slug: "mern", format: "both" }, { slug: "intro", order: 4 }), "/courses/mern?lesson=4");
  assert.equal(openLessonHref({ slug: "mern", format: null }, { slug: "intro", order: 2 }), "/courses/mern?lesson=2");
  assert.equal(lessonHref("a b", "c/d"), "/courses/a%20b/c%2Fd", "nothing in a slug can add a path segment");
});

/* Headings ------------------------------------------------------------- */

test("heading ids keep the words of every language", () => {
  assert.equal(headingSlug("Why one stage is not enough?"), "why-one-stage-is-not-enough");
  assert.equal(headingSlug("C++ & C#: a  comparison"), "c-c-a-comparison");
  assert.equal(headingSlug("डॉकर क्या है?"), "डॉकर-क्या-है");
  assert.equal(headingSlug("???"), "section");
  assert.ok(headingSlug("x".repeat(300)).length <= 80);
});

test("a first heading that repeats the lesson title is dropped", () => {
  const body = parseMarkdown("# Chapter 1: Multi-stage Production Dockerfiles\n\nIntro text.\n\n## Why\n\nBecause.");
  const { blocks, toc } = prepareArticle(body, { title: "Chapter 1 — Multi-stage Production Dockerfiles" });
  assert.equal(blocks[0].type, "paragraph", "the repeated title is gone");
  assert.deepEqual(toc, [{ id: "why", text: "Why", level: 2 }]);
});

test("a first heading that is something else is kept", () => {
  const body = parseMarkdown("# Welcome to the course\n\nText.");
  const { blocks, toc } = prepareArticle(body, { title: "Installing Docker" });
  assert.equal(blocks[0].type, "heading");
  assert.equal(toc.length, 1);
  assert.equal(toc[0].level, 2, "the page title is the h1, so this becomes h2");
});

test("repeatsTitle", () => {
  assert.equal(repeatsTitle("Intro to DNS", "intro to dns"), true);
  assert.equal(repeatsTitle("Chapter 2: Networking", "Chapter 2 — Networking"), true);
  assert.equal(repeatsTitle("Summary", "Installing Docker"), false);
  assert.equal(repeatsTitle("", "x"), false);
  assert.equal(repeatsTitle("Docker", "Docker Compose in production"), false, "one word in common is not a repeat");
});

test("heading levels are tidied: the top level is h2 and a level never skips a step", () => {
  const body = parseMarkdown("### Start\n\n#### Detail\n\n###### Deep\n\n### Next\n\n##### Odd");
  const levels = prepareArticle(body).blocks.filter((b) => b.type === "heading").map((b) => (b as { level: number }).level);
  assert.deepEqual(levels, [2, 3, 4, 2, 3]);
});

test("a document that starts deeper than it ends is still tidy", () => {
  const levels = prepareArticle(parseMarkdown("### A\n\n## B\n\n### C")).blocks.filter((b) => b.type === "heading").map((b) => (b as { level: number }).level);
  assert.deepEqual(levels, [2, 2, 3]);
});

test("every heading gets a unique id, and the contents list shows h2 and h3 only", () => {
  const { blocks, toc } = prepareArticle(parseMarkdown("## Setup\n\n### Install\n\n#### Detail\n\n## Setup\n\n### Install"));
  const ids = blocks.filter((b) => b.type === "heading").map((b) => (b as { id: string }).id);
  assert.deepEqual(ids, ["setup", "install", "detail", "setup-2", "install-2"]);
  assert.deepEqual(toc.map((t) => [t.id, t.level]), [["setup", 2], ["install", 3], ["setup-2", 2], ["install-2", 3]]);
});

test("a lesson with no headings has an empty contents list", () => {
  assert.deepEqual(prepareArticle(parseMarkdown("Just text.")).toc, []);
  assert.deepEqual(prepareArticle([]).toc, []);
});

test("headings inside quotes and callouts are not part of the outline", () => {
  const { toc } = prepareArticle(parseMarkdown("> ## Quoted\n\n## Real"));
  assert.deepEqual(toc.map((t) => t.text), ["Real"]);
});

test("firstParagraphText gives a short plain description", () => {
  const blocks = parseMarkdown("## H\n\nShort.\n\nThis is the first real paragraph with **bold** words and `code` in it, long enough to count.");
  assert.equal(firstParagraphText(blocks), "This is the first real paragraph with bold words and code in it, long enough to count.");
  assert.ok(firstParagraphText(parseMarkdown("word ".repeat(100)), 50).endsWith("…"));
  assert.equal(firstParagraphText([]), "");
});
