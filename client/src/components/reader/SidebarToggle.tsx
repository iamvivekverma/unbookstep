"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";

const KEY = "unbookstep:reader-sidebar";

export function DockIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
      <rect x="3" y="4" width="18" height="16" rx="4.5" stroke="currentColor" strokeWidth="1.8" />
      <rect className="cv-dock-pane" x="6" y="7" width="5.5" height="10" rx="2" fill="currentColor" />
    </svg>
  );
}

function useRail() {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setHidden(root.dataset.readerSidebar === "hidden");
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["data-reader-sidebar"] });
    return () => observer.disconnect();
  }, []);

  const toggle = useCallback(() => {
    const root = document.documentElement;
    const next = root.dataset.readerSidebar !== "hidden";
    if (next) root.dataset.readerSidebar = "hidden";
    else delete root.dataset.readerSidebar;
    try {
      localStorage.setItem(KEY, next ? "hidden" : "shown");
    } catch {}
  }, []);

  return { hidden, toggle };
}

export default function SidebarToggle() {
  const { hidden, toggle } = useRail();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "[" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      toggle();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [toggle]);

  const label = hidden ? "Show contents" : "Hide contents";
  return (
    <button
      type="button"
      className="cv-dock"
      onClick={toggle}
      aria-expanded={!hidden}
      aria-controls="reader-sidebar"
      aria-keyshortcuts="["
      title={`${label}  [`}
    >
      <DockIcon />
      <span className="cv-dock-label" aria-hidden="true">{hidden ? "Show" : "Hide"}</span>
      <span className="md-visually-hidden">{label}</span>
      <kbd aria-hidden="true">[</kbd>
    </button>
  );
}

export function SidebarEdge() {
  const { toggle } = useRail();
  return (
    <button type="button" className="cv-edge" onClick={toggle} tabIndex={-1} aria-hidden="true">
      <ChevronLeft size={16} strokeWidth={2.4} />
    </button>
  );
}
