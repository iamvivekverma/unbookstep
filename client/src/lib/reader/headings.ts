import { inlineToText, type Block, type Inline } from "./markdown";

export type TocEntry = { id: string; text: string; level: 2 | 3 };

/** "Why one stage is not enough?" -> "why-one-stage-is-not-enough". Keeps letters and numbers of every script, so Hindi headings work. */
export function headingSlug(text: string): string {
  const slug = text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s_-]+/gu, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.slice(0, 80) || "section";
}

const words = (text: string) => text.toLowerCase().normalize("NFC").split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Is this heading just the lesson's own title written again? ("Chapter 1: Docker" at the top of "Chapter 1 — Docker") */
export function repeatsTitle(heading: string, title: string): boolean {
  const a = words(heading);
  const b = words(title);
  if (!a.length || !b.length) return false;
  if (a.join(" ") === b.join(" ")) return true;
  const shared = a.filter((word) => b.includes(word)).length;
  return shared / Math.max(a.length, b.length) >= 0.7 && Math.min(a.length, b.length) >= 2;
}

/**
 * Gets a lesson ready to draw:
 *  1. A first heading that only repeats the lesson title is removed, since the page already shows the title.
 *  2. Heading levels are tidied: the top level becomes h2 (the page title is the h1), and a level is never more than
 *     one step deeper than the one before it, so "##" followed by "####" still makes a clean outline.
 *  3. Every heading gets a unique id for links and for the "On this page" list.
 */
export function prepareArticle(blocks: Block[], options: { title?: string } = {}): { blocks: Block[]; toc: TocEntry[] } {
  let list = blocks;
  const firstReal = list.findIndex((block) => block.type !== "hr");
  const first = firstReal === -1 ? undefined : list[firstReal];
  if (first?.type === "heading" && first.level === 1 && options.title && repeatsTitle(first.text, options.title)) {
    list = [...list.slice(0, firstReal), ...list.slice(firstReal + 1)];
  }

  const top = list.reduce((min, block) => (block.type === "heading" ? Math.min(min, block.level) : min), 7);
  const used = new Map<string, number>();
  const toc: TocEntry[] = [];
  let previous = 1;

  const prepared = list.map((block): Block => {
    if (block.type !== "heading") return block;
    const level = Math.min(6, Math.max(2, Math.min(block.level - top + 2, previous + 1))) as 2 | 3 | 4 | 5 | 6;
    previous = level;
    const base = headingSlug(block.text);
    const count = used.get(base) ?? 0;
    used.set(base, count + 1);
    const id = count === 0 ? base : `${base}-${count + 1}`;
    if (level <= 3 && block.text) toc.push({ id, text: block.text, level: level as 2 | 3 });
    return { ...block, level, id };
  });
  return { blocks: prepared, toc };
}

/** Plain text of the first paragraph: the lesson's description in search results when the author wrote none. */
export function firstParagraphText(blocks: Block[], max = 160): string {
  for (const block of blocks) {
    if (block.type === "paragraph") {
      const text = inlineToText(block.children as Inline[]).replace(/\s+/g, " ").trim();
      if (text.length >= 30) return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
    }
  }
  return "";
}
