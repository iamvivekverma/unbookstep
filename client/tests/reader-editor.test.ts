import test from "node:test";
import assert from "node:assert/strict";
import { continueList, insertBlock, insertCallout, insertCodeBlock, insertImage, insertLink, insertTable, toggleLinePrefix, wrapSelection, type EditorState } from "../src/lib/reader/editor-commands";

/** "he[llo] world" -> the text with the brackets taken out and the selection where they were. */
function at(marked: string): EditorState {
  const start = marked.indexOf("[");
  const end = marked.indexOf("]") - 1;
  return { value: marked.replace("[", "").replace("]", ""), start, end };
}
/** The reverse, to compare results. */
const show = (e: { value: string; start: number; end: number }) => `${e.value.slice(0, e.start)}[${e.value.slice(e.start, e.end)}]${e.value.slice(e.end)}`;

/* Wrapping ------------------------------------------------------------ */

test("bold wraps the selection and keeps it selected", () => {
  assert.equal(show(wrapSelection(at("make [this] bold"), "**")), "make **[this]** bold");
});

test("bold with nothing selected inserts a placeholder that is selected", () => {
  assert.equal(show(wrapSelection(at("a [] b"), "**", "**", "bold text")), "a **[bold text]** b");
});

test("pressing bold again removes it, whether the marks are inside or outside the selection", () => {
  assert.equal(show(wrapSelection(at("make **[this]** bold"), "**")), "make [this] bold");
  assert.equal(show(wrapSelection(at("make [**this**] bold"), "**")), "make [this] bold");
});

test("inline code and italic", () => {
  assert.equal(show(wrapSelection(at("run [ls]"), "`")), "run `[ls]`");
  assert.equal(show(wrapSelection(at("an [idea]"), "*")), "an *[idea]*");
});

/* Line prefixes -------------------------------------------------------- */

test("a heading is added to the line the cursor is on", () => {
  assert.equal(show(toggleLinePrefix(at("Intro\nTi[]tle\nmore"), "h2")), "Intro\n## Ti[]tle\nmore");
});

test("pressing it again removes it", () => {
  assert.equal(toggleLinePrefix(at("## Title[]"), "h2").value, "Title");
});

test("switching heading level replaces the old marker", () => {
  assert.equal(toggleLinePrefix({ value: "## Title", start: 0, end: 0 }, "h3").value, "### Title");
});

test("bullets and numbers apply to every selected line", () => {
  const sel = at("[one\ntwo\nthree]");
  assert.equal(toggleLinePrefix(sel, "bullets").value, "- one\n- two\n- three");
  assert.equal(toggleLinePrefix(sel, "numbered").value, "1. one\n2. two\n3. three");
  assert.equal(toggleLinePrefix(sel, "tasks").value, "- [ ] one\n- [ ] two\n- [ ] three");
  assert.equal(toggleLinePrefix(sel, "quote").value, "> one\n> two\n> three");
});

test("a list can be turned into a different kind of list", () => {
  assert.equal(toggleLinePrefix(at("[- a\n- b]"), "numbered").value, "1. a\n2. b");
  assert.equal(toggleLinePrefix(at("[1. a\n2. b]"), "bullets").value, "- a\n- b");
});

test("removing task boxes, and turning a task into a plain bullet", () => {
  const tasks = "- [ ] a\n- [x] b";
  assert.equal(toggleLinePrefix({ value: tasks, start: 0, end: tasks.length }, "tasks").value, "a\nb");
  assert.equal(toggleLinePrefix({ value: "- [ ] a", start: 0, end: 7 }, "bullets").value, "- a", "a task becomes a plain bullet");
});

test("blank lines in the selection are left alone", () => {
  assert.equal(toggleLinePrefix(at("[a\n\nb]"), "bullets").value, "- a\n\n- b");
});

test("a selection that ends at the start of the next line does not touch that line", () => {
  const value = "one\ntwo\nthree";
  const edit = toggleLinePrefix({ value, start: 0, end: 4 }, "bullets");
  assert.equal(edit.value, "- one\ntwo\nthree");
});

