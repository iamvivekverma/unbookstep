/**
 * A small syntax highlighter for the code in lessons. It returns tokens, not HTML, and React turns each token
 * into a <span>, so nothing from a lesson is ever injected as markup.
 *
 * It aims at "readable and mostly right", not at being a full parser: comments, strings, numbers, keywords,
 * names of functions and types, and the structure of the file formats that tutorials show (JSON, YAML,
 * Dockerfile, shell, HTML, CSS, diff). An unknown language is simply not coloured.
 *
 * Two promises, both tested: it never throws, and the tokens of every line always add up to exactly that line's text.
 */

export type TokenType = "kw" | "str" | "num" | "com" | "fn" | "type" | "key" | "tag" | "attr" | "var" | "flag" | "ins" | "del" | "meta";
export type Token = { type: TokenType | null; text: string };

/** Beyond this the colouring is skipped: it would cost more than it is worth. */
const MAX_CHARS = 60_000;

/* ------------------------------------------------------------------ */
/* Languages                                                           */
/* ------------------------------------------------------------------ */

const ALIASES: Record<string, string> = {
  javascript: "js", jsx: "js", mjs: "js", cjs: "js", node: "js",
  typescript: "ts", tsx: "ts",
  jsonc: "json", json5: "json",
  sh: "bash", shell: "bash", zsh: "bash", console: "bash", terminal: "bash", shellscript: "bash", "shell-session": "bash",
  yml: "yaml",
  docker: "dockerfile", containerfile: "dockerfile",
  xml: "html", svg: "html", vue: "html", xhtml: "html", htm: "html",
  scss: "css", sass: "css", less: "css",
  py: "python", python3: "python",
  golang: "go",
  rs: "rust",
  kt: "kotlin", cs: "csharp", "c#": "csharp", "c++": "cpp", cc: "cpp", h: "c", hpp: "cpp",
  mysql: "sql", postgres: "sql", postgresql: "sql", psql: "sql", sqlite: "sql", pgsql: "sql",
  patch: "diff",
  ini: "toml", conf: "toml", cfg: "toml",
  rb: "ruby",
  txt: "text", plain: "text", plaintext: "text", log: "text", output: "text", md: "text", markdown: "text",
};

const LABELS: Record<string, string> = {
  js: "JavaScript", ts: "TypeScript", json: "JSON", bash: "Shell", yaml: "YAML", dockerfile: "Dockerfile", html: "HTML", css: "CSS",
  python: "Python", go: "Go", rust: "Rust", java: "Java", kotlin: "Kotlin", c: "C", cpp: "C++", csharp: "C#", php: "PHP", swift: "Swift",
  sql: "SQL", diff: "Diff", toml: "Config", ruby: "Ruby", scala: "Scala", dart: "Dart", text: "Text",
};

export function normalizeLanguage(lang: string): string {
  const key = lang.trim().toLowerCase();
  return ALIASES[key] ?? key;
}

/** The name shown above a code block. A language we do not know is shown as the author wrote it. */
export function languageLabel(lang: string): string {
  const key = normalizeLanguage(lang);
  return key ? LABELS[key] ?? lang.trim() : "";
}

/* ------------------------------------------------------------------ */
/* The scanning engine                                                 */
/* ------------------------------------------------------------------ */

type Rule = { re: RegExp; type?: TokenType | null; emit?: (match: RegExpExecArray) => Token[] };

const rule = (source: string, type: TokenType | null, flags = "") => ({ re: new RegExp(source, `y${flags}`), type }) satisfies Rule;
const custom = (source: string, emit: (match: RegExpExecArray) => Token[], flags = "") => ({ re: new RegExp(source, `y${flags}`), emit }) satisfies Rule;
const words = (list: string) => `\\b(?:${list.trim().split(/\s+/).join("|")})\\b`;

