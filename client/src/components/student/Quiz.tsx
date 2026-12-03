"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import apiClient, { ApiClientError } from "@/api/client";

interface Question {
  id: string;
  q: string;
  options: string[];
  answer: number;
  explanation: string;
  topic: string;
}
interface Best {
  score: number;
  total: number;
}
interface Result {
  score: number;
  total: number;
  weakTopics: string[];
  best: Best | null;
}

type Phase = "intro" | "loading" | "running" | "submitting" | "result" | "error";

const LETTERS = ["A", "B", "C", "D"];

/** Questions and answers come from a model that likes `backticks` for code. Show them as code, never as raw marks. */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/(`[^`]+`)/g).map((part, i) =>
        part.length > 2 && part.startsWith("`") && part.endsWith("`") ? <code key={i}>{part.slice(1, -1)}</code> : part
      )}
    </>
  );
}

function verdict(score: number, total: number): { title: string; line: string } {
  const r = total ? score / total : 0;
  if (r === 1) return { title: "Perfect score", line: "You have this lesson down. Move on with confidence." };
  if (r >= 0.8) return { title: "Strong", line: "Look over the one you missed, then you are good." };
  if (r >= 0.6) return { title: "Getting there", line: "A quick read of the notes will close the gaps." };
  return { title: "Worth another pass", line: "Rewatch the lesson, read the notes, then try again. That is how it sticks." };
}

interface QuizProps {
  videoId: string;
  lessonTitle: string;
  /** Hand a missed question to the chat. */
  onAskAbout: (question: string) => void;
}

export default function Quiz({ videoId, lessonTitle, onAskAbout }: QuizProps) {
  const [phase, setPhase] = useState<Phase>("intro");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [best, setBest] = useState<Best | null>(null);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Array<{ id: string; choice: string }>>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const nextRef = useRef<HTMLButtonElement>(null);

  const start = useCallback(async () => {
    setPhase("loading");
    setError("");
    try {
      const data = await apiClient.request<{ questions: Question[]; best: Best | null }>("/assistant/quiz", {
        method: "POST",
        body: JSON.stringify({ lessonId: videoId }),
      });
      setQuestions(data.questions);
      setBest(data.best ?? null);
      setIndex(0);
      setPicked(null);
      setAnswers([]);
      setPhase("running");
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : "Could not start the quiz.");
      setPhase("error");
    }
  }, [videoId]);

  const q = questions[index];
  const revealed = picked !== null;

  const choose = useCallback(
    (option: string) => {
      if (!q || picked !== null) return;
      setPicked(option);
      setAnswers((a) => [...a, { id: q.id, choice: option }]);
    },
    [q, picked]
  );

  async function finish(all: Array<{ id: string; choice: string }>) {
    setPhase("submitting");
    try {
      const data = await apiClient.request<Result>("/assistant/quiz/attempt", {
        method: "POST",
        body: JSON.stringify({ lessonId: videoId, answers: all }),
      });
      setResult(data);
      setBest(data.best ?? null);
      setPhase("result");
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : "Could not save your result.");
      setPhase("error");
    }
  }

  function next() {
    if (index + 1 >= questions.length) {
      finish(answers);
      return;
    }
    setIndex((i) => i + 1);
    setPicked(null);
  }

  // Number keys pick an option, Enter moves on.
  useEffect(() => {
    if (phase !== "running") return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && (target.tagName === "TEXTAREA" || target.tagName === "INPUT")) return;
      if (!revealed && /^[1-4]$/.test(e.key) && q) choose(q.options[Number(e.key) - 1]);
      else if (revealed && e.key === "Enter") {
        e.preventDefault();
        next();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (revealed) nextRef.current?.focus();
  }, [revealed]);

  if (phase === "intro") {
    return (
      <div className="sa-quiz sa-quiz-center">
        <h3>Test yourself</h3>
        <p>
          Five questions on <strong>{lessonTitle}</strong>. After each answer you will see why it is right, so even a wrong one teaches you something.
        </p>
        {best ? <p className="sa-muted">Your best so far: {best.score} of {best.total}</p> : <p className="sa-muted">About three minutes.</p>}
        <button type="button" className="sa-btn sa-btn-primary sa-btn-lg" onClick={start}>
          Start quiz
        </button>
      </div>
    );
  }

  if (phase === "loading" || phase === "submitting") {
    return (
      <div className="sa-quiz sa-quiz-center" role="status" aria-live="polite">
        <h3>{phase === "loading" ? "Writing your questions" : "Marking your answers"}</h3>
        <p className="sa-muted">{phase === "loading" ? "The first time for a lesson takes a few seconds. After that it is instant." : "One moment."}</p>
        <div className="sa-bar sa-bar-indeterminate"><i /></div>
      </div>
    );
  }

  if (phase === "error") {
    return (
      <div className="sa-quiz sa-quiz-center">
        <h3>That did not work</h3>
        <p>{error}</p>
        <button type="button" className="sa-btn sa-btn-primary" onClick={start}>
          Try again
        </button>
      </div>
    );
  }

  if (phase === "result" && result) {
    const v = verdict(result.score, result.total);
    const missed = questions.filter((qq) => {
      const given = answers.find((a) => a.id === qq.id)?.choice;
      return given !== qq.options[qq.answer];
    });
    return (
      <div className="sa-quiz">
        <div className="sa-score">
          <span className="sa-score-num">{result.score}<small> of {result.total}</small></span>
          <div>
            <strong>{v.title}</strong>
            <p>{v.line}</p>
          </div>
        </div>
        {best && best.total > 0 && (best.score !== result.score || best.total !== result.total) ? (
          <p className="sa-muted">Your best: {best.score} of {best.total}</p>
        ) : null}

        {missed.length > 0 && (
          <>
            <p className="sa-caption">What to review</p>
            <ul className="sa-missed">
              {missed.map((m) => (
                <li key={m.id}>
                  <strong><Rich text={m.q} /></strong>
                  <p>
                    <span className="sa-good">Answer: <Rich text={m.options[m.answer]} />.</span> <Rich text={m.explanation} />
                  </p>
                  <button type="button" className="sa-link" onClick={() => onAskAbout(`I got this quiz question wrong and I want to understand it: "${m.q}" The right answer was "${m.options[m.answer]}". Can you explain it differently?`)}>
                    Ask the assistant about this
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="sa-row">
          <button type="button" className="sa-btn sa-btn-primary" onClick={start}>
            Try another set
          </button>
        </div>
      </div>
    );
  }

  if (!q) return null;
  const correct = q.options[q.answer];

  return (
    <div className="sa-quiz">
      <div className="sa-quiz-top">
        <span className="sa-caption">Question {index + 1} of {questions.length}</span>
        <span className="sa-caption">{q.topic}</span>
      </div>
      <div className="sa-bar" aria-hidden="true">
        <i style={{ width: `${((index + (revealed ? 1 : 0)) / questions.length) * 100}%` }} />
      </div>

      <h3 className="sa-q"><Rich text={q.q} /></h3>

      <div className="sa-options" role="radiogroup" aria-label="Answers">
        {q.options.map((o, i) => {
          const state = !revealed ? "" : o === correct ? " is-right" : o === picked ? " is-wrong" : " is-dim";
          return (
            <button
              key={o}
              type="button"
              role="radio"
              aria-checked={picked === o}
              disabled={revealed}
              className={`sa-option${state}`}
              onClick={() => choose(o)}
            >
              <span className="sa-letter">{LETTERS[i]}</span>
              <span className="sa-option-text"><Rich text={o} /></span>
              {revealed && o === correct ? <span className="sa-tag sa-tag-right">Correct</span> : null}
              {revealed && o === picked && o !== correct ? <span className="sa-tag sa-tag-wrong">Your answer</span> : null}
            </button>
          );
        })}
      </div>

      <div aria-live="polite">
        {revealed && (
          <div className={`sa-explain${picked === correct ? " is-right" : ""}`}>
            <strong>{picked === correct ? "Correct." : "Not quite."}</strong> <Rich text={q.explanation} />
          </div>
        )}
      </div>

      <div className="sa-row sa-row-end">
        {!revealed && <span className="sa-muted">Press 1 to 4 to answer</span>}
        {revealed && (
          <button ref={nextRef} type="button" className="sa-btn sa-btn-primary" onClick={next}>
            {index + 1 >= questions.length ? "See my result" : "Next question"}
          </button>
        )}
      </div>
    </div>
  );
}
