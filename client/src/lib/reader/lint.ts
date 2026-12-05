/**
 * Checks a lesson's Markdown while it is being written and says what to fix, in plain words.
 * Nothing here blocks saving (the server decides what is invalid); these are the things that make a lesson
 * look broken to a student, or that quietly will not work: a code block that never closes, a picture that will
 * not load, a heading that is not a heading.
 */
import { parseMarkdown, inlineToText, type Block, type Inline } from "./markdown";
import { classifyImage, classifyLink } from "./urls";
import { prepareArticle, repeatsTitle } from "./headings";
import { estimateReadingMinutes } from "./reading-time";

export type LintLevel = "error" | "warning" | "tip";
export type LintIssue = { level: LintLevel; message: string; line?: number };

const ORDER: Record<LintLevel, number> = { error: 0, warning: 1, tip: 2 };

function walkInline(nodes: Inline[], visit: (node: Inline) => void) {
  for (const node of nodes) {
    visit(node);
    if ("children" in node) walkInline(node.children, visit);
  }
}

function walkBlocks(blocks: Block[], visit: (block: Block) => void) {
  for (const block of blocks) {
    visit(block);
    if (block.type === "quote" || block.type === "callout") walkBlocks(block.children, visit);
    if (block.type === "list") for (const item of block.items) walkBlocks(item.children, visit);
  }
}

function inlinesOf(block: Block): Inline[][] {
  switch (block.type) {
    case "heading":
    case "paragraph":
      return [block.children];
    case "table":
      return [...block.head, ...block.rows.flat()];
    default:
      return [];
  }
}

export function lintLesson(markdown: string, options: { title?: string; kind?: "article" | "video"; published?: boolean } = {}): LintIssue[] {
  const issues: LintIssue[] = [];
  const text = (markdown ?? "").replace(/\r\n?/g, "\n");
  const kind = options.kind ?? "article";
  const add = (level: LintLevel, message: string, line?: number) => issues.push({ level, message, line });

  if (!text.trim()) {
    if (kind === "article") add(options.published === false ? "tip" : "error", options.published === false ? "This draft is empty." : "A written lesson needs some text before students can see it. Save it as a draft until it is ready.");
    return issues;
  }

  // Code fences that are opened and never closed swallow the rest of the lesson.
  const lines = text.split("\n");
  let open: { char: string; length: number; line: number } | null = null;
  lines.forEach((line, index) => {
    const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (!m) return;
    if (!open) {
      if (m[1][0] === "`" && m[2].includes("`")) return;
      open = { char: m[1][0], length: m[1].length, line: index + 1 };
      if (!m[2].trim()) add("tip", "This code block has no language, so it will not be coloured. Write it after the opening fence, for example ```bash.", index + 1);
    } else if (m[1][0] === open.char && m[1].length >= open.length && !m[2].trim()) open = null;
  });
  if (open) add("error", `The code block that starts on line ${(open as { line: number }).line} is never closed, so everything after it will show as code.`, (open as { line: number }).line);

  const blocks = parseMarkdown(text);

  walkBlocks(blocks, (block) => {
    for (const inlines of inlinesOf(block)) {
      walkInline(inlines, (node) => {
        if (node.type === "image") {
          const where = classifyImage(node.src);
          if (where.kind === "external") add("warning", `The picture "${node.alt || node.src}" is on another website, so it is not shown to students (their privacy is protected). Upload it with the Image button in the editor toolbar instead.`);
          else if (where.kind === "blocked") add("error", `The picture address "${node.src.slice(0, 60)}" cannot be used. Upload an image using the Image button in the toolbar (for example /media/images/<id>).`);
          if (!node.alt.trim()) add("warning", "A picture has no description. Write one between the brackets, for example ![Diagram of the three stages](/media/images/example). It helps screen readers and shows if the picture fails to load.");
        }
        if (node.type === "link") {
          if (!node.href.trim()) add("warning", `The link "${inlineToText(node.children).slice(0, 40)}" has no address.`);
          else if (classifyLink(node.href) === null) add("error", `The link "${inlineToText(node.children).slice(0, 40)}" points somewhere that is not allowed (${node.href.slice(0, 30)}).`);
        }
        if (node.type === "text" && /<\/?(?:div|span|p|a|img|iframe|script|style|table|br|b|i|ul|li|h[1-6])\b[^>]*>/i.test(node.value)) {
          add("warning", "HTML is not supported in lessons, so it will show up as plain text. Use Markdown instead.");
        }
      });
    }
    if (block.type === "paragraph") {
      const words = inlineToText(block.children).split(/\s+/).filter(Boolean).length;
      if (words > 220) add("tip", `One paragraph is ${words} words long. Breaking it up makes it easier to read on a phone.`);
    }
  });

  if (/^ {0,3}> ?\[!(?!NOTE\]|TIP\]|IMPORTANT\]|WARNING\]|CAUTION\])[A-Za-z]+\]/im.test(text)) {
    add("warning", "A callout type is not recognised. Use NOTE, TIP, IMPORTANT, WARNING or CAUTION.");
  }

  const prepared = prepareArticle(blocks, { title: options.title });
  const first = blocks.find((b) => b.type !== "hr");
  if (first?.type === "heading" && first.level === 1 && options.title && repeatsTitle(first.text, options.title)) {
    add("tip", "The first heading repeats the lesson title. It is hidden automatically, since the page already shows the title.");
  }
  const words = text.replace(/```[\s\S]*?```/g, " ").split(/\s+/).filter(Boolean).length;
  if (words > 350 && prepared.toc.length === 0) add("tip", "Add some ## headings. They make the lesson easy to scan and fill the \"On this page\" list.");

  const minutes = estimateReadingMinutes(text);
  if (minutes && minutes > 25) add("tip", `This lesson takes about ${minutes} minutes to read. Lessons of 5 to 15 minutes are easier to finish; consider splitting it.`);

  return issues.sort((a, b) => ORDER[a.level] - ORDER[b.level] || (a.line ?? 0) - (b.line ?? 0));
}
