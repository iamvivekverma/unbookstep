import test from "node:test";
import assert from "node:assert/strict";
import { inlineToText, parseInline, parseMarkdown, type Block, type Inline } from "../src/lib/reader/markdown";

const text = (value: string): Inline => ({ type: "text", value });
const blocks = (md: string) => parseMarkdown(md);
const only = <T extends Block["type"]>(md: string, type: T) => {
  const found = blocks(md);
  assert.equal(found.length, 1, `expected one block, got ${found.map((b) => b.type).join(", ")}`);
  assert.equal(found[0].type, type);
  return found[0] as Extract<Block, { type: T }>;
};

/* Inline -------------------------------------------------------------- */

test("plain text, emphasis and code", () => {
  assert.deepEqual(parseInline("hello"), [text("hello")]);
  assert.deepEqual(parseInline("a **bold** and *italic* and `code`"), [
    text("a "), { type: "strong", children: [text("bold")] }, text(" and "), { type: "em", children: [text("italic")] }, text(" and "), { type: "code", value: "code" },
  ]);
  assert.deepEqual(parseInline("__bold__ and _italic_"), [{ type: "strong", children: [text("bold")] }, text(" and "), { type: "em", children: [text("italic")] }]);
  assert.deepEqual(parseInline("~~gone~~"), [{ type: "del", children: [text("gone")] }]);
  assert.deepEqual(parseInline("***both***"), [{ type: "strong", children: [{ type: "em", children: [text("both")] }] }]);
});

test("emphasis does not trigger inside words or around spaces", () => {
  assert.deepEqual(parseInline("snake_case_name stays"), [text("snake_case_name stays")]);
  assert.deepEqual(parseInline("2 * 3 * 4"), [text("2 * 3 * 4")]);
  assert.deepEqual(parseInline("a * b"), [text("a * b")]);
  assert.deepEqual(parseInline("**unclosed"), [text("**unclosed")]);
});

test("a star inside code does not close bold", () => {
  assert.deepEqual(parseInline("**use `a*b` here**"), [{ type: "strong", children: [text("use "), { type: "code", value: "a*b" }, text(" here")] }]);
});

test("code spans keep their content as it is", () => {
  assert.deepEqual(parseInline("`<b>not bold</b>`"), [{ type: "code", value: "<b>not bold</b>" }]);
  assert.deepEqual(parseInline("`` a ` b ``"), [{ type: "code", value: "a ` b" }]);
  assert.deepEqual(parseInline("an `unclosed span"), [text("an `unclosed span")]);
});

test("backslash escapes", () => {
  assert.deepEqual(parseInline("\\*not italic\\*"), [text("*not italic*")]);
  assert.deepEqual(parseInline("a \\n b"), [text("a \\n b")], "a backslash before an ordinary letter stays");
});

test("links, with titles, nested formatting and parentheses in the address", () => {
  assert.deepEqual(parseInline("[Docs](https://example.com/docs)"), [{ type: "link", href: "https://example.com/docs", title: undefined, children: [text("Docs")] }]);
  assert.deepEqual(parseInline('[a](/x "The title")'), [{ type: "link", href: "/x", title: "The title", children: [text("a")] }]);
  assert.deepEqual(parseInline("[**bold** link](/x)"), [{ type: "link", href: "/x", title: undefined, children: [{ type: "strong", children: [text("bold")] }, text(" link")] }]);
  assert.deepEqual(parseInline("[wiki](https://en.wikipedia.org/wiki/Docker_(software))"), [{ type: "link", href: "https://en.wikipedia.org/wiki/Docker_(software)", title: undefined, children: [text("wiki")] }]);
  assert.deepEqual(parseInline("[broken](no close"), [text("[broken](no close")]);
});

test("images", () => {
  assert.deepEqual(parseInline("![A diagram](/img/a.png)"), [{ type: "image", src: "/img/a.png", alt: "A diagram", title: undefined }]);
  assert.deepEqual(parseInline('![x](/a.png "Caption here")'), [{ type: "image", src: "/a.png", alt: "x", title: "Caption here" }]);
});

test("bare addresses become links without swallowing the full stop", () => {
  assert.deepEqual(parseInline("see https://example.com/a."), [text("see "), { type: "link", href: "https://example.com/a", children: [text("https://example.com/a")] }, text(".")]);
  assert.deepEqual(parseInline("(https://example.com/a)"), [text("("), { type: "link", href: "https://example.com/a", children: [text("https://example.com/a")] }, text(")")]);
  assert.deepEqual(parseInline("<https://example.com>"), [{ type: "link", href: "https://example.com", children: [text("https://example.com")] }]);
});

test("keyboard keys and line breaks", () => {
  assert.deepEqual(parseInline("press <kbd>Ctrl</kbd>+<kbd>C</kbd>"), [text("press "), { type: "kbd", value: "Ctrl" }, text("+"), { type: "kbd", value: "C" }]);
  assert.deepEqual(parseInline("one  \ntwo"), [text("one"), { type: "break" }, text("two")]);
  assert.deepEqual(parseInline("one\\\ntwo"), [text("one"), { type: "break" }, text("two")]);
  assert.deepEqual(parseInline("one\ntwo"), [text("one two")], "a single newline is a space");
});

