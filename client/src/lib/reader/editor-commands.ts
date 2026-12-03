/**
 * What the formatting buttons and shortcuts in the lesson editor do to the text.
 * Each function takes the text and the selection and returns the new text and selection, so they are
 * plain functions that can be tested without a browser. The editor just applies the result to its <textarea>.
 */

export type EditorState = { value: string; start: number; end: number };
export type Edit = { value: string; start: number; end: number };

const replaceRange = (value: string, from: number, to: number, text: string) => value.slice(0, from) + text + value.slice(to);

/** **bold**, *italic*, `code`: wrap the selection, or take the marks off if they are already there. */
export function wrapSelection(state: EditorState, before: string, after = before, placeholder = "text"): Edit {
  const { value, start, end } = state;
  const selected = value.slice(start, end);

  // Already wrapped, with the marks just outside the selection: take them off.
  if (value.slice(start - before.length, start) === before && value.slice(end, end + after.length) === after && start >= before.length) {
    return {
      value: value.slice(0, start - before.length) + selected + value.slice(end + after.length),
      start: start - before.length,
      end: end - before.length,
    };
  }
  // The selection itself includes the marks.
  if (selected.length >= before.length + after.length && selected.startsWith(before) && selected.endsWith(after)) {
    const inner = selected.slice(before.length, selected.length - after.length);
    return { value: replaceRange(value, start, end, inner), start, end: start + inner.length };
  }
  const text = selected || placeholder;
  return {
    value: replaceRange(value, start, end, before + text + after),
    start: start + before.length,
    end: start + before.length + text.length,
  };
}

/** The lines the selection touches. A selection that ends at the very start of a line does not include that line. */
function lineRange(value: string, start: number, end: number) {
  const from = value.lastIndexOf("\n", Math.max(0, start) - 1) + 1;
  const effectiveEnd = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const next = value.indexOf("\n", effectiveEnd);
  return { from, to: next === -1 ? value.length : next };
}

export type LinePrefix = "h2" | "h3" | "quote" | "bullets" | "numbered" | "tasks";

const PREFIX_PATTERNS: Record<LinePrefix, RegExp> = {
  h2: /^## /,
  h3: /^### /,
  quote: /^> ?/,
  bullets: /^[-*+] (?!\[[ xX]\] )/,
  numbered: /^\d+[.)] /,
  tasks: /^[-*+] \[[ xX]\] /,
};

