"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import ArtifactCard from "./ai/ArtifactCard";
import Composer from "./ai/Composer";
import Markdown from "./ai/Markdown";
import Preview from "./ai/Preview";
import StartScreen from "./ai/StartScreen";
import type { TaskId } from "./ai/briefs";
import apiClient, { ApiClientError } from "@/api/client";
import { useConfirm } from "./ConfirmDialog";
import { downloadSceneDeck } from "@/lib/download-deck";
import {
  KIND_LABEL,
  type Artifact,
  type Conversation,
  type CourseOption,
  type Draft,
  type Message,
  type Outgoing,
  type StreamEvent,
} from "./ai/types";

interface AdminAIProps {
  adminEmail: string;
}

interface Live {
  status: { label: string; value?: number } | null;
  artifacts: Artifact[];
  text: string;
  startedAt: number;
}

function relativeTime(dateStr: string): string {
  const then = Date.parse(dateStr.endsWith("Z") ? dateStr : dateStr.replace(" ", "T") + "Z");
  if (!Number.isFinite(then)) return "";
  const mins = Math.floor((Date.now() - then) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(then).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - since) / 1000));
  return <span className="ax-sub">{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</span>;
}

const FILTERS: Array<{ id: string; label: string }> = [
  { id: "all", label: "All" },
  { id: "scene-deck", label: "Scene decks" },
  { id: "video-plan", label: "Lecture plans" },
  { id: "course", label: "Courses" },
  { id: "notes", label: "Study notes" },
];

