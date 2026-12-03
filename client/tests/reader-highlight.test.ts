import test from "node:test";
import assert from "node:assert/strict";
import { highlightLines, languageLabel, normalizeLanguage, type Token } from "../src/lib/reader/highlight";
import { DOCKER_HANDBOOK_LESSONS } from "../src/lib/demo/docker-handbook";
import { parseMarkdown } from "../src/lib/reader/markdown";

const flat = (code: string, lang: string) => highlightLines(code, lang).flat();
const typed = (tokens: Token[], type: Token["type"]) => tokens.filter((t) => t.type === type).map((t) => t.text);
const rebuild = (lines: Token[][]) => lines.map((line) => line.map((t) => t.text).join("")).join("\n");

test("language names and labels", () => {
  assert.equal(normalizeLanguage("TSX"), "ts");
  assert.equal(normalizeLanguage("yml"), "yaml");
  assert.equal(normalizeLanguage("Docker"), "dockerfile");
  assert.equal(normalizeLanguage("zsh"), "bash");
  assert.equal(languageLabel("js"), "JavaScript");
  assert.equal(languageLabel("bash"), "Shell");
  assert.equal(languageLabel("cobol"), "cobol", "an unknown language is shown as written");
  assert.equal(languageLabel(""), "");
});

test("javascript: keywords, strings, numbers, comments, functions and types", () => {
  const t = flat("// hi\nconst total = add(1, 2.5) + 0xff; // done\nclass Cart extends Base { name = 'a' }", "js");
  assert.deepEqual(typed(t, "com"), ["// hi", "// done"]);
  assert.deepEqual(typed(t, "kw"), ["const", "class", "extends"]);
  assert.deepEqual(typed(t, "num"), ["1", "2.5", "0xff"]);
  assert.deepEqual(typed(t, "fn"), ["add"]);
  assert.deepEqual(typed(t, "type"), ["Cart", "Base"]);
  assert.deepEqual(typed(t, "str"), ["'a'"]);
});

test("a keyword inside a string or a comment is not a keyword", () => {
  const t = flat('const s = "if else return"; /* while */', "ts");
  assert.deepEqual(typed(t, "kw"), ["const"]);
  assert.deepEqual(typed(t, "str"), ['"if else return"']);
});

test("template strings can span lines", () => {
  const lines = highlightLines("const a = `one\ntwo`;", "js");
  assert.equal(lines.length, 2);
  assert.equal(lines[1][0].type, "str");
});

test("json: keys are told apart from string values", () => {
  const t = flat('{ "name": "docker", "count": 3, "ok": true, "none": null }', "json");
  assert.deepEqual(typed(t, "key"), ['"name"', '"count"', '"ok"', '"none"']);
  assert.deepEqual(typed(t, "str"), ['"docker"']);
  assert.deepEqual(typed(t, "num"), ["3"]);
  assert.deepEqual(typed(t, "kw"), ["true", "null"]);
});

test("yaml: keys, list items, comments, strings and variables", () => {
  const t = flat("services:\n  api:\n    ports:\n      - \"3000:3000\"  # public\n    environment:\n      URL: ${BASE}/x\n  - name: web\n", "yaml");
  assert.deepEqual(typed(t, "key"), ["services", "api", "ports", "environment", "URL", "name"]);
  assert.deepEqual(typed(t, "str"), ['"3000:3000"']);
  assert.deepEqual(typed(t, "com"), ["# public"]);
  assert.deepEqual(typed(t, "var"), ["${BASE}"]);
});

test("dockerfile: instructions, stage names, flags and variables", () => {
  const t = flat("# base\nFROM node:22-alpine AS deps\nCOPY --from=deps --chown=app:app /a ./\nENV NODE_ENV=production\nRUN echo $HOME", "docker");
  assert.deepEqual(typed(t, "com"), ["# base"]);
  assert.deepEqual(typed(t, "kw"), ["FROM", "AS", "COPY", "ENV", "RUN"]);
  assert.deepEqual(typed(t, "flag"), ["--from", "--chown"]);
  assert.deepEqual(typed(t, "var"), ["$HOME"]);
});

test("shell: commands, flags, strings, variables, comments and prompts", () => {
  const t = flat("$ docker run --rm -p 3000:3000 -e NAME=\"x\" myapp # start\ncd $HOME && ls -la", "bash");
  assert.deepEqual(typed(t, "meta"), ["$"]);
  assert.deepEqual(typed(t, "fn"), ["docker", "cd", "ls"]);
  assert.deepEqual(typed(t, "flag"), ["--rm", "-p", "-e", "-la"]);
  assert.deepEqual(typed(t, "var"), ["$HOME"]);
  assert.deepEqual(typed(t, "com"), ["# start"]);
});

test("shell: a continued line is not mistaken for a new command", () => {
  const t = flat("docker run --rm -v pgdata:/data \\\n  alpine \\\n  tar czf out.tgz", "bash");
  assert.deepEqual(typed(t, "fn"), ["docker"], "alpine and tar are arguments of the same command");
});

test("shell: a pipe starts a new command, and keywords are keywords", () => {
  const t = flat("cat a | grep b && echo done\nif true; then echo hi; fi", "sh");
  assert.deepEqual(typed(t, "fn"), ["cat", "grep", "echo", "true", "echo"]);
  assert.deepEqual(typed(t, "kw"), ["if", "then", "fi"]);
});

test("diff: added, removed and header lines", () => {
  const t = flat("--- a/x\n+++ b/x\n@@ -1 +1 @@\n-old\n+new\n same", "diff");
  assert.deepEqual(typed(t, "meta"), ["--- a/x", "+++ b/x", "@@ -1 +1 @@"]);
  assert.deepEqual(typed(t, "del"), ["-old"]);
  assert.deepEqual(typed(t, "ins"), ["+new"]);
});

