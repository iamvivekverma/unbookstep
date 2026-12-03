"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { signIn, useSession } from "@/features/auth/AuthProvider";
import Markdown from "@/components/ai/Markdown";
import type { Source, StudentEvent, Usage } from "@/lib/student-ai/events";
import { flushNotes, NOTES_UPDATED } from "./MyNotes";
import Quiz from "./Quiz";
import apiClient from "@/api/client";
import { useConfirm } from "@/components/ConfirmDialog";

interface Msg {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: Source[];
  rating: 1 | -1 | null;
  saved?: boolean;
}

interface Problem {
  message: string;
  code?: string;
}

type AssistantThread = {
  enabled: boolean;
  usage: Usage;
  messages: Array<{ id: string; role: "user" | "assistant"; content: string; sources?: Source[]; rating?: 1 | -1 | null }>;
};

type Mode = "ask" | "recap" | "practice";

const MODE_TEXT: Record<Exclude<Mode, "ask">, string> = {
  recap: "Recap this lesson for me",
  practice: "Give me a small practice exercise",
};

interface StudyAssistantProps {
  courseTitle: string;
  active: { id: string; order: number; title: string };
  onOpenLesson: (order: number) => void;
}

export default function StudyAssistant({ courseTitle, active, onOpenLesson }: StudyAssistantProps) {
  const { data: session, status } = useSession();
  const confirmDialog = useConfirm();
  const signedIn = Boolean(session?.user);

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"ask" | "quiz">("ask");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [live, setLive] = useState<{ text: string; sources: Source[] } | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [toast, setToast] = useState("");

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);
  const activeIdRef = useRef(active.id);
  activeIdRef.current = active.id;

  /* ---------------------------------------------------------------- */
  /* Page layout: dock beside the lesson on wide screens               */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    document.body.dataset.saOpen = open ? "true" : "false";
    // On a phone the assistant is a full sheet, so the page behind it must not scroll.
    const sheet = open && window.matchMedia("(max-width: 720px)").matches;
    const previous = document.body.style.overflow;
    if (sheet) document.body.style.overflow = "hidden";
    return () => {
      delete document.body.dataset.saOpen;
      document.body.style.overflow = previous;
    };
  }, [open]);

  useEffect(() => {
    if (wasOpenRef.current && !open) {
      triggerRef.current?.focus();
    }
    wasOpenRef.current = open;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (document.querySelector('[role="alertdialog"], [role="dialog"][aria-modal="true"]')) return;
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  /* ---------------------------------------------------------------- */
  /* Load this lesson's conversation                                   */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    abortRef.current?.abort();
    setStreaming(false);
    setLive(null);
    setProblem(null);
    setMessages([]);
    if (!open || !signedIn) return;

    let cancelled = false;
    setLoadingThread(true);
    apiClient.request<AssistantThread>(`/assistant/thread?lessonId=${encodeURIComponent(active.id)}`)
      .then((data) => {
        if (cancelled) return;
        setEnabled(data.enabled !== false);
        setUsage(data.usage ?? null);
        setMessages(
          (data.messages ?? []).map((m: any) => ({ id: m.id, role: m.role, content: m.content, sources: m.sources ?? [], rating: m.rating ?? null }))
        );
      })
      .catch(() => !cancelled && setProblem({ message: "Could not load your conversation." }))
      .finally(() => !cancelled && setLoadingThread(false));
    return () => {
      cancelled = true;
    };
  }, [open, signedIn, active.id]);

  useEffect(() => {
    if (open && signedIn && tab === "ask") inputRef.current?.focus();
    else if (open) closeRef.current?.focus();
  }, [open, signedIn, tab]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, live?.text, live?.sources.length, problem, loadingThread]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = Math.min(el.scrollHeight, 150) + "px";
  }, [input, open, tab]);

  /* ---------------------------------------------------------------- */
  /* Asking                                                            */
  /* ---------------------------------------------------------------- */

  const send = useCallback(
    async (req: { message?: string; mode?: Mode }) => {
      if (streaming) return;
      const mode = req.mode ?? "ask";
      const text = mode === "ask" ? (req.message ?? "").trim() : MODE_TEXT[mode];
      if (!text) return;

      const videoId = activeIdRef.current;
      setProblem(null);
      setStreaming(true);
      setTab("ask");
      setMessages((m) => [...m, { id: `local-u-${Date.now()}`, role: "user", content: text, sources: [], rating: null }]);
      setLive({ text: "", sources: [] });

      const ctrl = new AbortController();
      abortRef.current = ctrl;
      let answer = "";
      let sources: Source[] = [];
      let savedId = "";
      let failure: Problem | null = null;

      const handle = (e: StudentEvent) => {
        if (e.t === "sources") {
          sources = e.sources;
          setLive((l) => (l ? { ...l, sources: e.sources } : l));
        } else if (e.t === "text") {
          answer += e.delta;
          setLive((l) => (l ? { ...l, text: l.text + e.delta } : l));
        } else if (e.t === "saved") {
          savedId = e.id;
          setUsage(e.usage);
        } else if (e.t === "error") {
          failure = { message: e.message, code: e.code };
        }
      };

      try {
        const res = await apiClient.fetchRaw("/assistant/chat", {
          method: "POST",
          body: JSON.stringify({ lessonId: videoId, message: text, mode }),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) {
          const data = await res.json().catch(() => ({}));
          failure = { message: data.error?.message || "I couldn't answer that just now. Please try again.", code: data.error?.code };
        } else {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";
            for (const line of lines) {
              if (!line.trim()) continue;
              try {
                handle(JSON.parse(line));
              } catch {}
            }
          }
        }
      } catch (err: any) {
        if (err?.name !== "AbortError") failure = { message: "Could not reach the assistant. Check your connection and try again." };
      } finally {
        // Only touch the screen if the student is still on the same lesson.
        if (activeIdRef.current === videoId) {
          if (failure || !savedId) {
            // The server takes back a question it could not answer, so take it off the screen too and give the words back.
            setMessages((m) => m.filter((x) => !x.id.startsWith("local-u-")));
            if (mode === "ask") setInput((cur) => cur || text);
            if (failure) setProblem(failure);
          } else {
            setMessages((m) => [...m, { id: savedId, role: "assistant", content: answer.trim(), sources, rating: null }]);
          }
          setLive(null);
          setStreaming(false);
        }
        abortRef.current = null;
      }
    },
    [streaming]
  );

  function submit() {
    const text = input.trim();
    if (!text || streaming) return;
    setInput("");
    send({ message: text });
  }

  function askAbout(text: string) {
    setTab("ask");
    setInput(text);
    setTimeout(() => inputRef.current?.focus(), 0);
  }

  async function clearThread() {
    const ok = await confirmDialog({
      title: "Clear Conversation",
      message: "Clear this conversation? This cannot be undone.",
      confirmText: "Clear",
      danger: true,
    });
    if (!ok) return;
    try {
      await apiClient.request(`/assistant/thread?lessonId=${encodeURIComponent(active.id)}`, { method: "DELETE" });
      setMessages([]);
      setProblem(null);
    } catch {}
  }

  async function rate(msg: Msg, rating: 1 | -1) {
    setMessages((m) => m.map((x) => (x.id === msg.id ? { ...x, rating } : x)));
    try {
      await apiClient.request("/assistant/feedback", {
        method: "POST",
        body: JSON.stringify({ messageId: msg.id, rating }),
      });
    } catch {}
  }

  async function saveToNotes(msg: Msg) {
    try {
      await flushNotes(); // an open editor saves first, so nothing typed is lost
      await apiClient.request("/assistant/notes", {
        method: "POST",
        body: JSON.stringify({ lessonId: active.id, append: `**From the Study Assistant**\n\n${msg.content}` }),
      });
      setMessages((m) => m.map((x) => (x.id === msg.id ? { ...x, saved: true } : x)));
      window.dispatchEvent(new CustomEvent(NOTES_UPDATED, { detail: { videoId: active.id } }));
      setToast("Saved to My notes");
    } catch {
      setToast("Could not save that to your notes.");
    }
  }

  /* ---------------------------------------------------------------- */
  /* Render                                                            */
  /* ---------------------------------------------------------------- */

  const outOfQuestions = usage !== null && usage.remaining <= 0;
  const starters: Array<{ label: string; run: () => void }> = [
    { label: "Recap this lesson", run: () => send({ mode: "recap" }) },
    { label: "Explain it like I'm new to this", run: () => send({ message: "Explain this lesson in simple words, as if I'm completely new to it." }) },
    { label: "Give me a practice exercise", run: () => send({ mode: "practice" }) },
    { label: "What mistakes should I watch out for?", run: () => send({ message: "What are the most common mistakes beginners make with this lesson, and how do I avoid them?" }) },
  ];

  return (
    <>
      {!open && (
        <button
          ref={triggerRef}
          type="button"
          className="sa-fab"
          onClick={() => setOpen(true)}
          aria-label="Open the Study Assistant"
        >
          <img src="/bot.svg" alt="" />
        </button>
      )}

      <aside
        className={`sa-panel${open ? " is-open" : ""}`}
        role="complementary"
        aria-label="Study Assistant"
        aria-hidden={!open}
        inert={!open ? true : undefined}
      >
        <header className="sa-head">
          <div className="sa-head-text">
            <strong>Study Assistant</strong>
            <span title={`${courseTitle} · ${active.title}`}>
              Lesson {active.order} · {active.title}
            </span>
          </div>
          <div className="sa-head-actions">
            {signedIn && tab === "ask" && messages.length > 0 && !streaming && (
              <button type="button" className="sa-btn sa-btn-quiet" onClick={clearThread}>
                Clear
              </button>
            )}
            <button ref={closeRef} type="button" className="sa-btn" onClick={() => setOpen(false)} tabIndex={open ? 0 : -1}>
              Close
            </button>
          </div>
        </header>

        {status === "loading" ? (
          <div className="sa-gate"><p className="sa-muted">Loading</p></div>
        ) : !signedIn ? (
          <div className="sa-gate">
            <h3>Sign in to use the Study Assistant</h3>
            <p>Ask questions about any lesson, test yourself with a quiz, and keep your own notes. It is free, and it works from this course&rsquo;s own notes.</p>
            <ul>
              <li>Answers based on what this course actually teaches</li>
              <li>Five-question quizzes that explain every answer</li>
              <li>Private notes, saved automatically</li>
            </ul>
            <button type="button" className="sa-btn sa-btn-primary sa-btn-lg" onClick={() => signIn(undefined, { callbackUrl: window.location.pathname })}>
              Sign in to continue
            </button>
          </div>
        ) : !enabled ? (
          <div className="sa-gate">
            <h3>The assistant is taking a break</h3>
            <p>It is switched off for now. Your lesson notes and your own notes still work, and it will be back soon.</p>
          </div>
        ) : (
          <>
            <div className="sa-seg" role="tablist" aria-label="Assistant mode">
              <button type="button" role="tab" aria-selected={tab === "ask"} className={tab === "ask" ? "on" : ""} onClick={() => setTab("ask")}>
                Ask
              </button>
              <button type="button" role="tab" aria-selected={tab === "quiz"} className={tab === "quiz" ? "on" : ""} onClick={() => setTab("quiz")}>
                Quiz
              </button>
            </div>

            {tab === "quiz" ? (
              <div className="sa-scroll">
                <Quiz key={active.id} videoId={active.id} lessonTitle={active.title} onAskAbout={askAbout} />
              </div>
            ) : (
              <>
                <div className="sa-scroll" ref={scrollRef} aria-busy={streaming}>
                  {loadingThread ? (
                    <p className="sa-muted sa-center">Loading</p>
                  ) : messages.length === 0 && !live ? (
                    <div className="sa-empty">
                      <h3>Stuck on something?</h3>
                      <p>Ask anything about this lesson. I will use your course notes, and I will tell you when something is not covered there.</p>
                      <div className="sa-starters">
                        {starters.map((s) => (
                          <button key={s.label} type="button" className="sa-starter" onClick={s.run} disabled={outOfQuestions}>
                            {s.label}
                          </button>
                        ))}
                        <button type="button" className="sa-starter" onClick={() => setTab("quiz")}>
                          Quiz me on this lesson
                        </button>
                      </div>
                      <p className="sa-fine">AI can make mistakes. Check important details against the lesson notes.</p>
                    </div>
                  ) : (
                    <div className="sa-thread">
                      {messages.map((m) =>
                        m.role === "user" ? (
                          <div key={m.id} className="sa-msg sa-msg-user">
                            <div className="sa-bubble">{m.content}</div>
                          </div>
                        ) : (
                          <div key={m.id} className="sa-msg sa-msg-ai">
                            <Markdown content={m.content} />
                            {m.sources.length > 0 && (
                              <div className="sa-sources">
                                <span className="sa-caption">From the notes</span>
                                {m.sources.map((s) => (
                                  <button key={s.order} type="button" className="sa-source" onClick={() => onOpenLesson(s.order)} title={s.heading ? `${s.title} / ${s.heading}` : s.title}>
                                    Lesson {s.order}
                                  </button>
                                ))}
                              </div>
                            )}
                            <div className="sa-actions">
                              <button type="button" className="sa-link" disabled={m.saved} onClick={() => saveToNotes(m)}>
                                {m.saved ? "Saved to My notes" : "Save to My notes"}
                              </button>
                              {m.rating === null ? (
                                <>
                                  <button type="button" className="sa-link" onClick={() => rate(m, 1)}>Helpful</button>
                                  <button type="button" className="sa-link" onClick={() => rate(m, -1)}>Not helpful</button>
                                </>
                              ) : (
                                <span className="sa-muted">Thanks for the feedback</span>
                              )}
                            </div>
                          </div>
                        )
                      )}

                      {live && (
                        <div className="sa-msg sa-msg-ai">
                          {live.text ? (
                            <Markdown content={live.text} />
                          ) : (
                            <p className="sa-thinking" role="status">
                              {live.sources.length ? `Reading ${live.sources.map((s) => `Lesson ${s.order}`).join(", ")}` : "Thinking"}
                            </p>
                          )}
                        </div>
                      )}

                      {problem && (
                        <div className="sa-problem" role="alert">
                          <p>{problem.message}</p>
                        </div>
                      )}
                    </div>
                  )}
                  {messages.length === 0 && !live && problem && (
                    <div className="sa-problem sa-problem-lone" role="alert">
                      <p>{problem.message}</p>
                    </div>
                  )}
                </div>

                <div className="sa-composer">
                  {outOfQuestions ? (
                    <p className="sa-limit">
                      You have used your {usage!.limit} questions for now.{" "}
                      {usage!.resetsInMinutes ? `The next one opens up in ${usage!.resetsInMinutes > 90 ? `about ${Math.round(usage!.resetsInMinutes / 60)} hours` : `${usage!.resetsInMinutes} minutes`}.` : ""} The quiz and your notes still work.
                    </p>
                  ) : (
                    <>
                      <div className="sa-box">
                        <textarea
                          ref={inputRef}
                          rows={1}
                          value={input}
                          maxLength={3000}
                          placeholder="Ask about this lesson"
                          aria-label="Ask the Study Assistant"
                          onChange={(e) => setInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                              e.preventDefault();
                              submit();
                            }
                          }}
                        />
                        {streaming ? (
                          <button type="button" className="sa-btn" onClick={() => abortRef.current?.abort()}>
                            Stop
                          </button>
                        ) : (
                          <button type="button" className="sa-btn sa-btn-primary" disabled={!input.trim()} onClick={submit}>
                            Send
                          </button>
                        )}
                      </div>
                      <p className="sa-fine">
                        {usage ? `${usage.remaining} of ${usage.limit} questions left today` : "\u00a0"}
                      </p>
                    </>
                  )}
                </div>
              </>
            )}
          </>
        )}

        {toast && (
          <div className="sa-toast" role="status">
            {toast}
          </div>
        )}
      </aside>
    </>
  );
}
