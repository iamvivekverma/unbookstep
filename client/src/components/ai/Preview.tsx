"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Markdown from "./Markdown";
import { KIND_LABEL, type Draft } from "./types";
import apiClient from "@/api/client";
import { downloadSceneDeck } from "@/lib/download-deck";

interface PreviewProps {
  draft: Draft;
  busy: boolean;
  onClose: () => void;
  onApprove: (id: string) => void;
  onPublish: (id: string) => void;
}

const STATUS_LABEL: Record<string, string> = { draft: "Draft", approved: "Approved", published: "Published" };

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="ax-pv-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

const List = ({ items }: { items?: string[] }) =>
  items && items.length ? (
    <ul className="ax-pv-list">
      {items.map((t, i) => (
        <li key={i}>{t}</li>
      ))}
    </ul>
  ) : null;

function planToText(p: any): string {
  const out = [p.title, "", `Topic: ${p.topic}`, `Length: ${p.estimatedDuration}`, "", "Hook", p.hook, ""];
  if (p.learningObjectives?.length) out.push("What learners will be able to do", ...p.learningObjectives.map((o: string) => `- ${o}`), "");
  for (const s of p.sections ?? []) {
    out.push(`${s.timestamp ? s.timestamp + "  " : ""}${s.title}`, ...(s.keyPoints ?? []).map((k: string) => `- ${k}`));
    if (s.demonstration) out.push(`Demo: ${s.demonstration}`);
    out.push("");
  }
  if (p.commonMistakes?.length) out.push("Common mistakes", ...p.commonMistakes.map((m: string) => `- ${m}`), "");
  if (p.youtubeTitleSuggestions?.length) out.push("Title ideas", ...p.youtubeTitleSuggestions.map((m: string) => `- ${m}`), "");
  if (p.youtubeDescription) out.push("Description", p.youtubeDescription);
  return out.join("\n");
}