/** Any list/heading/quote marker at the start of a line. Replaced when a different kind is applied. */
const ANY_PREFIX = /^(?:#{1,6} |> ?|[-*+] \[[ xX]\] |[-*+] |\d+[.)] )/;

/** Headings, quotes and lists: add the marker to every selected line, or remove it if all of them already have it. */
export function toggleLinePrefix(state: EditorState, kind: LinePrefix): Edit {
  const { value, start, end } = state;
  const { from, to } = lineRange(value, start, end);
  const lines = value.slice(from, to).split("\n");
  const pattern = PREFIX_PATTERNS[kind];
  const content = lines.filter((line) => line.trim() !== "");
  const allHave = content.length > 0 && content.every((line) => pattern.test(line));

  let counter = 0;
  const changed = lines.map((line) => {
    if (line.trim() === "") return line;
    if (allHave) return line.replace(pattern, "");
    const bare = line.replace(ANY_PREFIX, "");
    counter += 1;
    switch (kind) {
      case "h2": return `## ${bare}`;
      case "h3": return `### ${bare}`;
      case "quote": return `> ${bare}`;
      case "bullets": return `- ${bare}`;
      case "tasks": return `- [ ] ${bare}`;
      case "numbered": return `${counter}. ${bare}`;
    }
  });
  const text = changed.join("\n");
  const delta = text.length - (to - from);
  const collapsed = start === end;
  return {
    value: replaceRange(value, from, to, text),
    start: collapsed ? Math.max(from, start + (changed[0].length - lines[0].length)) : from,
    end: collapsed ? Math.max(from, end + (changed[0].length - lines[0].length)) : end + delta,
  };
}

/**
 * Puts a block (a table, a code block, a callout) on its own, with a blank line before and after.
 * `select` says which part of the inserted text to leave selected so the author can type over it.
 */
export function insertBlock(state: EditorState, block: string, select?: string): Edit {
  const { value, start, end } = state;
  const before = value.slice(0, start);
  const after = value.slice(end);
  const lead = before === "" || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const trail = after === "" ? "\n" : after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
  const text = lead + block + trail;
  const out = before + text + after;
  const blockStart = before.length + lead.length;
  const at = select ? block.indexOf(select) : -1;
  return at >= 0
    ? { value: out, start: blockStart + at, end: blockStart + at + select!.length }
    : { value: out, start: blockStart + block.length, end: blockStart + block.length };
}

export const CALLOUT_LABELS = { note: "Note", tip: "Tip", important: "Important", warning: "Warning", caution: "Caution" } as const;
export type CalloutName = keyof typeof CALLOUT_LABELS;

export function insertCallout(state: EditorState, kind: CalloutName): Edit {
  const selected = state.value.slice(state.start, state.end).trim();
  const body = selected || "Write the message here.";
  const quoted = body.split("\n").map((line) => `> ${line}`).join("\n");
  const block = `> [!${kind.toUpperCase()}]\n${quoted}`;
  const edit = insertBlock(state, block, selected ? undefined : "Write the message here.");
  return edit;
}

export function insertCodeBlock(state: EditorState, lang = ""): Edit {
  const selected = state.value.slice(state.start, state.end);
  if (selected.trim()) return insertBlock(state, `\`\`\`${lang}\n${selected.replace(/\n$/, "")}\n\`\`\``);
  const placeholder = "your code here";
  return insertBlock(state, `\`\`\`${lang}\n${placeholder}\n\`\`\``, placeholder);
}

export const TABLE_TEMPLATE = "| Column | Column | Column |\n| :--- | :--- | :--- |\n| Cell | Cell | Cell |\n| Cell | Cell | Cell |";
export const insertTable = (state: EditorState): Edit => insertBlock(state, TABLE_TEMPLATE, "Column");
export const insertRule = (state: EditorState): Edit => insertBlock(state, "---");

/** [text](https://): the selection becomes the link text and the address is selected, ready to paste over. */
export function insertLink(state: EditorState): Edit {
  const { value, start, end } = state;
  const selected = value.slice(start, end);
  const text = selected || "link text";
  const url = /^https?:\/\/\S+$/.test(selected) ? selected : "https://";
  if (/^https?:\/\/\S+$/.test(selected)) {
    const md = `[link text](${url})`;
    return { value: replaceRange(value, start, end, md), start: start + 1, end: start + 1 + "link text".length };
  }
  const md = `[${text}](${url})`;
  const urlStart = start + text.length + 3;
  return { value: replaceRange(value, start, end, md), start: urlStart, end: urlStart + url.length };
}

export function insertImage(state: EditorState): Edit {
  const { value, start, end } = state;
  const alt = value.slice(start, end) || "Describe the picture";
  const md = `![${alt}](/images/)`;
  const urlStart = start + alt.length + 4;
  return { value: replaceRange(value, start, end, md), start: urlStart, end: urlStart + "/images/".length };
}

/** Continues a list when Enter is pressed at the end of a list item, and ends it when the item is empty. null = do nothing special. */
export function continueList(state: EditorState): Edit | null {
  const { value, start, end } = state;
  if (start !== end) return null;
  const lineStart = value.lastIndexOf("\n", start - 1) + 1;
  const lineEnd = value.indexOf("\n", start);
  const line = value.slice(lineStart, lineEnd === -1 ? value.length : lineEnd);
  if (start !== lineStart + line.length) return null;
  const match = /^(\s*)([-*+]|\d+[.)])( \[[ xX]\])? (.*)$/.exec(line);
  if (!match) return null;
  const [, indent, marker, task, rest] = match;
  if (rest.trim() === "" && !task?.trim()) {
    // An empty item: Enter ends the list.
    const text = indent ? "" : "";
    return { value: replaceRange(value, lineStart, lineStart + line.length, text), start: lineStart, end: lineStart };
  }
  const nextMarker = /\d/.test(marker) ? `${Number.parseInt(marker, 10) + 1}${marker.slice(-1)}` : marker;
  const insert = `\n${indent}${nextMarker}${task ? " [ ]" : ""} `;
  return { value: replaceRange(value, start, end, insert), start: start + insert.length, end: start + insert.length };
}