test("raw HTML is never interpreted, it is shown as text", () => {
  assert.deepEqual(parseInline("<script>alert(1)</script>"), [text("<script>alert(1)</script>")]);
  assert.deepEqual(parseInline('<img src=x onerror="alert(1)">'), [text('<img src=x onerror="alert(1)">')]);
  assert.deepEqual(parseInline("<b>bold</b>"), [text("<b>bold</b>")]);
});

test("inlineToText gives the words, without the marks", () => {
  assert.equal(inlineToText(parseInline("The **bold** `code` [link](/x) ![alt](/i.png)")), "The bold code link alt");
});

/* Blocks -------------------------------------------------------------- */

test("headings", () => {
  const h = only("## A **bold** heading ##", "heading");
  assert.equal(h.level, 2);
  assert.equal(h.text, "A bold heading");
  assert.equal(only("###### Six", "heading").level, 6);
  assert.equal(blocks("####### seven").length, 1);
  assert.equal(blocks("####### seven")[0].type, "paragraph");
  assert.equal(blocks("#nospace")[0].type, "paragraph");
});

test("paragraphs end at a blank line, and a list or fence can interrupt one", () => {
  assert.equal(blocks("one\n\ntwo").length, 2);
  const mixed = blocks("Steps:\n- a\n- b");
  assert.deepEqual(mixed.map((b) => b.type), ["paragraph", "list"]);
  const withFence = blocks("Run it:\n```sh\nls\n```\nDone");
  assert.deepEqual(withFence.map((b) => b.type), ["paragraph", "code", "paragraph"]);
});

test("code fences: language, title, highlighted lines, tildes and nested fences", () => {
  const code = only("```js title=\"server.js\" {2,4-5}\nconst a = 1;\nconst b = 2;\n```", "code");
  assert.equal(code.lang, "js");
  assert.equal(code.title, "server.js");
  assert.deepEqual(code.highlight, [2, 4, 5]);
  assert.equal(code.code, "const a = 1;\nconst b = 2;");
  const tilde = only("~~~dockerfile\nFROM node\n~~~", "code");
  assert.equal(tilde.lang, "dockerfile");
  const nested = only("````md\n```js\nx\n```\n````", "code");
  assert.equal(nested.code, "```js\nx\n```", "a longer fence can hold a shorter one");
  assert.equal(only("```\nplain\n```", "code").lang, "");
});

test("an unclosed code fence runs to the end instead of swallowing nothing", () => {
  const code = only("```sh\nls\npwd", "code");
  assert.equal(code.code, "ls\npwd");
});

test("code keeps its blank lines and its markdown characters", () => {
  const code = only("```\n# not a heading\n\n- not a list\n```", "code");
  assert.equal(code.code, "# not a heading\n\n- not a list");
});

test("lists: bullets, numbers, a different start number and nesting", () => {
  const bullets = only("- a\n- b\n- c", "list");
  assert.equal(bullets.ordered, false);
  assert.equal(bullets.items.length, 3);
  const numbers = only("3. three\n4. four", "list");
  assert.equal(numbers.ordered, true);
  assert.equal(numbers.start, 3);
  const nested = only("- parent\n  - child one\n  - child two\n- sibling", "list");
  assert.equal(nested.items.length, 2);
  const inner = nested.items[0].children.find((b) => b.type === "list") as Extract<Block, { type: "list" }>;
  assert.equal(inner.items.length, 2);
});

test("list items can hold several paragraphs and a code block", () => {
  const list = only("1. First step\n\n   More about it.\n\n   ```sh\n   run it\n   ```\n2. Second step", "list");
  assert.equal(list.items.length, 2);
  assert.deepEqual(list.items[0].children.map((b) => b.type), ["paragraph", "paragraph", "code"]);
  assert.equal((list.items[0].children[2] as Extract<Block, { type: "code" }>).code, "run it");
});

test("a lazy continuation line stays in its item", () => {
  const list = only("- first line\ncontinues here\n- second", "list");
  assert.equal(list.items.length, 2);
  assert.equal(inlineToText((list.items[0].children[0] as Extract<Block, { type: "paragraph" }>).children), "first line continues here");
});

test("task lists", () => {
  const list = only("- [ ] open\n- [x] done\n- [X] also done\n- plain", "list");
  assert.deepEqual(list.items.map((i) => i.checked), [false, true, true, null]);
  assert.equal(inlineToText((list.items[1].children[0] as Extract<Block, { type: "paragraph" }>).children), "done");
});

test("blank lines between items keep one list; a different kind of list starts another", () => {
  assert.equal(only("- a\n\n- b\n\n- c", "list").items.length, 3);
  assert.deepEqual(blocks("- a\n- b\n\n1. one\n2. two").map((b) => b.type), ["list", "list"]);
});

test("a paragraph after a list is not swallowed into it", () => {
  assert.deepEqual(blocks("- a\n- b\n\nAfter.").map((b) => b.type), ["list", "paragraph"]);
});

