import type { CSSProperties } from "react";

type StaircaseProps = {
  /** How many lessons the course has. One segment per lesson. */
  steps: number;
  /** How many of them the learner has completed. Those segments are filled. */
  done?: number;
  size?: "row" | "mini" | "strip";
  /** Spoken description. Defaults to the lesson count. */
  label?: string;
  className?: string;
};

/** Past this many lessons several lessons share a segment, so the glyph stays readable. */
const MAX_STEPS = { row: 24, strip: 24, mini: 12 } as const;

/**
 * A course drawn as a row of segments: one segment per lesson, all the same height.
 * Filled segments are the lessons the learner has completed. It shows two real facts at once,
 * how long the course is and how far along the learner is.
 */
export default function Staircase({ steps, done = 0, size = "row", label, className = "" }: StaircaseProps) {
  const classes = `stairs stairs-${size} ${className}`.trim();

  if (steps <= 0) {
    return <span className={`${classes} stairs-empty`} aria-hidden="true" />;
  }

  const bars = Math.min(steps, MAX_STEPS[size]);
  const lessonsPerBar = steps / bars;
  const finished = Math.min(Math.max(done, 0), steps);

  return (
    <span className={classes} role="img" aria-label={label ?? `${steps} ${steps === 1 ? "lesson" : "lessons"}`} style={{ "--n": bars } as CSSProperties}>
      {Array.from({ length: bars }, (_, index) => {
        const start = index * lessonsPerBar;
        const end = (index + 1) * lessonsPerBar;
        const state = finished >= end - 0.001 ? "done" : finished > start ? "part" : "todo";
        return <i key={index} className="stairs-bar" data-s={state} style={{ "--i": index } as CSSProperties} />;
      })}
    </span>
  );
}
