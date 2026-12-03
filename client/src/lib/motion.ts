/**
 * Returns the appropriate scroll behavior based on the user's motion preference.
 * Respects prefers-reduced-motion: reduce by returning "auto" (instant scroll).
 */
export const scrollBehavior = (): ScrollBehavior =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "auto"
    : "smooth";
