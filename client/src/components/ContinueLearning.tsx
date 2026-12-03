"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { signIn, useSession } from "@/features/auth/AuthProvider";
import { fetchResume, readResumeCache, writeResumeCache, type ResumeItem } from "@/lib/resume";
import Staircase from "./Staircase";

/**
 * "Continue where you left off" on the home page.
 *
 * Signed in: the answer comes from the server (the first lesson you have not
 * completed, in each course you have started), so it is the same on every
 * device. It paints instantly from the last answer this browser saw, then
 * quietly refreshes.
 *
 * Signed out, or signed in with nothing completed yet: it falls back to the
 * lesson this one browser last had open.
 */

export type LastLesson = {
  slug: string;
  courseTitle: string;
  videoTitle: string;
  order?: number;
  /** Where to reopen it. Written lessons have their own page; for a video lesson this is left out and ?lesson=<order> is used. */
  href?: string;
};

const KEY = "unbookstep:last-lesson";

/** Called by the course page whenever a lesson is open, so this device can pick up where it left off. */
export function rememberLastLesson(value: LastLesson) {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch {}
}

function readLocal(): LastLesson | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || "null") as LastLesson | null;
    if (!parsed?.slug || !parsed?.courseTitle || !parsed?.videoTitle) return null;
    // The address comes from this browser's own storage, but it is only ever followed if it is a path on this site.
    if (parsed.href && !/^\/(?!\/|\\)[^\s]*$/.test(parsed.href)) delete parsed.href;
    return parsed;
  } catch {
    return null;
  }
}

/** Decorative Apple Liquid Glass caustics and seamless flowing wave surface. */
function LiquidWaveBackdrop() {
  const uid = useId().replace(/:/g, "");
  const backGradId = `${uid}-wb`;
  const frontGradId = `${uid}-wf`;
  const crestBackId = `${uid}-cb`;
  const crestFrontId = `${uid}-cf`;

  return (
    <div className="resume-liquid" aria-hidden="true">
      <span className="resume-aura resume-aura-a" />
      <span className="resume-aura resume-aura-b" />
      <span className="resume-gloss" />

      <div className="resume-wave-layer resume-wave-back">
        <svg className="resume-wave-svg" viewBox="0 0 1440 120" preserveAspectRatio="none">
          <defs>
            <linearGradient id={backGradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--rs-wave-1-a)" />
              <stop offset="25%" stopColor="var(--rs-wave-1-b)" />
              <stop offset="50%" stopColor="var(--rs-wave-1-a)" />
              <stop offset="75%" stopColor="var(--rs-wave-1-b)" />
              <stop offset="100%" stopColor="var(--rs-wave-1-a)" />
            </linearGradient>
            <linearGradient id={crestBackId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--rs-crest-soft)" />
              <stop offset="25%" stopColor="var(--rs-crest-blue)" />
              <stop offset="50%" stopColor="var(--rs-crest-soft)" />
              <stop offset="75%" stopColor="var(--rs-crest-blue)" />
              <stop offset="100%" stopColor="var(--rs-crest-soft)" />
            </linearGradient>
          </defs>
          <path
            d="M0,40 C120,40 240,86 360,86 C480,86 600,40 720,40 C840,40 960,86 1080,86 C1200,86 1320,40 1440,40 L1440,120 L0,120 Z"
            fill={`url(#${backGradId})`}
          />
          <path
            d="M0,40 C120,40 240,86 360,86 C480,86 600,40 720,40 C840,40 960,86 1080,86 C1200,86 1320,40 1440,40"
            fill="none"
            stroke={`url(#${crestBackId})`}
            strokeWidth="1.5"
          />
        </svg>
      </div>

      <div className="resume-wave-layer resume-wave-front">
        <svg className="resume-wave-svg" viewBox="0 0 1440 120" preserveAspectRatio="none">
          <defs>
            <linearGradient id={frontGradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--rs-wave-2-a)" />
              <stop offset="18%" stopColor="var(--rs-wave-2-b)" />
              <stop offset="34%" stopColor="var(--rs-wave-2-c)" />
              <stop offset="50%" stopColor="var(--rs-wave-2-a)" />
              <stop offset="68%" stopColor="var(--rs-wave-2-b)" />
              <stop offset="84%" stopColor="var(--rs-wave-2-c)" />
              <stop offset="100%" stopColor="var(--rs-wave-2-a)" />
            </linearGradient>
            <linearGradient id={crestFrontId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--rs-crest-edge)" />
              <stop offset="18%" stopColor="var(--rs-crest-blue)" />
              <stop offset="34%" stopColor="var(--rs-crest-red)" />
              <stop offset="50%" stopColor="var(--rs-crest-edge)" />
              <stop offset="68%" stopColor="var(--rs-crest-blue)" />
              <stop offset="84%" stopColor="var(--rs-crest-red)" />
              <stop offset="100%" stopColor="var(--rs-crest-edge)" />
            </linearGradient>
          </defs>
          <path
            d="M0,78 C120,78 240,34 360,34 C480,34 600,78 720,78 C840,78 960,34 1080,34 C1200,34 1320,78 1440,78 L1440,120 L0,120 Z"
            fill={`url(#${frontGradId})`}
          />
          <path
            d="M0,78 C120,78 240,34 360,34 C480,34 600,78 720,78 C840,78 960,34 1080,34 C1200,34 1320,78 1440,78"
            fill="none"
            stroke={`url(#${crestFrontId})`}
            strokeWidth="2"
          />
        </svg>
      </div>
    </div>
  );
}

