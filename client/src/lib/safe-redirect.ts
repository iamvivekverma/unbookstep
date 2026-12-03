export const safeReturnTo = (v?: string | null): string =>
  v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") ? v : "/courses";
