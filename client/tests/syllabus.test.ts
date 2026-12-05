import test from "node:test";
import assert from "node:assert/strict";
import { SYLLABUS_TEMPLATE, parseSyllabus, readLessonTags } from "../src/lib/syllabus";
import { addTopic, analyzeSyllabus, buildFromLessons, fillInOrder, formatLessonTags, setTopicLessons, suggestByTitle, type LessonRef } from "../src/lib/syllabusTools";

const lessons = (titles: string[]): LessonRef[] => titles.map((title, i) => ({ order: i + 1, title }));
const topics = (md: string) => parseSyllabus(md).modules.flatMap((m) => m.topics);

/* ==================================================================== */
/* Reading lesson links                                                  */
/* ==================================================================== */

test("a topic can link to one lesson, several, or a run", () => {
  assert.deepEqual(readLessonTags("Closures [v3]"), [3]);
  assert.deepEqual(readLessonTags("Closures [v3] [v4]"), [3, 4]);
  assert.deepEqual(readLessonTags("Closures [v3-5]"), [3, 4, 5]);
  assert.deepEqual(readLessonTags("Closures [v3-v5]"), [3, 4, 5]);
  assert.deepEqual(readLessonTags("Closures [v5] [v3] [v3]"), [3, 5], "ascending, no repeats");
  assert.deepEqual(readLessonTags("No link here"), []);
});

test("a backwards or absurd range is not expanded into a flood of lessons", () => {
  assert.deepEqual(readLessonTags("X [v5-2]"), [5]);
  assert.deepEqual(readLessonTags("X [v1-999]"), [1]);
});

test("the parser exposes every lesson, the first one for older code, and strips the tags from the text", () => {
  const [t] = topics("## M\n- Closures and scope [v3] [v4]");
  assert.equal(t.text, "Closures and scope");
  assert.deepEqual(t.lessons, [3, 4]);
  assert.equal(t.lesson, 3);
  assert.deepEqual(topics("## M\n- Reading only")[0].lessons, []);
  assert.equal(topics("## M\n- Reading only")[0].lesson, null);
});

test("old syntax keeps working: checkbox bullets, star bullets, and projects with links", () => {
  const t = topics("## M\n- [ ] Plain [v1]\n* Star bullet\n- Project: Build a thing [v9]");
  assert.deepEqual(t.map((x) => x.text), ["Plain", "Star bullet", "Build a thing"]);
  assert.equal(t[2].isProject, true);
  assert.deepEqual(t[2].lessons, [9]);
});

test("a topic's key never depends on its lesson links, so re-pointing a topic cannot wipe students' saved ticks", () => {
  const keyWith = (line: string) => topics(`## Module one\n${line}`)[0].key;
  const base = keyWith("- Closures and scope");
  assert.equal(keyWith("- Closures and scope [v3]"), base);
  assert.equal(keyWith("- Closures and scope [v7]"), base);
  assert.equal(keyWith("- Closures and scope [v3] [v4]"), base);
  assert.equal(keyWith("- Closures and scope [v3-5]"), base);
});

test("topics and modules know which line of the text they are on", () => {
  const md = "# Title\nIntro\n\n## One\n> 1 week\n- A [v1]\n\n- B\n\n## Two\n- C";
  const syl = parseSyllabus(md);
  const rows = md.split("\n");
  for (const t of syl.modules.flatMap((m) => m.topics)) assert.ok(rows[t.line].includes(t.text), `${t.text} is on line ${t.line}`);
  assert.equal(rows[syl.modules[0].line], "## One");
  assert.equal(rows[syl.modules[0].endLine], "- B", "a module ends at its last real line, not at blank space");
  assert.equal(rows[syl.modules[1].line], "## Two");
});

test("the built-in template teaches the right thing: topics link to the lessons they sound like", () => {
  const t = topics(SYLLABUS_TEMPLATE);
  assert.deepEqual(t[0].lessons, [1]);
  assert.deepEqual(t[1].lessons, [2]);
  assert.deepEqual(t[2].lessons, [3, 4], "and one topic can take two sessions");
  assert.ok(t.some((x) => x.isProject));
});

/* ==================================================================== */
/* Checking the syllabus against the lessons                             */
/* ==================================================================== */

const eight = lessons(["Intro", "Setup", "State", "Props", "Effects", "Lists", "Routing", "Deploy"]);

test("a syllabus that lines up is reported as fine", () => {
  const md = "## A\n- Intro [v1]\n- Setup [v2]\n- State [v3-4]\n## B\n- Effects [v5]\n- Lists [v6]\n- Routing [v7]\n- Deploy [v8]\n- Project: Ship it";
  const a = analyzeSyllabus(parseSyllabus(md), eight);
  assert.equal(a.ok, true);
  assert.equal(a.placed, 8);
  assert.deepEqual(a.unplaced, []);
});

