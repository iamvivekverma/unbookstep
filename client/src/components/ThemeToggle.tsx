"use client";

import { useTheme } from "./ThemeProvider";

export default function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const nextTheme = theme === "light" ? "dark" : "light";

  return (
    <button
      type="button"
      className="nav-glass-button inline-flex items-center justify-center size-8 rounded-full text-[var(--ink)] cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--focus)]"
      onClick={toggle}
      aria-label={`Switch to ${nextTheme} mode`}
      title={`Switch to ${nextTheme} mode`}
    >
      {theme === "light" ? (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 stroke-current stroke-[1.8] fill-none [stroke-linecap:round] [stroke-linejoin:round]">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 stroke-current stroke-[1.8] fill-none [stroke-linecap:round] [stroke-linejoin:round]">
          <path d="M20 15.4A8.5 8.5 0 0 1 8.6 4 8.5 8.5 0 1 0 20 15.4Z" />
        </svg>
      )}
    </button>
  );
}
