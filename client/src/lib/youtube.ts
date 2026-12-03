/**
 * The id of a YouTube video from what a person pastes: the 11-character id or any usual link (watch, youtu.be,
 * embed, shorts, live, mobile). Returns null for anything else. The server does the same (server/src/utils/lesson-content.ts),
 * so the studio can show the thumbnail and an error straight away, and a pasted link can never be saved as an "id".
 */
const ID = /^[A-Za-z0-9_-]{11}$/;

export function parseYouTubeId(input: string | null | undefined): string | null {
  const raw = (input ?? "").trim();
  if (!raw) return null;
  if (ID.test(raw)) return raw;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  let candidate: string | null = null;
  if (host === "youtu.be") candidate = url.pathname.split("/")[1] ?? null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    candidate = url.searchParams.get("v") ?? /^\/(?:embed|shorts|live|v)\/([^/?#]+)/.exec(url.pathname)?.[1] ?? null;
  }
  return candidate && ID.test(candidate) ? candidate : null;
}

/** "90" -> 90, "1:30" -> 90, "01:02:03" -> 3723, "" -> null, "abc" -> undefined (not understood). */
export function parseDuration(input: string): number | null | undefined {
  const value = input.trim();
  if (!value) return null;
  if (/^\d+$/.test(value)) return Number(value);
  const parts = value.split(":");
  if (parts.length < 2 || parts.length > 3 || parts.some((part) => !/^\d{1,2}$/.test(part))) return undefined;
  const numbers = parts.map(Number);
  if (numbers.slice(1).some((n) => n > 59)) return undefined;
  return numbers.reduce((total, n) => total * 60 + n, 0);
}

/** 3723 -> "1:02:03", 90 -> "1:30", null -> "" */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || seconds < 0) return "";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}
