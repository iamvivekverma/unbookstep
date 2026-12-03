/**
 * A small, safe Markdown parser for lessons.
 *
 * It turns text into a tree (see `Block` and `Inline`), and React draws the tree (components/markdown).
 * There is no HTML anywhere in this path: raw HTML in a lesson is shown as plain text, and a link or image can
 * only be one of the safe kinds (lib/reader/urls.ts). That keeps lessons written by mentors from ever running script
 * on a student's page.
 *
 * Supported, because tutorials need them:
 *   headings, paragraphs, **bold**, *italic*, ~~strike~~, `code`, [links](url), images, <kbd>keys</kbd>,
 *   bullet / numbered / nested / task lists, > quotes, > [!NOTE] style callouts (and :::note blocks),
 *   fenced code with a language, a title and highlighted lines, GitHub-style tables, and horizontal rules.
 * Not supported on purpose: raw HTML, footnotes, math, reference-style links.
 */

export type Align = "left" | "center" | "right" | null;
export type CalloutKind = "note" | "tip" | "important" | "warning" | "caution";

export type Inline =
  | { type: "text"; value: string }
  | { type: "code"; value: string }
  | { type: "strong"; children: Inline[] }
  | { type: "em"; children: Inline[] }
  | { type: "del"; children: Inline[] }
  | { type: "link"; href: string; title?: string; children: Inline[] }
  | { type: "image"; src: string; alt: string; title?: string }
  | { type: "kbd"; value: string }
  | { type: "break" };

export type ListItem = { checked: boolean | null; children: Block[] };

export type Block =
  | { type: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; children: Inline[]; text: string; id?: string }
  | { type: "paragraph"; children: Inline[] }
  | { type: "code"; lang: string; title: string | null; code: string; highlight: number[] }
  | { type: "list"; ordered: boolean; start: number; items: ListItem[] }
  | { type: "quote"; children: Block[] }
  | { type: "callout"; kind: CalloutKind; title: string | null; children: Block[] }
  | { type: "table"; align: Align[]; head: Inline[][]; rows: Inline[][][] }
  | { type: "hr" };

/** Plain text of some inline content: what a heading is called in the table of contents, or what an image says. */
export function inlineToText(nodes: Inline[]): string {
  let out = "";
  for (const node of nodes) {
    switch (node.type) {
      case "text":
      case "code":
      case "kbd":
        out += node.value;
        break;
      case "image":
        out += node.alt;
        break;
      case "break":
        out += " ";
        break;
      default:
        out += inlineToText(node.children);
    }
  }
  return out;
}

/* ================================================================== */
/* Inline                                                              */
/* ================================================================== */

const ESCAPABLE = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/;
const MAX_DEPTH = 8;

function isWordChar(char: string | undefined): boolean {
  return !!char && /[\p{L}\p{N}]/u.test(char);
}

/** Finds the `)` that closes a link target that starts at `from`, allowing one level of balanced parentheses. */
function findLinkEnd(text: string, from: number): number {
  let depth = 0;
  for (let i = from; i < text.length; i += 1) {
    const char = text[i];
    if (char === "\\") i += 1;
    else if (char === "(") depth += 1;
    else if (char === ")") {
      if (depth === 0) return i;
      depth -= 1;
    } else if (char === "\n" && text[i + 1] === "\n") return -1;
  }
  return -1;
}

