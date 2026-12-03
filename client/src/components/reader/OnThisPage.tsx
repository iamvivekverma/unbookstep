"use client";

import type { TocEntry } from "@/lib/reader/headings";
import { IconArrowUp, IconChevron, IconList } from "./icons";

type Props = {
  toc: TocEntry[];
  activeId: string | null;
  /** "aside" sits beside the lesson on wide screens; "inline" is a collapsible list above the lesson on narrow ones. */
  variant: "aside" | "inline";
};

/** The headings of this lesson, with the one being read highlighted. */
export default function OnThisPage({ toc, activeId, variant }: Props) {
  // One heading is not worth a list.
  if (toc.length < 2) return null;

  const list = (
    <ul className="reader-toc-list">
      {toc.map((entry) => (
        <li key={entry.id} className={entry.level === 3 ? "is-sub" : undefined}>
          <a href={`#${entry.id}`} aria-current={entry.id === activeId ? "location" : undefined}>
            {entry.text}
          </a>
        </li>
      ))}
    </ul>
  );

  if (variant === "inline") {
    return (
      <details className="reader-toc-inline">
        <summary>
          <IconList size={16} />
          On this page
          <IconChevron size={16} />
        </summary>
        {list}
      </details>
    );
  }

  function backToTop() {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  }

  return (
    <nav className="reader-toc" aria-label="On this page">
      <p className="reader-toc-title">On this page</p>
      {list}
      <button type="button" className="reader-toc-top" onClick={backToTop}>
        <IconArrowUp size={14} />
        Back to top
      </button>
    </nav>
  );
}