function scan(code: string, rules: Rule[]): Token[] {
  const tokens: Token[] = [];
  let plain = "";
  const flush = () => {
    if (plain) {
      tokens.push({ type: null, text: plain });
      plain = "";
    }
  };
  let i = 0;
  while (i < code.length) {
    let matched = false;
    for (const r of rules) {
      r.re.lastIndex = i;
      const m = r.re.exec(code);
      if (m && m.index === i && m[0].length > 0) {
        flush();
        if (r.emit) tokens.push(...r.emit(m));
        else tokens.push({ type: r.type ?? null, text: m[0] });
        i += m[0].length;
        matched = true;
        break;
      }
    }
    if (!matched) {
      plain += code[i];
      i += 1;
    }
  }
  flush();
  return tokens;
}

/** Cuts a flat list of tokens into lines, and joins neighbours that ended up with the same colour. */
function toLines(tokens: Token[]): Token[][] {
  const lines: Token[][] = [[]];
  const push = (type: TokenType | null, text: string) => {
    if (!text) return;
    const line = lines[lines.length - 1];
    const last = line[line.length - 1];
    if (last && last.type === type) last.text += text;
    else line.push({ type, text });
  };
  for (const token of tokens) {
    const parts = token.text.split("\n");
    parts.forEach((part, index) => {
      if (index > 0) lines.push([]);
      push(token.type, part);
    });
  }
  return lines;
}

/* ------------------------------------------------------------------ */
/* Rule sets                                                           */
/* ------------------------------------------------------------------ */

const STRING_DQ = `"(?:\\\\.|[^"\\\\\\n])*(?:"|(?=\\n)|$)`;
const STRING_SQ = `'(?:\\\\.|[^'\\\\\\n])*(?:'|(?=\\n)|$)`;
const NUMBER = `\\b(?:0[xX][\\da-fA-F_]+|0[bB][01_]+|\\d[\\d_]*(?:\\.\\d[\\d_]*)?(?:[eE][+-]?\\d+)?)[nLfFuU]?\\b`;
const CALL = `[A-Za-z_$][\\w$]*(?=\\s*\\()`;
const TYPE = `\\b[A-Z][A-Za-z0-9_$]*\\b`;

const JS_KEYWORDS = `
  const let var function return if else for while do switch case break continue new class extends super import export from default
  async await try catch finally throw typeof instanceof in of delete void yield this null undefined true false interface type enum
  implements public private protected readonly static as satisfies declare namespace abstract keyof infer get set module require`;

function cLike(keywords: string, extra: Rule[] = []): Rule[] {
  return [
    rule(`/\\*[\\s\\S]*?(?:\\*/|$)`, "com"),
    rule(`//[^\\n]*`, "com"),
    ...extra,
    rule(STRING_DQ, "str"),
    rule(STRING_SQ, "str"),
    rule(NUMBER, "num"),
    rule(`@[A-Za-z_$][\\w$.]*`, "meta"),
    rule(words(keywords), "kw"),
    rule(CALL, "fn"),
    rule(TYPE, "type"),
  ];
}

const JS_RULES = cLike(JS_KEYWORDS, [rule("`(?:\\\\[\\s\\S]|[^`\\\\])*(?:`|$)", "str")]);

const GO_RULES = cLike(
  `package import func var const type struct interface map chan go defer select range return if else for switch case default break continue fallthrough goto nil true false iota`,
  [rule("`[^`]*(?:`|$)", "str")]
);

const RUST_RULES = cLike(
  `fn let mut const struct enum impl trait pub use mod match if else for while loop return break continue self Self crate super where as in ref move async await dyn unsafe static true false type`
);

const JAVA_LIKE_RULES = (keywords: string) => cLike(keywords);
const JAVA_KEYWORDS = `
  public private protected static final abstract class interface extends implements new return if else for while do switch case break
  continue try catch finally throw throws import package void int long double float boolean char byte short string null true false this super
  var val fun override enum struct namespace using const virtual inline template typename auto sealed record object when is as in out
  let guard func init defer where echo function foreach endif elseif array isset unset`;

