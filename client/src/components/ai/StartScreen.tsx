"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  DEFAULT_BRIEF,
  TASKS,
  compile,
  deckWaitText,
  isReady,
  sceneCountFor,
  type Audience,
  type BriefState,
  type TaskId,
  type Voice,
} from "./briefs";
import type { CourseOption, Outgoing } from "./types";

const PREFS_KEY = "ax-brief-prefs";

function Field({ label, hint, wide, children }: { label: string; hint?: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={`ax-field${wide ? " ax-field-wide" : ""}`}>
      <span className="ax-label">{label}</span>
      {children}
      {hint ? <span className="ax-hint">{hint}</span> : null}
    </label>
  );
}

function Seg<T extends string | number | boolean>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="ax-seg ax-seg-field" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? "on" : ""}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const AUDIENCES: Array<{ value: Audience; label: string }> = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
];
const VOICES: Array<{ value: Voice; label: string }> = [
  { value: "english", label: "Simple English" },
  { value: "hinglish", label: "Hinglish" },
];
const SUBMIT: Record<TaskId, string> = {
  deck: "Create scene deck",
  plan: "Create lecture plan",
  course: "Create course",
  roadmap: "Create roadmap",
  notes: "Write notes",
};

interface StartProps {
  courses: CourseOption[];
  disabled: boolean;
  prefill?: { task: TaskId; topic?: string; nonce: number } | null;
  onSubmit: (out: Outgoing) => void;
}