/** "url", "url \"title\"" or "<url with spaces>" */
function splitTarget(raw: string): { href: string; title?: string } {
  const value = raw.trim();
  if (value.startsWith("<")) {
    const end = value.indexOf(">");
    if (end > 0) {
      const rest = value.slice(end + 1).trim();
      const title = /^["'](.*)["']$/s.exec(rest)?.[1];
      return { href: value.slice(1, end), title };
    }
  }
  const match = /^(\S+)(?:\s+(?:"([^"]*)"|'([^']*)'|\(([^)]*)\)))?$/s.exec(value);
  if (!match) return { href: value.split(/\s+/)[0] ?? "" };
  return { href: match[1], title: match[2] ?? match[3] ?? match[4] };
}

function pushText(out: Inline[], value: string) {
  if (!value) return;
  const last = out[out.length - 1];
  if (last && last.type === "text") last.value += value;
  else out.push({ type: "text", value });
}

/** Finds the closing run of `marker` for an emphasis that opened at `from`. Returns -1 when there is none. */
function findClosing(text: string, marker: string, from: number): number {
  let i = from;
  while (i < text.length) {
    const char = text[i];
    if (char === "\\") {
      i += 2;
      continue;
    }
    if (char === "`") {
      // Skip over a code span, so `*` inside code never closes emphasis.
      const run = /^`+/.exec(text.slice(i))![0];
      const close = text.indexOf(run, i + run.length);
      i = close === -1 ? i + run.length : close + run.length;
      continue;
    }
    if (text.startsWith(marker, i)) {
      const before = text[i - 1];
      const after = text[i + marker.length];
      const closesCleanly = before !== undefined && !/\s/.test(before);
      // A single marker must not be the first half of a doubled one (`*` vs `**`).
      const doubled = marker.length === 1 && after === marker;
      const intraword = marker[0] === "_" && isWordChar(after);
      if (i > from && closesCleanly && !doubled && !intraword) return i;
    }
    i += 1;
  }
  return -1;
}

export function parseInline(text: string, depth = 0): Inline[] {
  const out: Inline[] = [];
  let i = 0;
  const n = text.length;
  if (depth > MAX_DEPTH) return [{ type: "text", value: text }];

  while (i < n) {
    const char = text[i];

    // Backslash escape, or a hard line break (backslash at the end of a line).
    if (char === "\\") {
      const next = text[i + 1];
      if (next === "\n") {
        out.push({ type: "break" });
        i += 2;
        continue;
      }
      if (next && ESCAPABLE.test(next)) {
        pushText(out, next);
        i += 2;
        continue;
      }
      pushText(out, char);
      i += 1;
      continue;
    }

    // Soft line break (a space or two before a newline is a hard break).
    if (char === "\n") {
      const last = out[out.length - 1];
      if (last && last.type === "text" && / {2,}$/.test(last.value)) {
        last.value = last.value.replace(/ +$/, "");
        out.push({ type: "break" });
      } else if (last && last.type === "text") {
        last.value = last.value.replace(/ +$/, "") + " ";
      } else {
        pushText(out, " ");
      }
      i += 1;
      while (text[i] === " ") i += 1;
      continue;
    }

    // `code`
    if (char === "`") {
      const run = /^`+/.exec(text.slice(i))![0];
      const close = text.indexOf(run, i + run.length);
      if (close === -1) {
        pushText(out, run);
        i += run.length;
        continue;
      }
      let value = text.slice(i + run.length, close).replace(/\n/g, " ");
      if (value.length > 2 && value.startsWith(" ") && value.endsWith(" ") && value.trim()) value = value.slice(1, -1);
      out.push({ type: "code", value });
      i = close + run.length;
      continue;
    }

    // ![alt](src "title")
    if (char === "!" && text[i + 1] === "[") {
      const labelEnd = text.indexOf("](", i + 2);
      if (labelEnd !== -1 && !text.slice(i + 2, labelEnd).includes("\n\n")) {
        const end = findLinkEnd(text, labelEnd + 2);
        if (end !== -1) {
          const { href, title } = splitTarget(text.slice(labelEnd + 2, end));
          out.push({ type: "image", src: href, alt: inlineToText(parseInline(text.slice(i + 2, labelEnd), depth + 1)), title });
          i = end + 1;
          continue;
        }
      }
    }

    // [text](href "title")
    if (char === "[") {
      let level = 1;
      let j = i + 1;
      for (; j < n; j += 1) {
        if (text[j] === "\\") j += 1;
        else if (text[j] === "[") level += 1;
        else if (text[j] === "]" && (level -= 1) === 0) break;
      }
      if (level === 0 && text[j + 1] === "(") {
        const end = findLinkEnd(text, j + 2);
        if (end !== -1) {
          const { href, title } = splitTarget(text.slice(j + 2, end));
          out.push({ type: "link", href, title, children: parseInline(text.slice(i + 1, j), depth + 1) });
          i = end + 1;
          continue;
        }
      }
    }

    // <https://autolink>, <kbd>key</kbd>, <br>
    if (char === "<") {
      const auto = /^<((?:https?:\/\/|mailto:)[^\s<>]+)>/i.exec(text.slice(i));
      if (auto) {
        out.push({ type: "link", href: auto[1], children: [{ type: "text", value: auto[1] }] });
        i += auto[0].length;
        continue;
      }
      const kbd = /^<kbd>([^<\n]{1,40})<\/kbd>/i.exec(text.slice(i));
      if (kbd) {
        out.push({ type: "kbd", value: kbd[1] });
        i += kbd[0].length;
        continue;
      }
      const br = /^<br\s*\/?>/i.exec(text.slice(i));
      if (br) {
        out.push({ type: "break" });
        i += br[0].length;
        continue;
      }
    }

    // Emphasis: ***both***, **strong**, *em*, __strong__, _em_, ~~strike~~
    if (char === "*" || char === "_" || char === "~") {
      const run = /^(\*{1,3}|_{1,3}|~{2})/.exec(text.slice(i))![0];
      const marker = char === "~" ? "~~" : run[0].repeat(Math.min(run.length, 3));
      const after = text[i + marker.length];
      const before = text[i - 1];
      const canOpen = after !== undefined && !/\s/.test(after) && !(char === "_" && isWordChar(before)) && !(char === "~" && marker.length < 2);
      if (canOpen) {
        const close = findClosing(text, marker, i + marker.length);
        if (close !== -1) {
          const inner = parseInline(text.slice(i + marker.length, close), depth + 1);
          const node: Inline =
            marker === "~~" ? { type: "del", children: inner } : marker.length === 3 ? { type: "strong", children: [{ type: "em", children: inner }] } : marker.length === 2 ? { type: "strong", children: inner } : { type: "em", children: inner };
          out.push(node);
          i = close + marker.length;
          continue;
        }
      }
      pushText(out, run);
      i += run.length;
      continue;
    }

    // Bare link: https://example.com/page.
    if ((char === "h" || char === "H") && /^https?:\/\//i.test(text.slice(i, i + 8)) && !isWordChar(text[i - 1])) {
      const match = /^https?:\/\/[^\s<>]+/i.exec(text.slice(i))!;
      let url = match[0];
      // Punctuation that ends a sentence is not part of the address, and neither is an unmatched ")".
      while (/[.,;:!?'"]$/.test(url) || (url.endsWith(")") && (url.match(/\(/g) ?? []).length < (url.match(/\)/g) ?? []).length)) url = url.slice(0, -1);
      if (url.length > 8) {
        out.push({ type: "link", href: url, children: [{ type: "text", value: url }] });
        i += url.length;
        continue;
      }
    }

    // Plain text up to the next character that could start something.
    let j = i + 1;
    while (j < n && !"\\\n`![<*_~h".includes(text[j]) && !(text[j] === "H")) j += 1;
    pushText(out, text.slice(i, j));
    i = j;
  }
  return out;
}

/* ================================================================== */
/* Blocks                                                              */
/* ================================================================== */

const FENCE = /^( {0,3})(`{3,}|~{3,})[ \t]*(.*)$/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const LIST_ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])([ \t]+|$)(.*)$/;
const QUOTE = /^ {0,3}>[ \t]?/;
const DIRECTIVE_OPEN = /^ {0,3}:::[ \t]*(note|info|tip|hint|important|warning|caution|danger)\b[ \t]*(.*?)[ \t]*$/i;
const DIRECTIVE_CLOSE = /^ {0,3}:::[ \t]*$/;
const TABLE_DIVIDER = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
const ALERT = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(.*)$/i;

const DIRECTIVE_KIND: Record<string, CalloutKind> = { note: "note", info: "note", tip: "tip", hint: "tip", important: "important", warning: "warning", caution: "caution", danger: "caution" };

const isBlank = (line: string | undefined) => line === undefined || /^[ \t]*$/.test(line);
const indentOf = (line: string) => /^[ \t]*/.exec(line)![0].replace(/\t/g, "    ").length;

/** Splits "a | b | c" into cells, honouring \| and ignoring the pipes at either end. */
function splitRow(line: string): string[] {
  let row = line.trim();
  if (row.startsWith("|")) row = row.slice(1);
  if (row.endsWith("|") && !row.endsWith("\\|")) row = row.slice(0, -1);
  const cells: string[] = [];
  let current = "";
  let inCode = false;
  for (let i = 0; i < row.length; i += 1) {
    const char = row[i];
    if (char === "\\" && row[i + 1] === "|") {
      current += "|";
      i += 1;
    } else if (char === "`") {
      inCode = !inCode;
      current += char;
    } else if (char === "|" && !inCode) {
      cells.push(current.trim());
      current = "";
    } else current += char;
  }
  cells.push(current.trim());
  return cells;
}

function parseAlign(cell: string): Align {
  const left = cell.startsWith(":");
  const right = cell.endsWith(":");
  return left && right ? "center" : right ? "right" : left ? "left" : null;
}

/** ```js title="server.js" {2,4-6}  ->  language, title, highlighted line numbers */
function parseFenceInfo(info: string): { lang: string; title: string | null; highlight: number[] } {
  let rest = info.trim();
  let title: string | null = null;
  const titleMatch = /(?:^|\s)title=(?:"([^"]*)"|'([^']*)')/.exec(rest);
  if (titleMatch) {
    title = (titleMatch[1] ?? titleMatch[2]).trim() || null;
    rest = rest.replace(titleMatch[0], " ");
  }
  const highlight: number[] = [];
  const braces = /\{([\d,\s-]+)\}/.exec(rest);
  if (braces) {
    for (const part of braces[1].split(",")) {
      const range = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part);
      if (!range) continue;
      const from = Number(range[1]);
      const to = range[2] ? Number(range[2]) : from;
      for (let line = from; line <= Math.min(to, from + 200); line += 1) highlight.push(line);
    }
    rest = rest.replace(braces[0], " ");
  }
  const lang = (rest.trim().split(/\s+/)[0] ?? "").replace(/^\{?\.?/, "").replace(/\}$/, "").toLowerCase();
  return { lang, title, highlight };
}