/** The banner. Its staircase builds itself once, right after it appears. */
function Resume({ children, plain = false }: { children: ReactNode; plain?: boolean }) {
  const [built, setBuilt] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => setBuilt(true)));
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <section className={`resume${plain ? " resume-plain" : ""}`} aria-label="Continue where you left off" data-build={built ? "done" : "pending"}>
      <LiquidWaveBackdrop />
      {children}
    </section>
  );
}

export default function ContinueLearning() {
  const { data: session, status } = useSession();
  const user = session?.user as { id?: string; email?: string | null } | undefined;
  const userId = user?.id ?? user?.email ?? null;

  const [ready, setReady] = useState(false);
  const [local, setLocal] = useState<LastLesson | null>(null);
  const [items, setItems] = useState<ResumeItem[] | null>(null);
  const [loaded, setLoaded] = useState(false);

  // Paint the fastest guess on mount so there is no layout jump.
  useEffect(() => {
    setLocal(readLocal());
    const cached = userId ? readResumeCache(userId) : null;
    if (cached) setItems(cached);
    setReady(true);
  }, [userId]);

  // If signed in, fetch the authoritative answer from the server.
  useEffect(() => {
    if (status !== "authenticated" || !userId) {
      if (status === "unauthenticated") {
        setItems(null);
        setLoaded(true);
      }
      return;
    }

    let cancelled = false;
    fetchResume()
      .then((fresh) => {
        if (cancelled) return;
        setItems(fresh);
        writeResumeCache(userId, fresh);
      })
      .catch(() => {
        // Network failure: keep the cached paint.
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [status, userId]);

  if (!ready) return null;

  const signedIn = status === "authenticated";
  const showServer = (signedIn || status === "loading") && items && items.length > 0;

  if (showServer) {
    const [main, ...more] = items!;
    return (
      <Resume>
        <Staircase
          size="strip"
          steps={main.total}
          done={main.completed}
          label={`${main.completed} of ${main.total} lessons complete in ${main.courseTitle}`}
        />
        <div className="resume-text">
          <p className="resume-label">Continue where you left off</p>
          <h2 className="resume-title">{main.lessonTitle}</h2>
          <p className="resume-sub">
            {main.courseTitle}, lesson {main.lessonOrder}. <strong>{main.completed}</strong> of {main.total} lessons complete.
          </p>
        </div>
        <Link className="button button-primary" href={main.href}>
          Continue
        </Link>

        {more.length > 0 && (
          <div className="resume-more">
            <p className="resume-more-title">Also in progress</p>
            {more.map((item) => (
              <Link key={item.slug} href={item.href} className="resume-also">
                <Staircase
                  size="mini"
                  steps={item.total}
                  done={item.completed}
                  label={`${item.completed} of ${item.total} lessons complete`}
                />
                <span>
                  <strong>{item.courseTitle}</strong>
                  <small>{item.percent >= 100 ? "Completed" : `Next: lesson ${item.lessonOrder}, ${item.lessonTitle}`}</small>
                </span>
                <span className="resume-pct">{item.percent}%</span>
              </Link>
            ))}
          </div>
        )}
      </Resume>
    );
  }

  // No server progress to go on (signed out, or nothing completed yet): use this browser's memory.
  const waiting = signedIn && !loaded;
  if (!local || waiting) return null;

  return (
    <Resume plain>
      <div className="resume-text">
        <p className="resume-label">Continue where you left off</p>
        <h2 className="resume-title">{local.videoTitle}</h2>
        <p className="resume-sub">{local.courseTitle}</p>
        {status === "unauthenticated" && (
          <button type="button" className="resume-nudge" onClick={() => signIn(undefined, { callbackUrl: window.location.pathname })}>
            Sign in to keep your place on every device
          </button>
        )}
      </div>
      <Link className="button button-primary" href={local.href ?? (local.order ? `/courses/${local.slug}?lesson=${local.order}` : `/courses/${local.slug}`)}>
        Continue
      </Link>
    </Resume>
  );
}