export default function AdminAI({ adminEmail }: AdminAIProps) {
  const confirmDialog = useConfirm();
  const [view, setView] = useState<"chats" | "library">("chats");
  const [filter, setFilter] = useState("all");
  const [sideOpen, setSideOpen] = useState(false);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [live, setLive] = useState<Live | null>(null);
  const [error, setError] = useState("");
  const [lastRequest, setLastRequest] = useState<Outgoing | null>(null);
  const [prefill, setPrefill] = useState<{ task: TaskId; topic?: string; nonce: number } | null>(null);

  const [preview, setPreview] = useState<Draft | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [notice, setNotice] = useState("");

  const abortRef = useRef<AbortController | null>(null);
  const openAbortRef = useRef<AbortController | null>(null);
  const chatEpochRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId;

  const surfaceError = useCallback((err: unknown, fallback: string) => {
    setNotice(err instanceof ApiClientError ? err.message : fallback);
  }, []);

  /* ---------------------------------------------------------------- */
  /* Loading                                                           */
  /* ---------------------------------------------------------------- */

  const loadConversations = useCallback(async () => {
    try {
      const data = await apiClient.request<{ conversations: Conversation[] }>("/admin/ai/conversations");
      setConversations(data.conversations ?? []);
    } catch (err) {
      surfaceError(err, "Could not load conversation history.");
    }
  }, [surfaceError]);

  const loadDrafts = useCallback(async () => {
    try {
      const data = await apiClient.request<{ drafts: Draft[] }>("/admin/ai/drafts");
      setDrafts(data.drafts ?? []);
    } catch (err) {
      surfaceError(err, "Could not load draft library.");
    }
  }, [surfaceError]);

  useEffect(() => {
    loadConversations();
    loadDrafts();
    apiClient.request<{ courses: CourseOption[] }>("/admin/ai/context")
      .then((data) => setCourses(data.courses ?? []))
      .catch((err) => surfaceError(err, "Could not load course context."));
  }, [loadConversations, loadDrafts, surfaceError]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  // Follow the conversation as it grows. The start screen stays where it is.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && (messages.length > 0 || live)) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, live?.text, live?.status?.label, live?.artifacts.length, error]);

  /* ---------------------------------------------------------------- */
  /* Conversations                                                     */
  /* ---------------------------------------------------------------- */

  function newChat() {
    chatEpochRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    openAbortRef.current?.abort();
    openAbortRef.current = null;
    setStreaming(false);
    setLoadingMessages(false);
    setView("chats");
    setActiveId(null);
    setMessages([]);
    setInput("");
    setError("");
    setLive(null);
    setSideOpen(false);
  }

  async function openConversation(id: string) {
    if (streaming) return;
    const epoch = ++chatEpochRef.current;
    openAbortRef.current?.abort();
    const ctrl = new AbortController();
    openAbortRef.current = ctrl;

    setView("chats");
    setSideOpen(false);
    setActiveId(id);
    setError("");
    setLoadingMessages(true);
    try {
      const data = await apiClient.request<{ messages: Message[] }>(
        `/admin/ai/conversations/${encodeURIComponent(id)}`,
        { signal: ctrl.signal }
      );
      if (epoch !== chatEpochRef.current) return;
      setMessages(data.messages ?? []);
    } catch (err: any) {
      if (err?.name === "AbortError" || epoch !== chatEpochRef.current) return;
      setError("That conversation could not be loaded.");
    } finally {
      if (epoch === chatEpochRef.current) setLoadingMessages(false);
      if (openAbortRef.current === ctrl) openAbortRef.current = null;
    }
  }

  async function deleteConversation(id: string) {
    const ok = await confirmDialog({
      title: "Delete Conversation",
      message: "Delete this conversation? Drafts it created stay in your Library.",
      confirmText: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await apiClient.request(`/admin/ai/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeIdRef.current === id) newChat();
    } catch (err) {
      surfaceError(err, "Could not delete that conversation.");
    }
  }

  /* ---------------------------------------------------------------- */
  /* Sending                                                           */
  /* ---------------------------------------------------------------- */

  const send = useCallback(
    async (out: Outgoing) => {
      if (streaming) return;
      const epoch = chatEpochRef.current;
      setError("");
      setLastRequest(out);
      setView("chats");
      setMessages((prev) => [...prev, { id: `local-u-${Date.now()}`, role: "user", content: out.message }]);
      setStreaming(true);
      setLive({ status: { label: "Starting" }, artifacts: [], text: "", startedAt: Date.now() });

      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const acc = { text: "", artifacts: [] as Artifact[], error: "" };

      const handle = (e: StreamEvent) => {
        if (epoch !== chatEpochRef.current) return;
        switch (e.t) {
          case "meta":
            setActiveId(e.conversationId);
            break;
          case "status":
            setLive((l) => (l ? { ...l, status: { label: e.label, value: e.value ?? l.status?.value } } : l));
            break;
          case "artifact": {
            const a: Artifact = { draftId: e.draftId, kind: e.kind, title: e.title, meta: e.meta, notes: e.notes };
            acc.artifacts.push(a);
            setLive((l) => (l ? { ...l, artifacts: [...l.artifacts, a] } : l));
            break;
          }
          case "text":
            acc.text += e.delta;
            setLive((l) => (l ? { ...l, text: l.text + e.delta, status: null } : l));
            break;
          case "error":
            acc.error = e.message;
            break;
        }
      };

      const parseFrame = (line: string) => {
        if (!line.trim() || epoch !== chatEpochRef.current || ctrl.signal.aborted) return;
        try {
          handle(JSON.parse(line));
        } catch {
          // Ignore malformed stream line
        }
      };

      try {
        const res = await apiClient.fetchRaw("/admin/ai/chat", {
          method: "POST",
          body: JSON.stringify({
            message: out.message,
            conversationId: activeIdRef.current ?? undefined,
            intent: out.intent,
            context: out.context,
          }),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error?.message || `The request failed (${res.status}).`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) {
            buffer += decoder.decode();
            if (buffer.trim()) parseFrame(buffer);
            break;
          }
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) parseFrame(line);
        }
      } catch (err: any) {
        if (epoch !== chatEpochRef.current) return;
        if (err?.name === "AbortError") {
          acc.error = acc.artifacts.length
            ? ""
            : "Stopped. If a deck was already being written, it will still appear in your Library when it finishes.";
        } else {
          acc.error = err?.message || "Something went wrong. Please try again.";
        }
      } finally {
        if (abortRef.current === ctrl) abortRef.current = null;
        if (epoch === chatEpochRef.current) {
          if (acc.text || acc.artifacts.length) {
            setMessages((prev) => [
              ...prev,
              { id: `local-a-${Date.now()}`, role: "assistant", content: acc.text, artifacts: acc.artifacts },
            ]);
          }
          setError(acc.error);
          setLive(null);
          setStreaming(false);
        }
        void loadConversations();
        void loadDrafts();
      }
    },
    [streaming, loadConversations, loadDrafts]
  );

  function sendFromComposer() {
    const text = input.trim();
    if (!text) return;
    setInput("");
    send({ message: text });
  }

  /* ---------------------------------------------------------------- */
  /* Drafts                                                            */
  /* ---------------------------------------------------------------- */

  async function openDraft(id: string) {
    try {
      const data = await apiClient.request<{ draft: Draft }>(`/admin/ai/drafts/${encodeURIComponent(id)}`);
      setPreview(data.draft);
    } catch {
      setNotice("That draft could not be opened.");
    }
  }

  async function approveDraft(id: string) {
    try {
      await apiClient.request(`/admin/ai/drafts/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "approved" }),
      });
      setNotice("Approved");
      setPreview((p) => (p && p.id === id ? { ...p, status: "approved" } : p));
      void loadDrafts();
    } catch (err) {
      surfaceError(err, "Could not approve this draft.");
    }
  }

  async function publishDraft(id: string) {
    const ok = await confirmDialog({
      title: "Publish Course",
      message: "Publish this course to Un BookStep? It becomes visible on the platform.",
      confirmText: "Publish",
    });
    if (!ok) return;
    setPublishing(true);
    try {
      const data = await apiClient.request<{ title: string }>(`/admin/ai/drafts/${encodeURIComponent(id)}/publish`, { method: "POST" });
      setNotice(`“${data.title}” is published`);
      setPreview(null);
      loadDrafts();
    } catch (err: unknown) {
      setNotice(err instanceof ApiClientError ? err.message : "The course could not be published.");
    } finally {
      setPublishing(false);
    }
  }

  async function deleteDraft(id: string) {
    const ok = await confirmDialog({
      title: "Delete Draft",
      message: "Delete this draft?",
      confirmText: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await apiClient.request(`/admin/ai/drafts/${encodeURIComponent(id)}`, { method: "DELETE" });
      setDrafts((prev) => prev.filter((d) => d.id !== id));
      setPreview((p) => (p?.id === id ? null : p));
    } catch (err) {
      surfaceError(err, "Could not delete this draft.");
    }
  }

  /* ---------------------------------------------------------------- */
  /* Derived                                                           */
  /* ---------------------------------------------------------------- */

  const isStart = view === "chats" && !activeId && messages.length === 0 && !streaming && !loadingMessages;
  const activeTitle = conversations.find((c) => c.id === activeId)?.title;
  const visibleDrafts = drafts.filter((d) => filter === "all" || d.type === filter);

  const lastAssistant = [...messages].reverse().find((m) => m.role === "assistant");
  const lastArtifact = lastAssistant?.artifacts?.[lastAssistant.artifacts.length - 1];
  const suggestions: Array<{ label: string; run: () => void }> = [];
  if (!streaming && !error && lastArtifact && messages[messages.length - 1]?.role === "assistant") {
    if (lastArtifact.kind === "video-plan") {
      suggestions.push({
        label: "Build the scene deck for this lecture",
        run: () => {
          const topic = lastArtifact.title;
          newChat();
          setPrefill({ task: "deck", topic, nonce: Date.now() });
        },
      });
    }
    if (lastArtifact.kind === "scene-deck") {
      suggestions.push({
        label: "Write study notes for this lecture",
        run: () => send({ message: `Write full study notes for the lecture "${lastArtifact.title}". Finish with five practice questions, and save them as a notes draft.` }),
      });
    }
    if (lastArtifact.kind === "course") {
      suggestions.push({
        label: "Plan the first lecture",
        run: () => send({ message: `Plan the first lecture of "${lastArtifact.title}". Save it as a lecture plan draft.` }),
      });
    }
  }

  /* ---------------------------------------------------------------- */
  /* Render                                                            */
  /* ---------------------------------------------------------------- */

  return (
    <div className="ax">
      <div className="ax-window">
        {sideOpen && <button type="button" className="ax-side-scrim" aria-label="Close sidebar" onClick={() => setSideOpen(false)} />}

        <aside className={`ax-side${sideOpen ? " open" : ""}`}>
          <div className="ax-side-top">
            <div className="ax-seg" role="tablist" aria-label="Sidebar">
              <button type="button" role="tab" aria-selected={view === "chats"} className={view === "chats" ? "on" : ""} onClick={() => setView("chats")}>
                Chats
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={view === "library"}
                className={view === "library" ? "on" : ""}
                onClick={() => {
                  setView("library");
                  loadDrafts();
                }}
              >
                Library
              </button>
            </div>
          </div>

          {view === "chats" ? (
            <>
              <div className="ax-side-action">
                <button type="button" className="ax-btn ax-btn-block" onClick={newChat}>
                  New request
                </button>
              </div>
              <nav className="ax-list" aria-label="Conversations">
                {conversations.length === 0 && <p className="ax-empty">Your conversations will appear here.</p>}
                {conversations.map((c) => (
                  <button key={c.id} type="button" className={`ax-row${c.id === activeId ? " on" : ""}`} onClick={() => openConversation(c.id)}>
                    <span className="ax-row-title">{c.title}</span>
                    <span className="ax-row-sub">{relativeTime(c.updatedAt)}</span>
                  </button>
                ))}
              </nav>
            </>
          ) : (
            <nav className="ax-list" aria-label="Library filters">
              {FILTERS.map((f) => {
                const count = f.id === "all" ? drafts.length : drafts.filter((d) => d.type === f.id).length;
                return (
                  <button key={f.id} type="button" className={`ax-row ax-row-flat${f.id === filter ? " on" : ""}`} onClick={() => setFilter(f.id)}>
                    <span className="ax-row-title">{f.label}</span>
                    <span className="ax-row-count">{count}</span>
                  </button>
                );
              })}
            </nav>
          )}

          <footer className="ax-side-foot">
            <span className="ax-sub" title={adminEmail}>
              {adminEmail}
            </span>
            <div>
              <Link href="/admin">Course Studio</Link>
              <Link href="/courses">View site</Link>
            </div>
          </footer>
        </aside>

        <section className="ax-main">
          <header className="ax-toolbar">
            <button type="button" className="ax-btn ax-only-narrow" onClick={() => setSideOpen(true)}>
              Menu
            </button>
            <h2>{view === "library" ? "Library" : activeTitle || (isStart ? "New request" : "Conversation")}</h2>
            <div className="ax-toolbar-end">
              {view === "chats" && activeId && !streaming && (
                <button type="button" className="ax-btn ax-btn-quiet" onClick={() => deleteConversation(activeId)}>
                  Delete chat
                </button>
              )}
            </div>
          </header>

          {view === "library" ? (
            <div className="ax-scroll">
              <div className="ax-library">
                {visibleDrafts.length === 0 ? (
                  <div className="ax-blank">
                    <h3>Nothing here yet</h3>
                    <p>Everything the assistant makes is saved here as a draft. Nothing goes live until you publish it.</p>
                    <button type="button" className="ax-btn ax-btn-primary" onClick={newChat}>
                      Make something
                    </button>
                  </div>
                ) : (
                  <ul className="ax-draft-list">
                    {visibleDrafts.map((d) => (
                      <li key={d.id} className="ax-draft">
                        <button type="button" className="ax-draft-main" onClick={() => openDraft(d.id)}>
                          <strong>{d.title}</strong>
                          <span className="ax-sub">
                            {KIND_LABEL[d.type] ?? d.type} · <span className={`ax-status ax-status-${d.status}`}>{d.status === "draft" ? "Draft" : d.status === "approved" ? "Approved" : "Published"}</span> · {relativeTime(d.updatedAt)}
                          </span>
                        </button>
                        <div className="ax-draft-actions">
                          <button type="button" className="ax-btn" onClick={() => openDraft(d.id)}>
                            Open
                          </button>
                          {d.type === "scene-deck" && (
                            <button
                              type="button"
                              className="ax-btn"
                              onClick={() => downloadSceneDeck(d.id, `${d.title || "scene-deck"}.html`)}
                            >
                              Download
                            </button>
                          )}
                          <button type="button" className="ax-btn ax-btn-quiet ax-danger" onClick={() => deleteDraft(d.id)}>
                            Delete
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="ax-scroll" ref={scrollRef}>
                {isStart ? (
                  <StartScreen courses={courses} disabled={streaming} prefill={prefill} onSubmit={send} />
                ) : (
                  <div className="ax-thread">
                    {loadingMessages && <p className="ax-sub ax-center">Loading</p>}

                    {messages.map((m) =>
                      m.role === "user" ? (
                        <div key={m.id} className="ax-msg ax-msg-user">
                          <div className="ax-bubble">{m.content}</div>
                        </div>
                      ) : (
                        <div key={m.id} className="ax-msg ax-msg-ai">
                          {m.artifacts?.map((a) => <ArtifactCard key={a.draftId} artifact={a} onOpen={openDraft} />)}
                          {m.content && <Markdown content={m.content} />}
                        </div>
                      )
                    )}

                    {live && (
                      <div className="ax-msg ax-msg-ai">
                        {live.artifacts.map((a) => <ArtifactCard key={a.draftId} artifact={a} onOpen={openDraft} />)}
                        {live.status && (
                          <div className="ax-progress" role="status" aria-live="polite">
                            <div className="ax-progress-line">
                              <span>{live.status.label}</span>
                              <Elapsed since={live.startedAt} />
                            </div>
                            <div className={`ax-bar${live.status.value == null ? " ax-bar-indeterminate" : ""}`}>
                              <i style={live.status.value != null ? { width: `${Math.max(4, Math.round(live.status.value * 100))}%` } : undefined} />
                            </div>
                          </div>
                        )}
                        {live.text && <Markdown content={live.text} />}
                      </div>
                    )}

                    {error && (
                      <div className="ax-error" role="alert">
                        <p>{error}</p>
                        {lastRequest && !streaming && !error.startsWith("Stopped") && (
                          <button type="button" className="ax-btn" onClick={() => send(lastRequest)}>
                            Try again
                          </button>
                        )}
                      </div>
                    )}

                    {suggestions.length > 0 && (
                      <div className="ax-suggest">
                        {suggestions.map((s) => (
                          <button key={s.label} type="button" className="ax-chip" onClick={s.run}>
                            {s.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <Composer
                value={input}
                onChange={setInput}
                onSend={sendFromComposer}
                onStop={() => abortRef.current?.abort()}
                streaming={streaming}
                placeholder={isStart ? "Or just ask anything" : "Reply"}
              />
            </>
          )}
        </section>
      </div>

      {preview && <Preview draft={preview} busy={publishing} onClose={() => setPreview(null)} onApprove={approveDraft} onPublish={publishDraft} />}
      {notice && (
        <div className="ax-toast" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