function startsBlock(line: string, next: string | undefined): boolean {
  return FENCE.test(line) || HEADING.test(line) || HR.test(line) || QUOTE.test(line) || DIRECTIVE_OPEN.test(line) || LIST_ITEM.test(line) || (line.includes("|") && next !== undefined && TABLE_DIVIDER.test(next) && next.includes("-"));
}

function parseList(lines: string[], start: number): { block: Block; next: number } {
  const first = LIST_ITEM.exec(lines[start])!;
  const ordered = /\d/.test(first[2]);
  const startNumber = ordered ? Number.parseInt(first[2], 10) : 1;
  const baseIndent = first[1].length;
  const bulletChar = first[2].slice(-1);
  const items: ListItem[] = [];
  let i = start;

  while (i < lines.length) {
    const match = LIST_ITEM.exec(lines[i]);
    if (!match || match[1].length > baseIndent + 3 || /\d/.test(match[2]) !== ordered || (!ordered && match[2] !== first[2] && match[1].length <= baseIndent)) {
      if (!(match && match[1].length > baseIndent)) break;
    }
    if (!match) break;
    // A different bullet character at the same level starts a different list.
    if (!ordered && match[2].slice(-1) !== bulletChar && match[1].length <= baseIndent) break;
    if (match[1].length > baseIndent + 3 && items.length > 0) break;

    const marker = match[2];
    const gap = match[3].length;
    const contentIndent = match[1].length + marker.length + (gap > 0 && gap <= 4 ? gap : 1);
    const body: string[] = [match[4] ?? ""];
    i += 1;

    while (i < lines.length) {
      const line = lines[i];
      if (isBlank(line)) {
        // A blank line belongs to the item only if what follows is still indented under it.
        let k = i + 1;
        while (k < lines.length && isBlank(lines[k])) k += 1;
        if (k < lines.length && indentOf(lines[k]) >= contentIndent) {
          for (let b = i; b < k; b += 1) body.push("");
          i = k;
          continue;
        }
        break;
      }
      if (indentOf(line) >= contentIndent) {
        body.push(line.replace(/\t/g, "    ").slice(contentIndent));
        i += 1;
        continue;
      }
      // Not indented under the item: a sibling item or the end of the list, or a lazy continuation of a paragraph.
      const lastBody = body[body.length - 1];
      if (!isBlank(lastBody) && !startsBlock(line, lines[i + 1]) && !FENCE.test(lastBody ?? "")) {
        body.push(line.trim());
        i += 1;
        continue;
      }
      break;
    }

    let checked: boolean | null = null;
    const task = /^\[([ xX])\][ \t]+/.exec(body[0]);
    if (task) {
      checked = task[1] !== " ";
      body[0] = body[0].slice(task[0].length);
    }
    items.push({ checked, children: parseBlocks(body) });

    // Blank lines between items are fine as long as the next thing is another item of this list.
    let k = i;
    while (k < lines.length && isBlank(lines[k])) k += 1;
    if (k > i) {
      const upcoming = k < lines.length ? LIST_ITEM.exec(lines[k]) : null;
      if (upcoming && upcoming[1].length <= baseIndent + 3 && /\d/.test(upcoming[2]) === ordered) i = k;
      else break;
    }
  }
  return { block: { type: "list", ordered, start: startNumber, items }, next: i };
}

