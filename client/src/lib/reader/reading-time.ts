/**
 * Minutes to read a Markdown lesson. This is the same calculation as the server's (server/src/utils/lesson-content.ts):
 * prose at 200 words a minute, code at 40 lines a minute, a few seconds per image. The studio uses it to show the
 * number a student will see before the lesson is saved.
 */
const WORDS_PER_MINUTE = 200;
const CODE_LINES_PER_MINUTE = 40;

export function estimateReadingMinutes(markdown: string | null | undefined): number | null {
  const text = (markdown ?? "").replace(/\r/g, "");
  if (!text.trim()) return null;
  let codeLines = 0;
  let inFence = false;
  const prose: string[] = [];
  for (const line of text.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      if (line.trim()) codeLines += 1;
      continue;
    }
    prose.push(line);
  }
  const body = prose.join(" ");
  const images = (body.match(/!\[[^\]]*\]\([^)]*\)/g) ?? []).length;
  const words = body
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~|\-]+/g, " ")
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
  const minutes = words / WORDS_PER_MINUTE + codeLines / CODE_LINES_PER_MINUTE + images * 0.1;
  return Math.min(600, Math.max(1, Math.ceil(minutes)));
}

/** "6 min read", "1 min read", "About 2 h 10 min" for a whole course. */
export function formatReadingTime(minutes: number | null | undefined, style: "short" | "course" = "short"): string {
  if (!minutes || minutes < 1) return "";
  if (style === "course" && minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest ? `${hours} h ${rest} min` : `${hours} h`;
  }
  return style === "course" ? `${minutes} min` : `${minutes} min read`;
}
