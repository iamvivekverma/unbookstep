/**
 * "Multi-stage Docker builds!" -> "multi-stage-docker-builds". The same rules as the server
 * (server/src/utils/lesson-content.ts), so the address shown while typing is the address that gets saved.
 * Returns "" when nothing usable is left (for example a title written only in Hindi).
 */
export function slugifyTitle(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

/** What the server will use when the address box is left empty. */
export function autoSlug(title: string, order: number): string {
  const base = slugifyTitle(title);
  if (!base) return `lesson-${order}`;
  return /^\d+$/.test(base) ? `lesson-${base}` : base;
}

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