test("block quotes nest other blocks", () => {
  const quote = only("> A quote\n> with **two** lines\n>\n> - and a list", "quote");
  assert.deepEqual(quote.children.map((b) => b.type), ["paragraph", "list"]);
});

test("callouts in GitHub style, with and without a title", () => {
  const note = only("> [!NOTE]\n> Remember this.\n> And this.", "callout");
  assert.equal(note.kind, "note");
  assert.equal(note.title, null);
  assert.equal(note.children.length, 1);
  assert.equal(only("> [!warning] Careful\n> Sharp edges.", "callout").title, "Careful");
  for (const kind of ["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"]) assert.equal(only(`> [!${kind}]\n> x`, "callout").kind, kind.toLowerCase());
  assert.equal(only("> [!UNKNOWN]\n> x", "quote").type, "quote", "an unknown alert is an ordinary quote");
});

test("callouts in :::name style, which can hold code", () => {
  const tip = only(":::tip Faster builds\nUse a `.dockerignore`.\n\n```sh\ndocker build .\n```\n:::", "callout");
  assert.equal(tip.kind, "tip");
  assert.equal(tip.title, "Faster builds");
  assert.deepEqual(tip.children.map((b) => b.type), ["paragraph", "code"]);
  assert.equal(only(":::danger\nx\n:::", "callout").kind, "caution");
  assert.equal(only(":::info\nx\n:::", "callout").kind, "note");
});

test("tables with alignment, inline formatting and escaped pipes", () => {
  const table = only("| Name | Qty | Note |\n| :--- | ---: | :---: |\n| **Pen** | 2 | a\\|b |\n| Ink | 10 | `x|y` |", "table");
  assert.deepEqual(table.align, ["left", "right", "center"]);
  assert.equal(table.head.length, 3);
  assert.equal(table.rows.length, 2);
  assert.equal(inlineToText(table.rows[0][2]), "a|b");
  assert.equal(inlineToText(table.rows[1][2]), "x|y", "a pipe inside code does not split the cell");
  assert.deepEqual(table.rows[0][0], [{ type: "strong", children: [text("Pen")] }]);
});

test("a table with a short row is padded; one whose columns do not match is just text", () => {
  const table = only("| a | b | c |\n| - | - | - |\n| 1 | 2 |", "table");
  assert.equal(table.rows[0].length, 3);
  assert.equal(blocks("| a | b |\n| - | - | - |\n| 1 | 2 |")[0].type, "paragraph");
});

test("tables work without the outer pipes", () => {
  const table = only("a | b\n--- | ---\n1 | 2", "table");
  assert.equal(table.head.length, 2);
});

test("horizontal rules", () => {
  assert.deepEqual(blocks("a\n\n---\n\nb").map((b) => b.type), ["paragraph", "hr", "paragraph"]);
  assert.equal(blocks("***")[0].type, "hr");
  assert.equal(blocks("- - -")[0].type, "hr");
});

test("windows line endings and tabs are handled", () => {
  assert.deepEqual(blocks("# T\r\n\r\ntext\r\n- a\r\n- b").map((b) => b.type), ["heading", "paragraph", "list"]);
  assert.equal(only("-\ta\n-\tb", "list").items.length, 2);
});

test("empty and odd input never throws", () => {
  assert.deepEqual(parseMarkdown(""), []);
  assert.deepEqual(parseMarkdown(null), []);
  assert.deepEqual(parseMarkdown(undefined), []);
  assert.deepEqual(parseMarkdown("   \n\n  "), []);
  for (const odd of ["|", "|||", "> ", "- ", "1.", "```", ":::", "[", "![", "**", "<", "\\", "`", "[x](", "> [!NOTE]", "- [ ]", "#", "---|---"]) {
    assert.doesNotThrow(() => parseMarkdown(odd), JSON.stringify(odd));
  }
});

test("deeply nested input is cut off instead of overflowing the stack", () => {
  const nested = `${"> ".repeat(200)}deep`;
  assert.doesNotThrow(() => parseMarkdown(nested));
  const lists = Array.from({ length: 200 }, (_, i) => `${"  ".repeat(i)}- level ${i}`).join("\n");
  assert.doesNotThrow(() => parseMarkdown(lists));
  assert.doesNotThrow(() => parseInline("*".repeat(5000)));
  assert.doesNotThrow(() => parseInline("[".repeat(3000)));
});

test("a long lesson parses quickly", () => {
  const section = "## Heading\n\nSome **text** with `code` and a [link](https://example.com).\n\n- one\n- two\n\n```js\nconst a = 1;\n```\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n";
  const started = Date.now();
  parseMarkdown(section.repeat(400));
  assert.ok(Date.now() - started < 1500, `took ${Date.now() - started} ms`);
});

test("Hindi text and emoji pass through untouched", () => {
  const p = only("यह एक **महत्वपूर्ण** वाक्य है 🚀", "paragraph");
  assert.equal(inlineToText(p.children), "यह एक महत्वपूर्ण वाक्य है 🚀");
});