/* Blocks ---------------------------------------------------------------- */

test("a block gets a blank line before and after", () => {
  const edit = insertBlock({ value: "before\nafter", start: 7, end: 7 }, "---");
  assert.equal(edit.value, "before\n\n---\n\nafter");
});

test("a block inserted into empty text has no extra blank lines", () => {
  assert.equal(insertBlock({ value: "", start: 0, end: 0 }, "---").value, "---\n");
});

test("a block after a paragraph is separated from it", () => {
  const edit = insertBlock({ value: "Paragraph", start: 9, end: 9 }, "---");
  assert.equal(edit.value, "Paragraph\n\n---\n");
});

test("a code block with nothing selected selects the placeholder", () => {
  const edit = insertCodeBlock({ value: "", start: 0, end: 0 }, "js");
  assert.equal(edit.value, "```js\nyour code here\n```\n");
  assert.equal(edit.value.slice(edit.start, edit.end), "your code here");
});

test("a code block around the selected text", () => {
  const edit = insertCodeBlock(at("Run:\n[npm install]\n"), "bash");
  assert.ok(edit.value.includes("```bash\nnpm install\n```"));
});

test("a callout wraps the selection, or offers a sentence to replace", () => {
  assert.ok(insertCallout(at("[Careful here]"), "warning").value.startsWith("> [!WARNING]\n> Careful here"));
  const empty = insertCallout({ value: "", start: 0, end: 0 }, "tip");
  assert.equal(empty.value, "> [!TIP]\n> Write the message here.\n");
  assert.equal(empty.value.slice(empty.start, empty.end), "Write the message here.");
  assert.ok(insertCallout(at("[a\nb]"), "note").value.startsWith("> [!NOTE]\n> a\n> b"));
});

test("a table", () => {
  const edit = insertTable({ value: "", start: 0, end: 0 });
  assert.ok(edit.value.startsWith("| Column | Column | Column |\n| :--- |"));
  assert.equal(edit.value.slice(edit.start, edit.end), "Column");
});

/* Links and images ------------------------------------------------------ */

test("a link around the selection leaves the address ready to type", () => {
  const edit = insertLink(at("see [the docs] now"));
  assert.equal(edit.value, "see [the docs](https://) now");
  assert.equal(edit.value.slice(edit.start, edit.end), "https://");
});

test("pasting an address and pressing link makes it the target", () => {
  const edit = insertLink(at("[https://example.com/a]"));
  assert.equal(edit.value, "[link text](https://example.com/a)");
  assert.equal(edit.value.slice(edit.start, edit.end), "link text");
});

test("a link with nothing selected", () => {
  const edit = insertLink({ value: "", start: 0, end: 0 });
  assert.equal(edit.value, "[link text](https://)");
});

test("an image leaves the path selected", () => {
  const edit = insertImage(at("[A diagram]"));
  assert.equal(edit.value, "![A diagram](/images/)");
  assert.equal(edit.value.slice(edit.start, edit.end), "/images/");
});

/* Enter in a list --------------------------------------------------------- */

test("Enter at the end of a list item starts the next item", () => {
  assert.equal(continueList({ value: "- one", start: 5, end: 5 })!.value, "- one\n- ");
  assert.equal(continueList({ value: "3. three", start: 8, end: 8 })!.value, "3. three\n4. ");
  assert.equal(continueList({ value: "- [x] done", start: 10, end: 10 })!.value, "- [x] done\n- [ ] ");
  assert.equal(continueList({ value: "  - nested", start: 10, end: 10 })!.value, "  - nested\n  - ");
});

test("Enter on an empty list item ends the list", () => {
  assert.equal(continueList({ value: "- one\n- ", start: 8, end: 8 })!.value, "- one\n");
});

test("Enter elsewhere is left to the browser", () => {
  assert.equal(continueList({ value: "- one", start: 3, end: 3 }), null, "cursor in the middle of the item");
  assert.equal(continueList({ value: "plain text", start: 10, end: 10 }), null);
  assert.equal(continueList({ value: "- one", start: 0, end: 5 }), null, "something is selected");
});
