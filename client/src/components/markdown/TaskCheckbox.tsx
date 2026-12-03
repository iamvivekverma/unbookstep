"use client";

import { useEffect, useState, type ReactNode } from "react";

type Props = {
  /** Where the tick is remembered on this device. Without it the box only shows what the author wrote. */
  storageKey?: string;
  initial: boolean;
  children: ReactNode;
};

/**
 * One item of a "- [ ] task" list. When the lesson gives a storage key, students can tick the items
 * ("Check your work") and the ticks are remembered on this device, nowhere else.
 */
export default function TaskCheckbox({ storageKey, initial, children }: Props) {
  const [checked, setChecked] = useState(initial);
  const interactive = Boolean(storageKey);

  useEffect(() => {
    if (!storageKey) return;
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved === "1") setChecked(true);
      else if (saved === "0") setChecked(false);
    } catch {
      /* storage can be blocked; the box still works for this visit */
    }
  }, [storageKey]);

  function toggle(next: boolean) {
    setChecked(next);
    if (!storageKey) return;
    try {
      localStorage.setItem(storageKey, next ? "1" : "0");
    } catch {
      /* ignore */
    }
  }

  return (
    <label className="md-task-label" data-checked={checked}>
      <input type="checkbox" checked={checked} disabled={!interactive} onChange={(event) => toggle(event.target.checked)} />
      <span className="md-task-text">{children}</span>
    </label>
  );
}
