/**
 * What a lesson is allowed to link to and show, and where the reader's own pages live.
 * A lesson is written by a mentor, so every address in it is checked before it reaches a page.
 */

/** Everything that could hide a scheme from a naive check: control characters, spaces, line breaks. */
const compact = (value: string) => value.replace(/[\u0000-\u001f\u007f\s]+/g, "");

export type LinkKind = "anchor" | "internal" | "external" | "mail";

/**
 * Classifies a link target from a lesson, or returns null when it must not become a link at all
 * (javascript:, data:, vbscript:, protocol-relative //host, a backslash trick like /\host, and so on).
 */
export function classifyLink(href: string): { kind: LinkKind; href: string } | null {
  const value = href.trim();
  if (!value) return null;
  const bare = compact(value);
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(bare)?.[1]?.toLowerCase();
  if (scheme) {
    if (scheme === "http" || scheme === "https") return { kind: "external", href: value };
    if (scheme === "mailto" || scheme === "tel") return { kind: "mail", href: value };
    return null;
  }
  if (/^[\\/]{2}/.test(bare) || /^\/\\/.test(bare)) return null;
  if (bare.startsWith("#")) return { kind: "anchor", href: value };
  return { kind: "internal", href: value };
}

export type ImageSource =
  | { kind: "local"; src: string }
  /** A picture on another website. It is not loaded (see the privacy note below) and is shown as a link instead. */
  | { kind: "external"; src: string }
  | { kind: "blocked" };

const DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp|avif|svg\+xml);base64,[A-Za-z0-9+/=]+$/i;
const API_MEDIA_BASE = `${(process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api/v1").replace(/\/$/, "")}/media/images/`;
const UPLOADED_API_IMAGE = new RegExp(
  `^${API_MEDIA_BASE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[a-f0-9]{24}$`,
  "i"
);

/**
 * Pictures in a lesson may come from this site (/images/diagram.png), uploaded studio media on
 * our API server (/media/images/<id>), or embedded data URIs. Pictures on arbitrary third-party
 * websites are not loaded: the page's security policy blocks them, and loading them would tell
 * that website who is reading. They are shown as external links instead.
 */
export function classifyImage(src: string): ImageSource {
  const value = src.trim();
  const bare = compact(value);
  if (!bare) return { kind: "blocked" };
  if (DATA_IMAGE.test(bare)) return { kind: "local", src: bare };
  if (/^[\\/]{2}/.test(bare) || /^\/\\/.test(bare)) return { kind: "blocked" };
  if (bare.startsWith("/")) return { kind: "local", src: value };
  if (UPLOADED_API_IMAGE.test(bare)) return { kind: "local", src: bare };
  if (/^https?:\/\//i.test(bare)) return { kind: "external", src: value };
  return { kind: "blocked" };
}

/* ------------------------------------------------------------------ */
/* The reader's own addresses                                          */
/* ------------------------------------------------------------------ */

export const courseHref = (courseSlug: string) => `/courses/${encodeURIComponent(courseSlug)}`;

/** A written lesson has its own page. */
export const lessonHref = (courseSlug: string, lessonSlug: string) => `${courseHref(courseSlug)}/${encodeURIComponent(lessonSlug)}`;

/** A video lesson is chosen on the course page with ?lesson=<number>. */
export const videoLessonHref = (courseSlug: string, order: number) => `${courseHref(courseSlug)}?lesson=${order}`;

/** Where a lesson opens, whichever kind it is and whichever kind of course it is in. */
export function openLessonHref(course: { slug: string; format?: string | null }, lesson: { slug: string; order: number }): string {
  return course.format === "written" ? lessonHref(course.slug, lesson.slug) : videoLessonHref(course.slug, lesson.order);
}