function CoursePreview({ c }: { c: any }) {
  return (
    <>
      <p className="ax-pv-lead">{c.tagline}</p>
      <dl className="ax-pv-facts">
        {[
          ["Audience", c.targetAudience],
          ["Level", c.difficulty ? String(c.difficulty).replace(/^./, (ch: string) => ch.toUpperCase()) : ""],
          ["Duration", c.duration],
          ["Language", c.language],
          ["Starts", c.startDate],
        ]
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k as string}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
      </dl>
      <p className="ax-pv-body">{c.description}</p>
      {c.learningObjectives?.length > 0 && (
        <Section title="What learners will be able to do">
          <List items={c.learningObjectives} />
        </Section>
      )}
      {c.prerequisites?.length > 0 && (
        <Section title="Before starting">
          <List items={c.prerequisites} />
        </Section>
      )}
      {c.modules?.length > 0 && (
        <Section title={`Syllabus, ${c.modules.length} modules`}>
          <ol className="ax-pv-modules">
            {c.modules.map((m: any, i: number) => (
              <li key={i}>
                <strong>{m.title}</strong>
                <ul>
                  {m.topics?.map((t: any, j: number) => (
                    <li key={j}>
                      {t.title}
                      {t.estimatedMinutes ? <span className="ax-sub"> · {t.estimatedMinutes} min</span> : null}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </Section>
      )}
      {c.videos?.length > 0 && (
        <Section title={`Lectures, ${c.videos.length}`}>
          <ol className="ax-pv-videos">
            {c.videos.map((v: any) => (
              <li key={v.order}>
                <span className="ax-pv-num">{v.order}</span>
                <span>{v.title}</span>
              </li>
            ))}
          </ol>
        </Section>
      )}
    </>
  );
}

function PlanPreview({ p }: { p: any }) {
  return (
    <>
      <dl className="ax-pv-facts">
        <div>
          <dt>Topic</dt>
          <dd>{p.topic}</dd>
        </div>
        <div>
          <dt>Length</dt>
          <dd>{p.estimatedDuration}</dd>
        </div>
      </dl>
      <Section title="Opening hook">
        <p className="ax-pv-body">{p.hook}</p>
      </Section>
      {p.learningObjectives?.length > 0 && (
        <Section title="What learners will be able to do">
          <List items={p.learningObjectives} />
        </Section>
      )}
      <Section title="Sections">
        <ol className="ax-pv-modules">
          {p.sections?.map((s: any, i: number) => (
            <li key={i}>
              <strong>
                {s.timestamp ? <span className="ax-pv-time">{s.timestamp}</span> : null}
                {s.title}
              </strong>
              <List items={s.keyPoints} />
              {s.demonstration ? <p className="ax-sub">Demo: {s.demonstration}</p> : null}
            </li>
          ))}
        </ol>
      </Section>
      {p.commonMistakes?.length > 0 && (
        <Section title="Common mistakes">
          <List items={p.commonMistakes} />
        </Section>
      )}
      {p.youtubeTitleSuggestions?.length > 0 && (
        <Section title="Title ideas">
          <List items={p.youtubeTitleSuggestions} />
        </Section>
      )}
      {p.youtubeDescription && (
        <Section title="Description">
          <p className="ax-pv-body ax-pre">{p.youtubeDescription}</p>
        </Section>
      )}
      {p.seoTags?.length > 0 && (
        <Section title="Tags">
          <p className="ax-pv-tags">{p.seoTags.map((t: string) => <span key={t}>{t}</span>)}</p>
        </Section>
      )}
    </>
  );
}

function NotesPreview({ n }: { n: any }) {
  return (
    <>
      <p className="ax-pv-lead">{n.summary}</p>
      {n.takeaways?.length > 0 && (
        <Section title="Key takeaways">
          <List items={n.takeaways} />
        </Section>
      )}
      <Section title="Notes">
        <Markdown content={n.markdownContent ?? ""} />
      </Section>
    </>
  );
}

function DeckPreview({ deck }: { deck: any }) {
  return (
    <div className="ax-sheet-body">
      <dl className="ax-pv-facts">
        <div><dt>Length</dt><dd>{deck.estimatedDuration}</dd></div>
        <div><dt>Audience</dt><dd>{deck.audience}</dd></div>
        <div><dt>Voice</dt><dd>{deck.voice}</dd></div>
        <div><dt>Scenes</dt><dd>{deck.scenes?.length ?? 0}</dd></div>
      </dl>
      {(deck.scenes ?? []).map((scene: any, index: number) => (
        <Section key={`${scene.title}-${index}`} title={`${String(index + 1).padStart(2, "0")} · ${scene.kind || "Scene"} · ${scene.title}`}>
          <List items={scene.bullets} />
          {scene.script ? <p className="ax-pv-body ax-pre">{scene.script}</p> : null}
        </Section>
      ))}
      {deck.notes?.length ? <Section title="Worth reviewing before recording"><List items={deck.notes} /></Section> : null}
    </div>
  );
}

export default function Preview({ draft, busy, onClose, onApprove, onPublish }: PreviewProps) {
  const [copied, setCopied] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const isDeck = draft.type === "scene-deck";
  const content = draft.parsedContent ?? {};
  const deckUrl = `${apiClient.baseUrl}/admin/ai/scene-deck/${encodeURIComponent(draft.id)}?preview=1`;

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const copyText = draft.type === "video-plan" ? planToText(content) : draft.type === "notes" ? content.markdownContent : "";

  return (
    <div className="ax-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`ax-sheet${isDeck ? " ax-sheet-deck" : ""}`} role="dialog" aria-modal="true" aria-label={draft.title}>
        <header className="ax-sheet-bar">
          <div className="ax-sheet-title">
            <span className="ax-caption">
              {KIND_LABEL[draft.type] ?? "Draft"} · {STATUS_LABEL[draft.status] ?? draft.status}
            </span>
            <h2>{draft.title}</h2>
          </div>
          <div className="ax-sheet-actions">
            {isDeck && (
              <>
                <a className="ax-btn" href={deckUrl} target="_blank" rel="noopener noreferrer">
                  Open in new tab
                </a>
                <button
                  type="button"
                  className="ax-btn"
                  onClick={() => downloadSceneDeck(draft.id, `${draft.title || "scene-deck"}.html`)}
                >
                  Download
                </button>
              </>
            )}
            {copyText ? (
              <button
                type="button"
                className="ax-btn"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(copyText);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1600);
                  } catch {}
                }}
              >
                {copied ? "Copied" : "Copy"}
              </button>
            ) : null}
            {!isDeck && draft.status === "draft" && (
              <button type="button" className="ax-btn" onClick={() => onApprove(draft.id)}>
                Approve
              </button>
            )}
            {draft.type === "course" && draft.status !== "published" && (
              <button type="button" className="ax-btn ax-btn-primary" disabled={busy} onClick={() => onPublish(draft.id)}>
                {busy ? "Publishing" : "Publish"}
              </button>
            )}
            <button ref={closeRef} type="button" className="ax-btn" onClick={onClose}>
              Close
            </button>
          </div>
        </header>

        {isDeck ? <DeckPreview deck={content} /> : (
          <div className="ax-sheet-body">
            {draft.type === "course" && <CoursePreview c={content} />}
            {draft.type === "video-plan" && <PlanPreview p={content} />}
            {draft.type === "notes" && <NotesPreview n={content} />}
            {!["course", "video-plan", "notes"].includes(draft.type) && <PlanPreview p={content} />}
          </div>
        )}
      </div>
    </div>
  );
}
