/**
 * Parses a date string from the API. The server sends ISO 8601 ("2026-11-14T10:00:00.000Z").
 * Older code appended "Z" to every value, which turns an ISO string into "…ZZ" (Invalid Date),
 * so only add the UTC marker when the value has no timezone at all.
 */
export function parseApiDate(value: string): Date {
  const hasZone = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(value);
  return new Date(hasZone ? value : `${value.replace(" ", "T")}Z`);
}

/** "just now", "5m ago", "3h ago", "2d ago", then a short date. Safe to call on the server. */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const parsed = parseApiDate(iso);
  if (Number.isNaN(parsed.getTime())) return "";
  const mins = Math.max(0, Math.floor((now - parsed.getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return parsed.toLocaleDateString("en", { month: "short", day: "numeric" });
}
