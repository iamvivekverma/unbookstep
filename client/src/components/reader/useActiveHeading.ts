"use client";

import { useEffect, useState } from "react";

/**
 * Which heading of the lesson the reader is on: the last one that has scrolled up past a line just under the
 * navigation bar. At the very bottom of the page the last heading counts, even if it is too short to reach the line.
 * Returns null above the first heading.
 */
export function useActiveHeading(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(null);
  const key = ids.join("|");

  useEffect(() => {
    const list = key ? key.split("|") : [];
    if (!list.length) {
      setActive(null);
      return;
    }
    let frame = 0;
    const compute = () => {
      frame = 0;
      const reserve = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-reserve")) || 68;
      const line = reserve + 100;
      let current: string | null = null;
      for (const id of list) {
        const el = document.getElementById(id);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= line) current = id;
        else break;
      }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 6) current = list[list.length - 1];
      setActive(current);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(compute);
    };
    compute();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("hashchange", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("hashchange", schedule);
    };
  }, [key]);

  return active;
}
