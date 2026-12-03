"use client";

import Link from "next/link";
import { useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { ArrowRight } from "lucide-react";

/*
 * Who Un BookStep is for, as one switch and one answer.
 *
 * A two-option segmented control (the same control Apple uses for "Mac / iPad / iPhone" pickers) sits
 * above a single centred panel. Choosing "learn" or "teach" slides the thumb across and swaps the panel.
 *
 * Both panels are always in the HTML, stacked in one grid cell, so the section never changes height
 * when the choice changes; the inactive one is hidden from sight and from the keyboard.
 */

const AUDIENCES = [
  {
    id: "learn",
    tab: "I’m here to learn.",
    title: "Learn in order, not in scattered videos.",
    body: "Follow a structured syllabus, track your progress, and ask questions in a community of people learning the same thing. Everything is free.",
    href: "/courses",
    cta: "Explore courses",
    points: [
      { title: "In order", body: "Every course is a clear syllabus, so you always know what comes next." },
      { title: "Saved progress", body: "Tick off lessons and pick up exactly where you stopped." },
      { title: "Never alone", body: "Ask questions in a community learning the same thing." },
    ],
  },
  {
    id: "teach",
    tab: "I’m here to teach.",
    title: "Put your course in front of motivated learners.",
    body: "Publish your course with a clear curriculum, reach the Un BookStep audience, and build a community around your teaching.",
    href: "/mentor/apply",
    cta: "Apply as a mentor",
    points: [
      { title: "Reach", body: "Your course is shown to everyone who visits Un BookStep." },
      { title: "Community", body: "Talk with your students and answer questions in one place." },
      { title: "Learners", body: "Meet motivated people who are learning your topic." },
    ],
  },
] as const;

export default function AudienceSwitch() {
  const uid = useId();
  const [active, setActive] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const select = (index: number, focus = false) => {
    setActive(index);
    if (focus) tabRefs.current[index]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = AUDIENCES.length - 1;
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = active === last ? 0 : active + 1;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = active === 0 ? last : active - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    if (next === null) return;
    event.preventDefault();
    select(next, true);
  };

  return (
    <section className="aud-band" aria-labelledby={`${uid}-heading`}>
      <div className="aud">
        <h2 id={`${uid}-heading`} className="sr-only">
          Who Un BookStep is for
        </h2>

      <div role="tablist" aria-label="Choose what you are here to do" className="aud-switch" style={{ "--idx": active } as CSSProperties}>
        <span className="aud-thumb" aria-hidden="true" />
        {AUDIENCES.map((audience, index) => (
          <button
            key={audience.id}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            id={`${uid}-tab-${audience.id}`}
            role="tab"
            type="button"
            aria-selected={index === active}
            aria-controls={`${uid}-panel-${audience.id}`}
            tabIndex={index === active ? 0 : -1}
            className="aud-tab"
            onClick={() => select(index)}
            onKeyDown={onKeyDown}
          >
            {audience.tab}
          </button>
        ))}
      </div>

      <div className="aud-panels">
        {AUDIENCES.map((audience, index) => (
          <div
            key={audience.id}
            id={`${uid}-panel-${audience.id}`}
            role="tabpanel"
            aria-labelledby={`${uid}-tab-${audience.id}`}
            className="aud-panel"
            data-active={index === active}
            // The hidden panel must also leave the tab order and the accessibility tree.
            inert={index !== active}
          >
            <h3>{audience.title}</h3>
            <p>{audience.body}</p>
            <Link href={audience.href} className="button button-primary aud-cta">
              {audience.cta}
              <ArrowRight size={16} aria-hidden="true" />
            </Link>

            <ul className="aud-points">
              {audience.points.map((point) => (
                <li key={point.title}>
                  <strong>{point.title}</strong>
                  <span>{point.body}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      </div>
    </section>
  );
}