test("it names the lessons nobody placed", () => {
  const a = analyzeSyllabus(parseSyllabus("## A\n- Intro [v1]\n- Setup [v2]"), eight);
  assert.equal(a.placed, 2);
  assert.deepEqual(a.unplaced.map((l) => l.order), [3, 4, 5, 6, 7, 8]);
  const issue = a.issues.find((i) => i.id === "unplaced")!;
  assert.equal(issue.level, "warning");
  assert.match(issue.message, /6 lessons are not in the syllabus yet: 3, 4, 5 and 3 more/);
  assert.equal(a.ok, false);
});

test("a link to a lesson that does not exist is an error with a one-click fix", () => {
  const md = "## A\n- Intro [v1]\n- Ghost topic [v12]";
  const a = analyzeSyllabus(parseSyllabus(md), eight);
  const err = a.issues.find((i) => i.level === "error")!;
  assert.match(err.message, /“Ghost topic” points to lesson 12/);
  assert.match(err.message, /lessons 1 to 8/);
  assert.deepEqual(err.fix, { label: "Remove this link", line: 2, remove: 12 });
  const fixed = setTopicLessons(md, err.fix!.line, topics(md)[1].lessons.filter((n) => n !== err.fix!.remove));
  assert.equal(fixed.split("\n")[2], "- Ghost topic");
});

test("two topics sharing a lesson is flagged gently, not forbidden", () => {
  const a = analyzeSyllabus(parseSyllabus("## A\n- First [v1]\n- Second [v1]"), lessons(["Only"]));
  const shared = a.issues.find((i) => i.id === "shared-1")!;
  assert.equal(shared.level, "warning");
  assert.match(shared.message, /Lesson 1 is used by 2 topics/);
});

test("lessons that run backwards through the syllabus are called out", () => {
  const a = analyzeSyllabus(parseSyllabus("## A\n- Late [v5]\n- Early [v2]"), eight);
  const issue = a.issues.find((i) => i.id === "order")!;
  assert.match(issue.message, /“Early” \(lesson 2\) comes after “Late” \(lesson 5\)/);
});

test("a module with no topics, and topics with no lesson, are mentioned appropriately", () => {
  const a = analyzeSyllabus(parseSyllabus("## Empty\n## Full\n- Reading\n- Project: Build\n- Intro [v1]"), lessons(["Intro"]));
  assert.ok(a.issues.some((i) => i.level === "warning" && /“Empty” has no topics/.test(i.message)));
  const info = a.issues.find((i) => i.id === "no-lesson")!;
  assert.equal(info.level, "info");
  assert.match(info.message, /1 topic has no lesson/, "projects do not count as missing a lesson");
});

test("a course with no lessons does not claim every link is broken in a confusing way", () => {
  const a = analyzeSyllabus(parseSyllabus("## A\n- Intro [v1]"), []);
  assert.match(a.issues[0].message, /no lessons yet/);
});

/* ==================================================================== */
/* Editing one line                                                      */
/* ==================================================================== */

test("tags are written tidily, with runs collapsed", () => {
  assert.equal(formatLessonTags([3]), "[v3]");
  assert.equal(formatLessonTags([4, 3]), "[v3] [v4]");
  assert.equal(formatLessonTags([3, 4, 5]), "[v3-5]");
  assert.equal(formatLessonTags([1, 2, 3, 4, 7, 9, 10]), "[v1-4] [v7] [v9] [v10]");
  assert.equal(formatLessonTags([]), "");
  assert.equal(formatLessonTags([2, 2, 2, 0, -1]), "[v2]");
});

test("changing a topic's lessons rewrites only that line and keeps its saved progress key", () => {
  const md = "# T\n## Module\n> 1 week\n- [ ] Closures [v3]\n- Other [v9]\n- Last";
  const before = topics(md);
  const out = setTopicLessons(md, 3, [4, 5, 6]);
  const a = md.split("\n"), b = out.split("\n");
  assert.equal(b[3], "- [ ] Closures [v4-6]");
  assert.deepEqual(b.filter((_, i) => i !== 3), a.filter((_, i) => i !== 3), "every other line is untouched");
  assert.equal(topics(out)[0].key, before[0].key);
  assert.deepEqual(topics(out)[0].lessons, [4, 5, 6]);
  assert.equal(setTopicLessons(out, 3, []).split("\n")[3], "- [ ] Closures", "clearing removes the link");
});

test("editing is safe on lines that are not topics, bad line numbers, and Windows line endings", () => {
  const md = "## Module\nSummary text\n- Topic";
  assert.equal(setTopicLessons(md, 1, [1]), md, "a summary line is not a topic");
  assert.equal(setTopicLessons(md, 99, [1]), md);
  assert.equal(setTopicLessons("## M\r\n- Topic\r\n", 1, [2]), "## M\n- Topic [v2]\n");
});