const PYTHON_RULES: Rule[] = [
  rule(`(?:"""[\\s\\S]*?(?:"""|$)|'''[\\s\\S]*?(?:'''|$))`, "str"),
  rule(`#[^\\n]*`, "com"),
  rule(`(?:[rRbBfFuU]{1,2})?${STRING_DQ}`, "str"),
  rule(`(?:[rRbBfFuU]{1,2})?${STRING_SQ}`, "str"),
  rule(`@[A-Za-z_][\\w.]*`, "meta"),
  rule(NUMBER, "num"),
  rule(words(`def class return if elif else for while in not and or is import from as with try except finally raise yield lambda pass break continue global nonlocal assert del async await None True False`), "kw"),
  rule(`\\b(?:self|cls)\\b`, "meta"),
  rule(`[A-Za-z_]\\w*(?=\\s*\\()`, "fn"),
  rule(`\\b[A-Z][A-Za-z0-9_]*\\b`, "type"),
];

const RUBY_RULES: Rule[] = [
  rule(`#[^\\n]*`, "com"),
  rule(STRING_DQ, "str"),
  rule(STRING_SQ, "str"),
  rule(`:[A-Za-z_]\\w*`, "var"),
  rule(NUMBER, "num"),
  rule(words(`def end class module if elsif else unless while until do begin rescue ensure yield return self nil true false and or not puts require include extend attr_accessor attr_reader then case when for in`), "kw"),
  rule(`[A-Za-z_]\\w*[?!]?(?=\\s*\\()`, "fn"),
  rule(`\\b[A-Z][A-Za-z0-9_]*\\b`, "type"),
];

const SQL_RULES: Rule[] = [
  rule(`--[^\\n]*`, "com"),
  rule(`/\\*[\\s\\S]*?(?:\\*/|$)`, "com"),
  rule(`'(?:[^']|'')*(?:'|$)`, "str"),
  rule(NUMBER, "num"),
  rule(
    words(`select from where join left right inner outer full cross on group by order having limit offset insert into values update set delete create alter drop table index view database primary key foreign references unique not null default and or in is like between exists as distinct union all case when then else end asc desc count sum avg min max with returning begin commit rollback grant revoke`),
    "kw",
    "i"
  ),
  rule(`[A-Za-z_]\\w*(?=\\s*\\()`, "fn"),
];

const JSON_RULES: Rule[] = [
  rule(`/\\*[\\s\\S]*?(?:\\*/|$)`, "com"),
  rule(`//[^\\n]*`, "com"),
  rule(`"(?:\\\\.|[^"\\\\\\n])*"(?=\\s*:)`, "key"),
  rule(STRING_DQ, "str"),
  rule(NUMBER, "num"),
  rule(words(`true false null`), "kw"),
];

const YAML_RULES: Rule[] = [
  rule(`#[^\\n]*`, "com"),
  rule(`^---[ \\t]*$|^\\.\\.\\.[ \\t]*$`, "meta", "m"),
  custom(`^([ \\t]*(?:-[ \\t]+)*)("[^"\\n]*"|'[^'\\n]*'|[A-Za-z0-9_.\\/$-][^:#\\n]*?)(?=[ \\t]*:(?:[ \\t]|$))`, (m) => [
    ...(m[1] ? [{ type: null, text: m[1] } as Token] : []),
    { type: "key", text: m[2] },
  ], "m"),
  rule(`"(?:\\\\.|[^"\\\\\\n])*(?:"|(?=\\n)|$)`, "str"),
  rule(`'(?:[^'\\n]|'')*(?:'|(?=\\n)|$)`, "str"),
  rule(`\\$\\{[^}\\n]*\\}?`, "var"),
  rule(`[&*][A-Za-z_][\\w-]*`, "var"),
  rule(`-?\\b\\d+(?:\\.\\d+)?\\b`, "num"),
  rule(words(`true false null yes no on off True False`), "kw"),
];

const DOCKER_INSTRUCTIONS = `FROM RUN CMD LABEL MAINTAINER EXPOSE ENV ADD COPY ENTRYPOINT VOLUME USER WORKDIR ARG ONBUILD STOPSIGNAL HEALTHCHECK SHELL`;
const DOCKERFILE_RULES: Rule[] = [
  rule(`^[ \\t]*#[^\\n]*`, "com", "m"),
  custom(`^([ \\t]*)(${DOCKER_INSTRUCTIONS.split(" ").join("|")})\\b`, (m) => [
    ...(m[1] ? [{ type: null, text: m[1] } as Token] : []),
    { type: "kw", text: m[2] },
  ], "mi"),
  rule(`\\bAS\\b`, "kw"),
  rule(`--[a-z][a-z-]*`, "flag"),
  rule(`\\$\\{?[A-Za-z_]\\w*\\}?`, "var"),
  rule(STRING_DQ, "str"),
  rule(STRING_SQ, "str"),
];

