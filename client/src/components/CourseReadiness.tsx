"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { courseReadiness, type ReadinessInput } from "@/lib/readiness";

/** A short checklist of what is left before a course is worth publishing. Open while something required is missing. */
export default function CourseReadiness(props: ReadinessInput & { reviewStatus?: string }) {
  const r = useMemo(() => courseReadiness(props), [props.title, props.tagline, props.description, props.lessons, props.syllabusMarkdown]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState(() => !r.ready);
  const prevReadyRef = useRef(r.ready);

  // Auto-open only when readiness regresses from ready -> not ready, never re-opening mid-keystroke.
  useEffect(() => {
    if (prevReadyRef.current && !r.ready) setOpen(true);
    prevReadyRef.current = r.ready;
  }, [r.ready]);

  const allDone = r.done === r.total;
  return (
    <details
      className="rd mx-7 mb-5 max-md:mx-5 border border-line rounded-2xl bg-surface overflow-hidden"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 items-center px-4.5 py-3.5 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <span className="rd-title text-[15px] font-semibold tracking-tight text-ink">
          {allDone
            ? "Everything is in place"
            : r.ready
              ? props.reviewStatus && props.reviewStatus !== "approved"
                ? "Ready to submit for review"
                : "Ready to publish"
              : props.reviewStatus && props.reviewStatus !== "approved"
                ? "Not ready for review yet"
                : "Not ready to publish yet"}
        </span>
        <span className="rd-count text-[13px] text-muted tabular-nums">
          {r.done} of {r.total} done
        </span>
        <span className="rd-bar col-span-full h-1 rounded-full overflow-hidden bg-black/10 dark:bg-white/10 mt-1" aria-hidden="true">
          <i className="block h-full rounded-full bg-success transition-all duration-400" style={{ width: `${(r.done / r.total) * 100}%` }} />
        </span>
      </summary>
      <ul className="list-none m-0 px-4.5 pb-2">
        {r.items.map((i) => (
          <li key={i.id} className="flex gap-3 py-2.5 border-t border-line-soft text-[14px]">
            <span className={`rd-state w-[74px] shrink-0 text-[12px] font-bold pt-0.5 ${i.ok ? "text-success" : i.required ? "text-danger" : "text-muted"}`}>
              {i.ok ? "Done" : i.required ? "Needed" : "Suggested"}
            </span>
            <span className="rd-text flex flex-col min-w-0">
              <strong className="text-ink font-semibold">{i.label}</strong>
              <small className="text-muted text-[12.5px]">{i.detail}</small>
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