test("new topics go at the end of the right module", () => {
  const md = "## One\n- A [v1]\n\n## Two\n- B [v2]\n";
  const out = addTopic(md, 0, "Brand new", [3]);
  assert.deepEqual(topics(out).map((t) => t.text), ["A", "Brand new", "B"]);
  assert.deepEqual(topics(out)[1].lessons, [3]);
  assert.deepEqual(topics(addTopic(md, 99, "Goes last"))[2].text, "Goes last", "out-of-range module means the last one");
});

test("adding a topic to an empty syllabus starts a module, and the text is cleaned", () => {
  const out = addTopic("", 0, "  Intro \n [v9] to React  ", [1]);
  assert.deepEqual(topics(out).map((t) => [t.text, t.lessons]), [["Intro to React", [1]]]);
  assert.equal(addTopic("## A\n- x", 0, "   "), "## A\n- x");
});

/* ==================================================================== */
/* The tedious helpers                                                   */
/* ==================================================================== */

test("fill-in-order pairs unused lessons with topics that have none, skipping projects", () => {
  const md = "## A\n- One [v1]\n- Two\n- Project: Build\n- Three\n- Four";
  const r = fillInOrder(md, lessons(["a", "b", "c", "d", "e"]));
  assert.equal(r.assigned, 3);
  assert.deepEqual(topics(r.md).map((t) => t.lessons), [[1], [2], [], [3], [4]]);
  assert.equal(r.lessonsLeft, 1, "lesson 5 is left over");
  assert.equal(r.topicsLeft, 0);
  assert.equal(fillInOrder(r.md, lessons(["a", "b", "c", "d", "e"])).assigned, 0, "running it again changes nothing more than it should");
});

test("title matching proposes sensible pairs, uses each lesson once, and ignores what is already linked", () => {
  const md = "## A\n- Understanding state in React\n- Passing props to children\n- Project: Build a todo app\n- Deploying your app [v8]\n- Something unrelated entirely";
  const ls = lessons(["Intro", "Setup", "React state explained", "Props and children", "Effects", "Lists", "Routing", "Deploy"]);
  const s = suggestByTitle(parseSyllabus(md), ls);
  assert.deepEqual(s.map((x) => [x.topic, x.order]), [["Understanding state in React", 3], ["Passing props to children", 4]]);
  assert.ok(s.every((x) => x.score >= 0.4));
});

test("title matching never assigns one lesson to two topics", () => {
  const md = "## A\n- React state\n- State in React";
  const s = suggestByTitle(parseSyllabus(md), lessons(["React state"]));
  assert.equal(s.length, 1);
});

test("building from lessons links everything correctly and passes its own check", () => {
  const ls = lessons(Array.from({ length: 12 }, (_, i) => `Lesson topic ${i + 1}`));
  const md = buildFromLessons(ls, { title: "My Course", perModule: 5 });
  const syl = parseSyllabus(md);
  assert.equal(syl.modules.length, 3);
  assert.deepEqual(syl.modules.map((m) => m.topics.length), [4, 4, 4], "spread evenly, not 5, 5, 2");
  assert.deepEqual(syl.modules.flatMap((m) => m.topics.flatMap((t) => t.lessons)), ls.map((l) => l.order));
  assert.equal(analyzeSyllabus(syl, ls).ok, true);
  assert.equal(buildFromLessons([], {}).includes("## Module 1"), true, "an empty course still gives a usable start");
});

test("Hindi / Devanagari syllabus topics get distinct content-stable keys instead of positional item-N collisions", () => {
  const md = "## डॉकर परिचय\n- डॉकर क्या है [v1]\n- कंटेनर नेटवर्क [v2]\n";
  const a = topics(md);
  assert.notEqual(a[0].key, a[1].key);
  assert.equal(a[0].key.startsWith("m-t-"), true);
  const reordered = "## डॉकर परिचय\n- कंटेनर नेटवर्क [v1]\n- डॉकर क्या है [v2]\n";
  const b = topics(reordered);
  assert.equal(b[0].key, a[1].key, "moving कंटेनर नेटवर्क preserves its progress key");
  assert.equal(b[1].key, a[0].key, "moving डॉकर क्या है preserves its progress key");
});

test("analyzeSyllabus warns when a topic links to a draft lesson", () => {
  const syl = parseSyllabus("## A\n- Topic [v1]");
  const report = analyzeSyllabus(syl, [{ order: 1, title: "Intro", isPublished: false }]);
  assert.equal(report.ok, false);
  assert.match(report.issues[0].message, /still a draft/);
});