const TOML_RULES: Rule[] = [
  rule(`[#;][^\\n]*`, "com"),
  rule(`^[ \\t]*\\[[^\\]\\n]+\\]`, "tag", "m"),
  rule(`^[ \\t]*[\\w.-]+(?=[ \\t]*=)`, "key", "m"),
  rule(STRING_DQ, "str"),
  rule(STRING_SQ, "str"),
  rule(`-?\\b\\d+(?:\\.\\d+)?\\b`, "num"),
  rule(words(`true false`), "kw"),
];

const CSS_RULES: Rule[] = [
  rule(`/\\*[\\s\\S]*?(?:\\*/|$)`, "com"),
  rule(STRING_DQ, "str"),
  rule(STRING_SQ, "str"),
  rule(`@[\\w-]+`, "kw"),
  rule(`#[0-9a-fA-F]{3,8}\\b`, "num"),
  rule(`-?\\d*\\.?\\d+(?:px|em|rem|%|vh|vw|vmin|vmax|s|ms|deg|fr|ch)?\\b`, "num"),
  rule(`[\\w-]+(?=\\s*:\\s*[^;{}\\n]*[;}\\n])`, "attr"),
  rule(`[\\w-]+(?=\\()`, "fn"),
  rule(`[.#][A-Za-z_-][\\w-]*`, "tag"),
  rule(`::?[a-z-]+`, "meta"),
];