export function parseBlocks(lines: string[], depth = 0): Block[] {
  const blocks: Block[] = [];
  if (depth > MAX_DEPTH) return [{ type: "paragraph", children: [{ type: "text", value: lines.join("\n") }] }];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line)) {
      i += 1;
      continue;
    }

    // Fenced code. The closing fence must use the same character and be at least as long.
    const fence = FENCE.exec(line);
    if (fence && !(fence[2][0] === "`" && fence[3].includes("`"))) {
      const [, indent, ticks, info] = fence;
      const body: string[] = [];
      i += 1;
      while (i < lines.length) {
        const closing = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(lines[i]);
        if (closing && closing[1][0] === ticks[0] && closing[1].length >= ticks.length) {
          i += 1;
          break;
        }
        const strip = Math.min(indent.length, /^ */.exec(lines[i])![0].length);
        body.push(lines[i].slice(strip));
        i += 1;
      }
      blocks.push({ type: "code", ...parseFenceInfo(info), code: body.join("\n") });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      const children = parseInline(heading[2].trim());
      blocks.push({ type: "heading", level: heading[1].length as 1 | 2 | 3 | 4 | 5 | 6, children, text: inlineToText(children).trim() });
      i += 1;
      continue;
    }

    if (HR.test(line)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }

    // :::tip Optional title ... :::
    const directive = DIRECTIVE_OPEN.exec(line);
    if (directive) {
      const body: string[] = [];
      let level = 1;
      i += 1;
      while (i < lines.length) {
        if (DIRECTIVE_OPEN.test(lines[i])) level += 1;
        else if (DIRECTIVE_CLOSE.test(lines[i]) && (level -= 1) === 0) {
          i += 1;
          break;
        }
        body.push(lines[i]);
        i += 1;
      }
      blocks.push({ type: "callout", kind: DIRECTIVE_KIND[directive[1].toLowerCase()], title: directive[2] || null, children: parseBlocks(body, depth + 1) });
      continue;
    }

    // > quote, or > [!NOTE] callout
    if (QUOTE.test(line)) {
      const body: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) {
        body.push(lines[i].replace(QUOTE, ""));
        i += 1;
      }
      const alert = ALERT.exec(body[0] ?? "");
      if (alert) {
        const rest = body.slice(1);
        blocks.push({ type: "callout", kind: alert[1].toLowerCase() as CalloutKind, title: alert[2] || null, children: parseBlocks(rest, depth + 1) });
      } else {
        blocks.push({ type: "quote", children: parseBlocks(body, depth + 1) });
      }
      continue;
    }

    // Table: a header row, then a divider row with the same number of columns.
    if (line.includes("|") && i + 1 < lines.length && TABLE_DIVIDER.test(lines[i + 1]) && lines[i + 1].includes("-")) {
      const head = splitRow(line);
      const divider = splitRow(lines[i + 1]);
      if (head.length === divider.length) {
        const rows: Inline[][][] = [];
        let k = i + 2;
        while (k < lines.length && !isBlank(lines[k]) && lines[k].includes("|")) {
          const cells = splitRow(lines[k]);
          rows.push(head.map((_, column) => parseInline(cells[column] ?? "")));
          k += 1;
        }
        blocks.push({ type: "table", align: divider.map(parseAlign), head: head.map((cell) => parseInline(cell)), rows });
        i = k;
        continue;
      }
    }

    if (LIST_ITEM.test(line)) {
      const { block, next } = parseList(lines, i);
      blocks.push(block);
      i = next;
      continue;
    }

    // Paragraph: runs until a blank line or the start of another block.
    const para: string[] = [line.replace(/^[ \t]+/, "")];
    i += 1;
    while (i < lines.length && !isBlank(lines[i]) && !startsBlock(lines[i], lines[i + 1])) {
      para.push(lines[i].replace(/^[ \t]+/, "").replace(/[ \t]+$/, (m) => (m.length >= 2 && i + 1 < lines.length ? "  " : "")));
      i += 1;
    }
    blocks.push({ type: "paragraph", children: parseInline(para.join("\n").replace(/[ \t]+$/, "")) });
  }
  return blocks;
}

/** Parses a whole lesson. Never throws, whatever the text looks like. */
export function parseMarkdown(source: string | null | undefined): Block[] {
  const text = (source ?? "").replace(/\r\n?/g, "\n").replace(/\t/g, "    ").replace(/\u0000/g, "");
  try {
    return parseBlocks(text.split("\n"));
  } catch {
    return [{ type: "paragraph", children: [{ type: "text", value: text }] }];
  }
}
