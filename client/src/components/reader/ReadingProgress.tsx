"use client";

import { useEffect, useRef } from "react";

/** A thin bar across the top of the screen that fills as you read down the lesson. */
export default function ReadingProgress({ target = "[data-reader-article]" }: { target?: string }) {
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const article = document.querySelector(target);
      if (!article || !bar.current) return;
      const rect = article.getBoundingClientRect();
      const progress = Math.min(1, Math.max(0, (window.innerHeight * 0.5 - rect.top) / Math.max(1, rect.height)));
      bar.current.style.setProperty("--read", progress.toFixed(4));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [target]);

  return (
    <div className="reader-progress" aria-hidden="true" ref={bar}>
      <span />
    </div>
  );
}