const HTML_TAG = custom(`</?[A-Za-z][\\w:.-]*(?:"[^"]*"|'[^']*'|[^<>"'])*>?`, (m) => {
  const out: Token[] = [];
  const inner = /^(<\/?[A-Za-z][\w:.-]*)([\s\S]*)$/.exec(m[0])!;
  out.push({ type: "tag", text: inner[1] });
  const attrs = /\s+|[A-Za-z_:@#][\w:.@#-]*(?=\s*=)|"[^"]*"|'[^']*'|\/?>|[\s\S]/g;
  for (const piece of inner[2].match(attrs) ?? []) {
    if (/^\/?>$/.test(piece)) out.push({ type: "tag", text: piece });
    else if (/^["']/.test(piece)) out.push({ type: "str", text: piece });
    else if (/^[A-Za-z_:@#]/.test(piece)) out.push({ type: "attr", text: piece });
    else out.push({ type: null, text: piece });
  }
  return out;
});
const HTML_RULES: Rule[] = [rule(`<!--[\\s\\S]*?(?:-->|$)`, "com"), rule(`<[!?][^>]*>?`, "meta"), HTML_TAG, rule(`&#?\\w+;`, "meta")];

/** Shell commands are coloured line by line, because "which word is the command" depends on where a line starts. */
const SHELL_KEYWORDS = new Set("if then else elif fi for while until do done case esac in function return export local readonly set unset source exit".split(" "));

function highlightShellLine(line: string, afterContinuation: boolean): Token[] {
  const tokens: Token[] = [];
  const pieces = line.match(/"(?:\\.|[^"\\])*"?|'[^']*'?|\s+|\$\{[^}]*\}?|\$\([^)]*\)?|\$[A-Za-z_]\w*|\$[0-9@#?*$!-]|[|&;]+|[^\s"'$|&;]+|\$/g) ?? [];
  let commandNext = !afterContinuation;
  let atStart = true;
  const push = (type: TokenType | null, text: string) => tokens.push({ type, text });

  for (let index = 0; index < pieces.length; index += 1) {
    const piece = pieces[index];
    const previousIsSpace = index === 0 || /^\s+$/.test(pieces[index - 1]);
    if (/^\s+$/.test(piece)) {
      push(null, piece);
      continue;
    }
    if (piece.startsWith("#") && previousIsSpace) {
      push("com", pieces.slice(index).join(""));
      break;
    }
    if (atStart && /^[$>]$/.test(piece) && /^\s/.test(pieces[index + 1] ?? "")) {
      push("meta", piece);
      atStart = false;
      commandNext = true;
      continue;
    }
    atStart = false;
    if (/^[|&;]+$/.test(piece)) {
      push(null, piece);
      commandNext = true;
      continue;
    }
    if (piece.startsWith('"') || piece.startsWith("'")) push("str", piece);
    else if (piece.startsWith("$")) push("var", piece);
    else if (/^[A-Za-z_]\w*=/.test(piece) && commandNext) {
      const eq = piece.indexOf("=");
      push("var", piece.slice(0, eq));
      push(null, piece.slice(eq));
    } else if (/^--?[A-Za-z][\w-]*/.test(piece) && !commandNext) {
      const flag = /^--?[A-Za-z][\w-]*/.exec(piece)![0];
      push("flag", flag);
      if (piece.length > flag.length) push(null, piece.slice(flag.length));
    } else if (commandNext && SHELL_KEYWORDS.has(piece)) {
      push("kw", piece);
      commandNext = true;
      continue;
    } else if (commandNext) {
      push("fn", piece);
      commandNext = false;
      continue;
    } else push(null, piece);
    commandNext = false;
  }
  return tokens;
}

function highlightShell(code: string): Token[][] {
  let continued = false;
  return code.split("\n").map((line) => {
    const tokens = highlightShellLine(line, continued);
    continued = /\\\s*$/.test(line);
    return tokens;
  });
}

function highlightDiff(code: string): Token[][] {
  return code.split("\n").map((line): Token[] => {
    if (/^(\+\+\+|---|diff |index )/.test(line) || line.startsWith("@@")) return [{ type: "meta", text: line }];
    if (line.startsWith("+")) return [{ type: "ins", text: line }];
    if (line.startsWith("-")) return [{ type: "del", text: line }];
    return line ? [{ type: null, text: line }] : [];
  });
}

const RULE_SETS: Record<string, Rule[]> = {
  js: JS_RULES, ts: JS_RULES, json: JSON_RULES, yaml: YAML_RULES, dockerfile: DOCKERFILE_RULES, toml: TOML_RULES, css: CSS_RULES,
  html: HTML_RULES, python: PYTHON_RULES, ruby: RUBY_RULES, sql: SQL_RULES, go: GO_RULES, rust: RUST_RULES,
  java: JAVA_LIKE_RULES(JAVA_KEYWORDS), kotlin: JAVA_LIKE_RULES(JAVA_KEYWORDS), c: JAVA_LIKE_RULES(JAVA_KEYWORDS), cpp: JAVA_LIKE_RULES(JAVA_KEYWORDS),
  csharp: JAVA_LIKE_RULES(JAVA_KEYWORDS), php: JAVA_LIKE_RULES(JAVA_KEYWORDS), swift: JAVA_LIKE_RULES(JAVA_KEYWORDS), scala: JAVA_LIKE_RULES(JAVA_KEYWORDS),
  dart: JAVA_LIKE_RULES(JAVA_KEYWORDS),
};

const plainLines = (code: string): Token[][] => code.split("\n").map((line) => (line ? [{ type: null, text: line } as Token] : []));

/**
 * The code of a block, as lines of coloured tokens. The number of lines always equals `code.split("\n").length`,
 * and the text of a line's tokens always equals that line.
 */
export function highlightLines(code: string, lang: string): Token[][] {
  const language = normalizeLanguage(lang);
  try {
    if (code.length > MAX_CHARS) return plainLines(code);
    let lines: Token[][];
    if (language === "bash") lines = highlightShell(code);
    else if (language === "diff") lines = highlightDiff(code);
    else {
      const rules = RULE_SETS[language];
      if (!rules) return plainLines(code);
      lines = toLines(scan(code, rules));
    }
    // Belt and braces: if anything above ever disagrees with the source text, show the plain text instead.
    const rebuilt = lines.map((line) => line.map((t) => t.text).join("")).join("\n");
    return rebuilt === code ? lines : plainLines(code);
  } catch {
    return plainLines(code);
  }
}
