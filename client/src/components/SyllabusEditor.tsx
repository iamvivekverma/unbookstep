"use client";

import { useMemo, useRef, useState } from "react";
import { Save } from "lucide-react";
import SyllabusView from "./SyllabusView";
import SyllabusAssign from "./SyllabusAssign";
import type { LessonRef } from "@/lib/syllabusTools";
import { MAX_SYLLABUS_CHARS, SYLLABUS_TEMPLATE, parseSyllabus } from "@/lib/syllabus";
import { useConfirm } from "./ConfirmDialog";

type Props = {
  value: string;
  onChange: (value: string) => void;
  onSave: () => void;
  saving: boolean;
  courseTitle: string;
  /** The course's lessons (videos), so topics can be linked to them from a list. */
  lessons: LessonRef[];
};

const SNIPPETS = {
  module: "\n## New module\n> 2 weeks · Beginner\nOne-line summary of this module.\n- First topic\n",
  group: "### Group name\n",
  topic: "- New topic\n",
  project: "- Project: Build something real\n",
};

export default function SyllabusEditor({ value, onChange, onSave, saving, courseTitle, lessons }: Props) {
  const confirmDialog = useConfirm();
  // Narrow screens show one view at a time (pane). Wide screens always show the writing box,
  // and "side" decides whether the other half is the lesson assigner or the student preview.
  const [pane, setPane] = useState<"write" | "assign" | "preview">("write");
  const [side, setSide] = useState<"assign" | "preview">("assign");
  const ref = useRef<HTMLTextAreaElement>(null);
  const parsed = useMemo(() => parseSyllabus(value), [value]);
  const tooLong = value.length > MAX_SYLLABUS_CHARS;

  function insert(snippet: string) {
    const el = ref.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? start;
    const before = value.slice(0, start);
    const lead = before && !before.endsWith("\n") ? "\n" : "";
    onChange(before + lead + snippet + value.slice(end));
    const pos = (before + lead + snippet).length;
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(pos, pos); });
  }

  return (
    <div className="sy-editor">
      <div className="admin-section-head">
        <div><span className="eyebrow">Syllabus</span><h3>Course syllabus (Markdown)</h3></div>
        <button type="button" className="admin-primary" onClick={onSave} disabled={saving || tooLong}>
          <Save size={15} /> {saving ? "Saving…" : "Save syllabus"}
        </button>
      </div>

      <div className="sy-editor-bar">
        <button type="button" onClick={() => insert(SNIPPETS.module)}>+ Module</button>
        <button type="button" onClick={() => insert(SNIPPETS.group)}>+ Group</button>
        <button type="button" onClick={() => insert(SNIPPETS.topic)}>+ Topic</button>
        <button type="button" onClick={() => insert(SNIPPETS.project)}>+ Project</button>
        <button
          type="button"
          onClick={async () => {
            if (value.trim()) {
              const ok = await confirmDialog({
                title: "Starter Template",
                message: "Replace the current syllabus with the starter template?",
                confirmText: "Replace",
                danger: true,
              });
              if (!ok) return;
            }
            onChange(SYLLABUS_TEMPLATE);
          }}
        >
          Starter template
        </button>
        <span className={`sy-editor-count${tooLong ? " is-over" : ""}`}>
          {parsed.modules.length} modules · {parsed.topicCount} topics · {value.length.toLocaleString()}/{MAX_SYLLABUS_CHARS.toLocaleString()}
        </span>
      </div>

      <details className="sy-help">
        <summary>Formatting guide</summary>
        <ul>
          <li><code>## Module title</code> starts a module · <code>&gt; 3 weeks · Beginner</code> adds a meta line · a plain line is the summary</li>
          <li><code>- Topic</code> is a tick-able topic · <code>- Project: …</code> marks a project · <code>### Group</code> groups topics</li>
          <li><code>[v2]</code> at the end of a topic links it to lesson (session) 2 · <code>[v2] [v3]</code> for a topic that takes two · <code>[v2-4]</code> for a run · <code>**bold**</code> and <code>`code`</code> work inside text</li>
          <li>You never have to type those. Open <strong>Assign lessons</strong> and pick from your list; it also checks nothing is missed or out of order.</li>
          <li>Students&rsquo; progress is saved per topic. If you reword a topic, its ticks reset; reordering it or changing its lessons keeps them.</li>
        </ul>
      </details>

      <div className="sy-editor-tabs" role="tablist" aria-label="Editor view">
        <button type="button" role="tab" aria-selected={pane === "write"} className={`sy-tab-write${pane === "write" ? " on" : ""}`} onClick={() => setPane("write")}>Write</button>
        <button type="button" role="tab" aria-selected={pane === "assign"} className={pane === "assign" ? "on" : ""} onClick={() => { setPane("assign"); setSide("assign"); }}>Assign lessons</button>
        <button type="button" role="tab" aria-selected={pane === "preview"} className={pane === "preview" ? "on" : ""} onClick={() => { setPane("preview"); setSide("preview"); }}>Preview</button>
      </div>

      <div className="sy-editor-grid" data-pane={pane} data-side={side}>
        <textarea
          ref={ref}
          className="sy-editor-input"
          value={value}
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Write the syllabus in Markdown, or click “Starter template”."
          aria-label="Syllabus Markdown"
        />
        <div className="sy-editor-assign" aria-label="Assign lessons to topics">
          <SyllabusAssign value={value} onChange={onChange} lessons={lessons} courseTitle={courseTitle} />
        </div>
        <div className="sy-editor-preview" aria-label="Live preview">
          <div className="sy-editor-preview-label">Live preview — what students see</div>
          <SyllabusView syllabus={parsed} courseTitle={courseTitle} done={{}} compact />
        </div>
      </div>
    </div>
  );
}