test("html: tags, attributes and strings, and an apostrophe in text is just text", () => {
  const t = flat("<!-- c -->\n<a href=\"/x\" class='y'>Don't panic</a>", "html");
  assert.deepEqual(typed(t, "com"), ["<!-- c -->"]);
  assert.deepEqual(typed(t, "tag"), ["<a", ">", "</a>"]);
  assert.deepEqual(typed(t, "attr"), ["href", "class"]);
  assert.deepEqual(typed(t, "str"), ['"/x"', "'y'"]);
});

test("css: properties, values, selectors and at-rules", () => {
  const t = flat("@media (min-width: 600px) {\n  .card:hover { color: #fff; margin: 0 16px; }\n}", "css");
  assert.deepEqual(typed(t, "kw"), ["@media"]);
  assert.ok(typed(t, "attr").includes("color") && typed(t, "attr").includes("margin"));
  assert.ok(typed(t, "tag").includes(".card"));
  assert.ok(typed(t, "num").includes("#fff") && typed(t, "num").includes("16px"));
});

test("python and sql", () => {
  const py = flat("@app.route('/')\ndef home(self):  # hi\n    return None", "py");
  assert.deepEqual(typed(py, "kw"), ["def", "return", "None"]);
  assert.deepEqual(typed(py, "meta"), ["@app.route", "self"]);
  const sql = flat("SELECT name FROM users WHERE id = 1; -- done", "sql");
  assert.deepEqual(typed(sql, "kw"), ["SELECT", "FROM", "WHERE"]);
  assert.deepEqual(typed(sql, "com"), ["-- done"]);
});

test("go, rust and java share the same shape", () => {
  assert.deepEqual(typed(flat("func main() { fmt.Println(\"hi\") }", "go"), "kw"), ["func"]);
  assert.deepEqual(typed(flat("fn main() { let mut x = 1; }", "rust"), "kw"), ["fn", "let", "mut"]);
  assert.deepEqual(typed(flat("public class A { void run() {} }", "java"), "kw"), ["public", "class", "void"]);
});

test("an unknown language, and no language, are shown as plain text", () => {
  for (const lang of ["", "cobol", "text", "plaintext"]) {
    const lines = highlightLines("some code\nsecond line", lang);
    assert.equal(lines.length, 2);
    assert.ok(lines.flat().every((t) => t.type === null));
  }
});

test("blank lines are kept as empty lines", () => {
  const lines = highlightLines("a\n\nb", "js");
  assert.equal(lines.length, 3);
  assert.deepEqual(lines[1], []);
});

test("tokens always add up to the exact source text, in every language, even for odd input", () => {
  const languages = ["js", "ts", "json", "yaml", "dockerfile", "bash", "diff", "html", "css", "python", "ruby", "sql", "go", "rust", "java", "toml", "text", ""];
  const samples = [
    "", "\n", "\n\n", "   ", "'", '"', "`", "/*", "<!--", "<a", "<a href=", "\"unterminated\nstring", "$", "$ ", "${", "$(", "#", "\\", "\\\n", "a\\\nb",
    "<a href=\"x>y\">z</a>", "ünïcödé चलो 🚀 text", "tab\tseparated", "windows\r\nline", "---\nkey: v\n...", "a: 'it''s'", "@@", "+", "-", "<", ">", "{\"a\":",
    "x".repeat(5000), "(".repeat(2000), "\"".repeat(999),
  ];
  for (const lang of languages) {
    for (const sample of samples) {
      const lines = highlightLines(sample, lang);
      assert.equal(lines.length, sample.split("\n").length, `${lang} ${JSON.stringify(sample.slice(0, 20))}: line count`);
      assert.equal(rebuild(lines), sample, `${lang} ${JSON.stringify(sample.slice(0, 20))}: text`);
    }
  }
});

test("random text never breaks it", () => {
  const alphabet = "abc 01\n\t\"'`$#{}()[]<>/\\*-+=:;,.@!&|~^%?_é";
  let seed = 12345;
  const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
  for (let round = 0; round < 300; round += 1) {
    const length = next() % 120;
    let text = "";
    for (let i = 0; i < length; i += 1) text += alphabet[next() % alphabet.length];
    for (const lang of ["js", "yaml", "bash", "html", "css", "dockerfile", "json", "sql", "python"]) {
      assert.equal(rebuild(highlightLines(text, lang)), text, `${lang} ${JSON.stringify(text)}`);
    }
  }
});

test("every code block in the sample handbook highlights without losing a character", () => {
  let blocks = 0;
  for (const lesson of DOCKER_HANDBOOK_LESSONS) {
    for (const block of parseMarkdown(lesson.notesMarkdown)) {
      if (block.type !== "code") continue;
      blocks += 1;
      assert.equal(rebuild(highlightLines(block.code, block.lang)), block.code, `${lesson.title}: ${block.lang}`);
    }
  }
  assert.ok(blocks >= 10);
});

test("a huge block is shown plain instead of slowing the page", () => {
  const big = "const a = 1;\n".repeat(10_000);
  const started = Date.now();
  const lines = highlightLines(big, "js");
  assert.ok(Date.now() - started < 1000);
  assert.ok(lines.flat().every((t) => t.type === null));
});

test("a long realistic file highlights quickly", () => {
  const file = "import x from 'y';\nexport function f(a: number) { return `v${a}`; } // c\n".repeat(400);
  const started = Date.now();
  highlightLines(file, "ts");
  assert.ok(Date.now() - started < 1500, `took ${Date.now() - started} ms`);
});
