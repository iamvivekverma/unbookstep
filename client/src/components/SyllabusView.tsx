"use client";

import { useMemo, useState } from "react";
import { ArrowRight, Check, ChevronDown, Eye, EyeOff, Hammer, Play, Printer } from "lucide-react";
import type { Syllabus } from "@/lib/syllabus";

type Props = {
  syllabus: Syllabus;
  courseTitle: string;
  courseSlug?: string;
  done: Record<string, boolean>;
  onToggle?: (keys: string[], value: boolean) => void;
  onOpenLesson?: (order: number) => void;
  lessonOrders?: number[];
  /** Which lessons the student has finished, by lesson number. Used to mark a topic "Watched". */
  lessonDone?: Record<number, boolean>;
  /** Editor preview: every module open, no navigation or controls. */
  compact?: boolean;
};

// Tiny, safe inline formatter: **bold** and `code`. Everything is rendered as
// React nodes (never as HTML), so admin-written text can't inject markup.
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong>
        : p.startsWith("`") && p.endsWith("`") ? <code key={i}>{p.slice(1, -1)}</code>
        : <span key={i}>{p}</span>
      )}
    </>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");

export default function SyllabusView({ syllabus, courseTitle, courseSlug, done, onToggle, onOpenLesson, lessonOrders = [], lessonDone = {}, compact = false }: Props) {
  const { modules } = syllabus;
  const interactive = !!onToggle && !compact;

  const stats = useMemo(() => {
    const perModule = modules.map((m) => {
      const d = m.topics.filter((t) => done[t.key]).length;
      return { d, n: m.topics.length, pct: m.topics.length ? Math.round((d / m.topics.length) * 100) : 0 };
    });
    const d = perModule.reduce((a, m) => a + m.d, 0);
    const pct = syllabus.topicCount ? Math.round((d / syllabus.topicCount) * 100) : 0;
    let next: { mi: number; key: string; text: string } | null = null;
    for (let mi = 0; mi < modules.length && !next; mi++) {
      const t = modules[mi].topics.find((x) => !done[x.key]);
      if (t) next = { mi, key: t.key, text: t.text };
    }
    return { perModule, d, pct, next };
  }, [modules, done, syllabus.topicCount]);

  const firstOpen = Math.max(0, modules.findIndex((_, i) => stats.perModule[i].pct < 100));
  const [open, setOpen] = useState<Set<string>>(() => new Set(modules[firstOpen] ? [modules[firstOpen].key] : []));
  const [hideDone, setHideDone] = useState(false);

  const isOpen = (key: string) => compact || open.has(key);
  const toggleOpen = (key: string) =>
    setOpen((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });

  function jumpTo(id: string, openKey?: string) {
    if (openKey) setOpen((s) => new Set(s).add(openKey));
    window.setTimeout(() => document.getElementById(`sy-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
  }

  if (!modules.length) {
    return <div className="sy-empty"><strong>No syllabus yet</strong><span>Add modules with “## Module title” and topics with “- Topic”.</span></div>;
  }

  const R = 34, C = 2 * Math.PI * R;

  return (
    <div className={`sy${compact ? " sy-compact" : ""}`} data-course={courseSlug}>
      {!compact ? (
        <section className="sy-hero">
          <div className="sy-ring" role="img" aria-label={`${stats.pct}% of topics complete`}>
            <svg viewBox="0 0 84 84" width="84" height="84">
              <circle cx="42" cy="42" r={R} className="sy-ring-track" />
              <circle cx="42" cy="42" r={R} className="sy-ring-fill" strokeDasharray={C} strokeDashoffset={C * (1 - stats.pct / 100)} />
            </svg>
            <span>{stats.pct}%</span>
          </div>
          <div className="sy-hero-copy">
            <span className="eyebrow">Course roadmap</span>
            <h2>{courseTitle} syllabus</h2>
            <p>{syllabus.overview || "Everything you will learn, in the order you will learn it."}</p>
            <div className="sy-chips">
              <span>{modules.length} modules</span>
              <span>{syllabus.topicCount} topics</span>
              {syllabus.projectCount ? <span>{syllabus.projectCount} projects</span> : null}
              <span>{stats.d} done</span>
            </div>
          </div>
          {stats.next ? (
            <button type="button" className="sy-next" onClick={() => jumpTo(stats.next!.key, modules[stats.next!.mi].key)}>
              <small>{stats.d ? "Up next" : "Start here"}</small>
              <strong>{stats.next.text}</strong>
              <span>{modules[stats.next.mi].title} <ArrowRight size={14} /></span>
            </button>
          ) : (
            <div className="sy-next sy-next-done"><small>Complete</small><strong>You finished the whole syllabus.</strong><span>Time to build something of your own.</span></div>
          )}
        </section>
      ) : null}

      {!compact ? (
        <div className="sy-toolbar">
          <button type="button" onClick={() => setOpen(new Set(modules.map((m) => m.key)))}>Expand all</button>
          <button type="button" onClick={() => setOpen(new Set())}>Collapse all</button>
          <button type="button" onClick={() => setHideDone((v) => !v)} aria-pressed={hideDone}>
            {hideDone ? <Eye size={14} /> : <EyeOff size={14} />} {hideDone ? "Show completed" : "Hide completed"}
          </button>
          <button type="button" onClick={() => window.print()}><Printer size={14} /> Print</button>
        </div>
      ) : null}

      <div className="sy-layout">
        {!compact ? (
          <nav className="sy-nav" aria-label="Syllabus modules">
            {modules.map((m, i) => (
              <button key={m.key} type="button" onClick={() => jumpTo(m.key, m.key)} data-done={stats.perModule[i].pct === 100}>
                <span>{stats.perModule[i].pct === 100 ? <Check size={12} /> : pad(m.index)}</span>
                <em>{m.title.replace(/^Module\s*\d+\s*[—–:-]\s*/i, "")}</em>
                <small>{stats.perModule[i].pct}%</small>
              </button>
            ))}
          </nav>
        ) : null}

        <div className="sy-modules">
          {modules.map((m, i) => {
            const s = stats.perModule[i];
            const complete = s.n > 0 && s.d === s.n;
            const topics = hideDone ? m.topics.filter((t) => !done[t.key]) : m.topics;
            let lastGroup: string | null = null;
            return (
              <article key={m.key} id={`sy-${m.key}`} className={`sy-module${isOpen(m.key) ? " is-open" : ""}${complete ? " is-complete" : ""}`}>
                <button type="button" className="sy-module-head" aria-expanded={isOpen(m.key)} onClick={() => !compact && toggleOpen(m.key)}>
                  <span className="sy-index">{complete ? <Check size={16} /> : pad(m.index)}</span>
                  <span className="sy-module-title">
                    <strong><Inline text={m.title} /></strong>
                    {m.meta ? <small>{m.meta}</small> : null}
                  </span>
                  <span className="sy-module-count">{s.d}/{s.n}</span>
                  {!compact ? <ChevronDown className="sy-chev" size={18} /> : null}
                </button>
                <div className="sy-bar" aria-hidden="true"><span style={{ width: `${s.pct}%` }} /></div>
                <div className="sy-module-body">
                  {m.summary ? <p className="sy-summary"><Inline text={m.summary} /></p> : null}
                  {interactive && m.topics.length ? (
                    <button type="button" className="sy-markall" onClick={() => onToggle!(m.topics.map((t) => t.key), !complete)}>
                      {complete ? "Clear module" : "Mark module complete"}
                    </button>
                  ) : null}
                  <ul className="sy-topics">
                    {topics.map((t) => {
                      const showGroup = t.group && t.group !== lastGroup;
                      lastGroup = t.group;
                      const isDone = !!done[t.key];
                      // Every linked lesson that exists in this course. A topic can cover several.
                      const linked = t.lessons.filter((n) => lessonOrders.includes(n));
                      const canOpen = linked.length > 0 && !!onOpenLesson;
                      // Ticking a topic and finishing its lessons are separate things; this just shows the second one.
                      const watched = linked.length > 0 && linked.every((n) => lessonDone[n]);
                      return (
                        <li key={t.key} id={`sy-${t.key}`} className={isDone ? "is-done" : ""}>
                          {showGroup ? <div className="sy-group">{t.group}</div> : null}
                          <div className="sy-topic">
                            <button type="button" role="checkbox" aria-checked={isDone} aria-label={`Mark “${t.text}” ${isDone ? "incomplete" : "complete"}`} className="sy-check" disabled={!interactive} onClick={() => onToggle?.([t.key], !isDone)}>
                              {isDone ? <Check size={13} strokeWidth={3} /> : null}
                            </button>
                            <span className="sy-topic-text"><Inline text={t.text} /></span>
                            {t.isProject ? <span className="sy-badge"><Hammer size={12} /> Project</span> : null}
                            {canOpen ? linked.map((n) => <button key={n} type="button" className="sy-lesson" onClick={() => onOpenLesson!(n)}><Play size={11} /> Lesson {n}</button>) : null}
                            {canOpen && watched ? <span className="sy-watched" title="You have finished every lesson for this topic">Watched</span> : null}
                          </div>
                        </li>
                      );
                    })}
                    {!topics.length ? <li className="sy-allclear">All topics in this module are complete.</li> : null}
                  </ul>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
