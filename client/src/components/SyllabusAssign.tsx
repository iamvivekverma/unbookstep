"use client";

import { useMemo, useState } from "react";
import { parseSyllabus } from "@/lib/syllabus";
import {
  addTopic,
  analyzeSyllabus,
  buildFromLessons,
  fillInOrder,
  setTopicLessons,
  suggestByTitle,
  type IssueLevel,
  type LessonRef,
} from "@/lib/syllabusTools";
import { useConfirm } from "./ConfirmDialog";

/**
 * Connect a course's lessons (videos) to its syllabus topics by picking from a list,
 * instead of typing [v3] by hand. Every change rewrites exactly one line of the
 * syllabus text, so the text on the left always stays the source of truth.
 */
interface Props {
  value: string;
  onChange: (value: string) => void;
  lessons: LessonRef[];
  courseTitle: string;
}

const LEVEL_LABEL: Record<IssueLevel, string> = { error: "Fix", warning: "Check", info: "Note" };

export default function SyllabusAssign({ value, onChange, lessons, courseTitle }: Props) {
  const syllabus = useMemo(() => parseSyllabus(value), [value]);
  const analysis = useMemo(() => analyzeSyllabus(syllabus, lessons), [syllabus, lessons]);
  const [suggesting, setSuggesting] = useState(false);
  const [newTopicModule, setNewTopicModule] = useState(0);
  const [notice, setNotice] = useState("");
  const confirmDialog = useConfirm();

  const byOrder = useMemo(() => new Map(lessons.map((l) => [l.order, l])), [lessons]);
  const suggestions = useMemo(() => (suggesting ? suggestByTitle(syllabus, lessons) : []), [suggesting, syllabus, lessons]);
  const topicAt = useMemo(() => new Map(syllabus.modules.flatMap((m) => m.topics).map((t) => [t.line, t])), [syllabus]);

  if (!lessons.length) {
    return (
      <div className="sx">
        <div className="sx-empty">
          <strong>This course has no lessons yet.</strong>
          <p>Add the lessons first. Then come back here and link each one to the topic it teaches.</p>
        </div>
      </div>
    );
  }

  const targetModule = Math.min(newTopicModule, Math.max(0, syllabus.modules.length - 1));
  const hasAnyTopics = syllabus.topicCount > 0;
  const pct = Math.round((analysis.placed / analysis.total) * 100);
  const label = (n: number) => {
    const l = byOrder.get(n);
    if (!l) return `Lesson ${n}`;
    return `Lesson ${n} · ${l.title}${l.isPublished === false ? " (Draft)" : ""}`;
  };

  function say(text: string) {
    setNotice(text);
    window.setTimeout(() => setNotice((cur) => (cur === text ? "" : cur)), 4000);
  }

  function setLessons(line: number, orders: number[]) {
    onChange(setTopicLessons(value, line, orders));
  }

  function runFill() {
    const r = fillInOrder(value, lessons);
    if (!r.assigned) return say("Nothing to fill in. Every topic already has a lesson, or every lesson is placed.");
    onChange(r.md);
    say(`Linked ${r.assigned} topic${r.assigned === 1 ? "" : "s"}.${r.lessonsLeft ? ` ${r.lessonsLeft} lesson${r.lessonsLeft === 1 ? "" : "s"} still need a topic.` : ""}`);
  }

  async function startFromLessons() {
    if (value.trim()) {
      const ok = await confirmDialog({
        title: "Rebuild Syllabus",
        message: "Replace the current syllabus with one built from your lessons? Your wording will be lost.",
        confirmText: "Replace",
        danger: true,
      });
      if (!ok) return;
    }
    onChange(buildFromLessons(lessons, { title: courseTitle }));
    say("Built from your lessons. Rename the modules and reword the topics as you like.");
  }

  function acceptAll() {
    let out = value;
    for (const s of suggestions) out = setTopicLessons(out, s.line, [s.order]);
    onChange(out);
    say(`Linked ${suggestions.length} topic${suggestions.length === 1 ? "" : "s"} by title.`);
  }

  const options = (current: number[]) => {
    const used = new Set(analysis.usage.keys());
    const free = lessons.filter((l) => !used.has(l.order) && !current.includes(l.order));
    const taken = lessons.filter((l) => used.has(l.order) && !current.includes(l.order));
    return { free, taken };
  };

  return (
    <div className="sx">
      <div className="sx-summary">
        <div className="sx-summary-top">
          <strong>
            {analysis.placed} of {analysis.total} lessons are in the syllabus
          </strong>
          <span className={`sx-status ${analysis.ok ? "is-ok" : "is-attn"}`}>{analysis.ok ? "All set" : "Needs a look"}</span>
        </div>
        <div className="sx-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Lessons placed">
          <i style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="sx-actions">
        <button type="button" onClick={runFill} title="Give each topic that has no lesson the next lesson that is not used yet, in order. Projects are skipped.">
          Fill in order
        </button>
        <button type="button" className={suggesting ? "on" : ""} onClick={() => setSuggesting((s) => !s)} title="Match topics to lessons by the words in their titles">
          Suggest by title
        </button>
        <button type="button" onClick={startFromLessons} title="Start a syllabus from your lessons, already linked">
          Start from my lessons
        </button>
      </div>
      {notice && (
        <p className="sx-notice" role="status">
          {notice}
        </p>
      )}

      {suggesting && (
        <section className="sx-section">
          <h4>Suggested matches</h4>
          {suggestions.length === 0 ? (
            <p className="sx-muted">No confident matches. That happens when topic and lesson titles use different words. Pick from the lists below instead.</p>
          ) : (
            <>
              <ul className="sx-suggest">
                {suggestions.map((s) => (
                  <li key={s.line}>
                    <span>
                      <strong>{s.topic}</strong>
                      <small>
                        → Lesson {s.order} · {s.lessonTitle}
                      </small>
                    </span>
                    <button type="button" onClick={() => setLessons(s.line, [s.order])}>
                      Accept
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" className="sx-primary" onClick={acceptAll}>
                Accept all {suggestions.length}
              </button>
            </>
          )}
        </section>
      )}

      <section className="sx-section">
        <h4>Checks</h4>
        {analysis.issues.length === 0 ? (
          <p className="sx-good">Everything lines up. Every lesson is in the syllabus, in order, with no broken links.</p>
        ) : (
          <ul className="sx-issues">
            {analysis.issues.map((issue) => (
              <li key={issue.id} className={`is-${issue.level}`}>
                <span className="sx-level">{LEVEL_LABEL[issue.level]}</span>
                <span className="sx-issue-text">{issue.message}</span>
                {issue.fix && (
                  <button
                    type="button"
                    onClick={() => {
                      const t = topicAt.get(issue.fix!.line);
                      if (t) setLessons(issue.fix!.line, t.lessons.filter((n) => n !== issue.fix!.remove));
                    }}
                  >
                    {issue.fix.label}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="sx-section">
        <h4>Topics and their lessons</h4>
        {syllabus.modules.length === 0 ? (
          <p className="sx-muted">There are no modules yet. Write one on the left, or press “Start from my lessons”.</p>
        ) : (
          syllabus.modules.map((m) => (
            <div key={m.key} className="sx-module">
              <h5>
                <span>{String(m.index).padStart(2, "0")}</span> {m.title}
              </h5>
              {m.topics.length === 0 && <p className="sx-muted">No topics in this module yet.</p>}
              {m.topics.map((t) => {
                const { free, taken } = options(t.lessons);
                return (
                  <div key={t.key} className="sx-topic">
                    <div className="sx-topic-name">
                      {t.isProject && <em>Project</em>}
                      <span>{t.text}</span>
                    </div>
                    <div className="sx-chips">
                      {t.lessons.length === 0 && <span className="sx-none">{t.isProject ? "No lesson (projects usually have none)" : "No lesson yet"}</span>}
                      {t.lessons.map((n) => (
                        <span key={n} className={`sx-chip${byOrder.has(n) ? "" : " is-broken"}`}>
                          {byOrder.has(n) ? label(n) : `Lesson ${n} does not exist`}
                          <button type="button" aria-label={`Remove lesson ${n} from this topic`} onClick={() => setLessons(t.line, t.lessons.filter((x) => x !== n))}>
                            Remove
                          </button>
                        </span>
                      ))}
                      <select
                        aria-label={`Add a lesson to ${t.text}`}
                        value=""
                        onChange={(e) => {
                          const n = Number(e.target.value);
                          if (n) setLessons(t.line, [...t.lessons, n]);
                        }}
                      >
                        <option value="">Add a lesson…</option>
                        {free.length > 0 && (
                          <optgroup label="Not in the syllabus yet">
                            {free.map((l) => (
                              <option key={l.order} value={l.order}>
                                {l.order} · {l.title}{l.isPublished === false ? " (Draft)" : ""}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {taken.length > 0 && (
                          <optgroup label="Already used by another topic">
                            {taken.map((l) => (
                              <option key={l.order} value={l.order}>
                                {l.order} · {l.title}{l.isPublished === false ? " (Draft)" : ""}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          ))
        )}
      </section>

      {analysis.unplaced.length > 0 && (
        <section className="sx-section">
          <h4>Lessons not in the syllabus yet</h4>
          {syllabus.modules.length > 1 && (
            <label className="sx-newin">
              New topics go in
              <select value={targetModule} onChange={(e) => setNewTopicModule(Number(e.target.value))}>
                {syllabus.modules.map((m, i) => (
                  <option key={m.key} value={i}>
                    {m.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <ul className="sx-unplaced">
            {analysis.unplaced.map((l) => (
              <li key={l.order}>
                <span className="sx-unplaced-name">
                  <b>{l.order}</b> {l.title}
                  {l.isPublished === false ? <span className="studio-draft"> · Draft</span> : null}
                </span>
                {hasAnyTopics && (
                  <select
                    aria-label={`Put lesson ${l.order} in a topic`}
                    value=""
                    onChange={(e) => {
                      const line = Number(e.target.value);
                      const t = topicAt.get(line);
                      if (t) setLessons(line, [...t.lessons, l.order]);
                    }}
                  >
                    <option value="">Put in a topic…</option>
                    {syllabus.modules.map((m) => (
                      <optgroup key={m.key} label={m.title}>
                        {m.topics.map((t) => (
                          <option key={t.line} value={t.line}>
                            {t.text}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                )}
                {syllabus.modules.length > 0 ? (
                  <button type="button" onClick={() => onChange(addTopic(value, targetModule, l.title, [l.order]))}>
                    New topic
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
          {syllabus.modules.length === 0 ? (
            <p className="sx-muted" style={{ marginTop: 10 }}>
              Create a module first, or click{" "}
              <button type="button" className="studio-link" onClick={startFromLessons}>
                Start from my lessons
              </button>{" "}
              above.
            </p>
          ) : null}
        </section>
      )}
    </div>
  );
}