export default function StartScreen({ courses, disabled, prefill, onSubmit }: StartProps) {
  const [task, setTask] = useState<TaskId>("deck");
  const [b, setB] = useState<BriefState>(DEFAULT_BRIEF);
  const autoTopic = useRef("");

  // Remember how you like to work.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
      if (saved) setB((p) => ({ ...p, audience: saved.audience ?? p.audience, minutes: saved.minutes ?? p.minutes, voice: saved.voice ?? p.voice, liveCoding: saved.liveCoding ?? p.liveCoding }));
    } catch {}
  }, []);

  useEffect(() => {
    if (!prefill) return;
    setTask(prefill.task);
    if (prefill.topic) setB((p) => ({ ...p, topic: prefill.topic! }));
  }, [prefill]);

  const set = <K extends keyof BriefState>(k: K, v: BriefState[K]) => setB((p) => ({ ...p, [k]: v }));

  const course = courses.find((c) => c.id === b.courseId);
  const usesLecture = task === "deck" || task === "plan" || task === "notes";
  const chosenVideo = course?.videos.find((v) => v.id === b.videoId);

  function pickCourse(id: string) {
    setB((p) => ({ ...p, courseId: id, videoId: "" }));
  }
  function pickVideo(id: string) {
    const video = course?.videos.find((v) => v.id === id);
    setB((p) => {
      const blank = !p.topic.trim() || p.topic === autoTopic.current;
      if (video && blank) {
        autoTopic.current = video.title;
        return { ...p, videoId: id, topic: video.title };
      }
      return { ...p, videoId: id };
    });
  }

  const out = useMemo(() => compile(task, b, courses), [task, b, courses]);
  const ready = isReady(task, b);

  function submit() {
    if (!ready || disabled) return;
    if (task === "deck" || task === "plan") {
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify({ audience: b.audience, minutes: b.minutes, voice: b.voice, liveCoding: b.liveCoding }));
      } catch {}
    }
    onSubmit(out);
  }

  const lecturePicker = (
    <>
      <Field label="Course" hint={courses.length ? undefined : "No courses yet. You can still describe a standalone lecture."}>
        <select value={b.courseId} onChange={(e) => pickCourse(e.target.value)}>
          <option value="">Not part of a course</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Lecture" hint={chosenVideo?.hasNotes ? "Your existing notes for this lecture will be used." : undefined}>
        <select value={b.videoId} onChange={(e) => pickVideo(e.target.value)} disabled={!course}>
          <option value="">{course ? "Choose a lecture" : "Choose a course first"}</option>
          {course?.videos.map((v) => (
            <option key={v.id} value={v.id}>
              {v.order}. {v.title}
            </option>
          ))}
          {course && <option value="new">A new lecture, not in the course yet</option>}
        </select>
      </Field>
    </>
  );

  const scenes = sceneCountFor(b.minutes, b.liveCoding);

  return (
    <div className="ax-start">
      <div className="ax-start-head">
        <h1>What are we making?</h1>
        <p>Pick one, answer a few questions, and the assistant takes it from there.</p>
      </div>

      <div className="ax-seg ax-seg-tasks" role="tablist" aria-label="What to make">
        {TASKS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={t.id === task} className={t.id === task ? "on" : ""} onClick={() => setTask(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <p className="ax-task-blurb">{TASKS.find((t) => t.id === task)?.blurb}</p>

      <form
        className="ax-form"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {usesLecture && lecturePicker}

        {usesLecture && (
          <Field label={task === "notes" ? "Topic" : "What does this lecture teach?"} wide hint={task === "deck" ? "Be specific. “useState and useEffect” works better than “hooks”." : undefined}>
            <input type="text" value={b.topic} onChange={(e) => set("topic", e.target.value)} placeholder="For example, React Hooks: useState and useEffect" maxLength={200} />
          </Field>
        )}

        {task === "course" && (
          <Field label="Subject" wide>
            <input type="text" value={b.subject} onChange={(e) => set("subject", e.target.value)} placeholder="For example, Node.js and Express for backend development" maxLength={200} />
          </Field>
        )}

        {task === "roadmap" && (
          <Field label="Goal" wide>
            <input type="text" value={b.goal} onChange={(e) => set("goal", e.target.value)} placeholder="For example, a full-stack web developer" maxLength={200} />
          </Field>
        )}

        {task !== "roadmap" && (
          <Field label="Who is it for">
            <Seg label="Audience" value={b.audience} options={AUDIENCES} onChange={(v) => set("audience", v)} />
          </Field>
        )}

        {(task === "deck" || task === "plan") && (
          <Field label="Length" hint={task === "deck" ? `About ${scenes} scenes` : undefined}>
            <Seg label="Length in minutes" value={b.minutes} options={[10, 15, 20, 30].map((m) => ({ value: m, label: `${m} min` }))} onChange={(v) => set("minutes", v)} />
          </Field>
        )}

        {task === "deck" && (
          <Field label="How it sounds">
            <Seg label="Voice" value={b.voice} options={VOICES} onChange={(v) => set("voice", v)} />
          </Field>
        )}

        {(task === "deck" || task === "plan") && (
          <Field label="Recording">
            <Seg
              label="Recording style"
              value={b.liveCoding}
              options={[
                { value: true, label: "With live coding" },
                { value: false, label: "Slides only" },
              ]}
              onChange={(v) => set("liveCoding", v)}
            />
          </Field>
        )}

        {(task === "deck" || task === "plan") && (
          <Field label="Must cover" wide hint="Optional. One point per line.">
            <textarea rows={2} value={b.mustCover} onChange={(e) => set("mustCover", e.target.value)} placeholder={"Why a normal variable doesn't update the screen\nThe dependency array in useEffect"} maxLength={1200} />
          </Field>
        )}

        {task === "course" && (
          <>
            <Field label="Length">
              <Seg label="Weeks" value={b.weeks} options={[4, 8, 12, 16].map((w) => ({ value: w, label: `${w} weeks` }))} onChange={(v) => set("weeks", v)} />
            </Field>
            <Field label="Lectures a week" hint={`About ${b.weeks * b.perWeek} lectures in total`}>
              <Seg label="Lectures per week" value={b.perWeek} options={[2, 3, 5].map((w) => ({ value: w, label: String(w) }))} onChange={(v) => set("perWeek", v)} />
            </Field>
            <Field label="Teaching language">
              <Seg label="Language" value={b.voice} options={VOICES} onChange={(v) => set("voice", v)} />
            </Field>
            <Field label="Final project" hint="Optional.">
              <input type="text" value={b.project} onChange={(e) => set("project", e.target.value)} placeholder="For example, a REST API with login" maxLength={200} />
            </Field>
          </>
        )}

        {task === "roadmap" && (
          <>
            <Field label="Length">
              <Seg label="Months" value={b.months} options={[3, 6, 9, 12].map((m) => ({ value: m, label: `${m} months` }))} onChange={(v) => set("months", v)} />
            </Field>
            <Field label="Time you can give">
              <Seg label="Hours a week" value={b.hours} options={[5, 10, 15, 20].map((h) => ({ value: h, label: `${h} hrs/week` }))} onChange={(v) => set("hours", v)} />
            </Field>
            <Field label="Starting point" wide>
              <Seg
                label="Starting point"
                value={b.level}
                options={["Complete beginner", "Knows the basics", "Has built small projects"].map((l) => ({ value: l, label: l }))}
                onChange={(v) => set("level", v)}
              />
            </Field>
          </>
        )}

        {task === "notes" && (
          <>
            <Field label="Depth">
              <Seg
                label="Depth"
                value={b.depth}
                options={[
                  { value: "revision", label: "One-page revision" },
                  { value: "full", label: "Full notes" },
                ]}
                onChange={(v) => set("depth", v)}
              />
            </Field>
            <Field label="Practice questions">
              <Seg
                label="Practice questions"
                value={b.practice}
                options={[
                  { value: true, label: "Include five" },
                  { value: false, label: "None" },
                ]}
                onChange={(v) => set("practice", v)}
              />
            </Field>
          </>
        )}

        <div className="ax-form-foot">
          <p className="ax-sub">
            {!ready
              ? "Fill in the first field to continue."
              : task === "deck"
                ? `${scenes} scenes, written one by one. Takes ${deckWaitText(b.minutes, b.liveCoding)}.`
                : "Saved to your Library as a draft. Nothing is published."}
          </p>
          <button type="submit" className="ax-btn ax-btn-primary ax-btn-lg" disabled={!ready || disabled}>
            {SUBMIT[task]}
          </button>
        </div>

        {task !== "deck" && ready && (
          <details className="ax-review">
            <summary>Review the request</summary>
            <p>{out.message}</p>
          </details>
        )}
      </form>
    </div>
  );
}
