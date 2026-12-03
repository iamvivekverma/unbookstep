"use client";

import { useEffect, useState, useCallback } from "react";
import { useSession, signIn } from "@/features/auth/AuthProvider";
import apiClient, { ApiClientError } from "@/api/client";

type Review = {
  id: string;
  body: string;
  createdAt: string;
  author: { name: string | null; image: string | null };
};

const REVIEW_MAX = 600;

export default function Reviews() {
  const { data: session } = useSession();
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const data = await apiClient.request<{ items: Review[] }>("/reviews?limit=50");
      setReviews(data.items);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!session?.user) {
      signIn();
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await apiClient.request("/reviews", { method: "POST", body: JSON.stringify({ body }) });
      setBody("");
      setSubmitted(true);
      load();
    } catch (error) {
      setError(error instanceof ApiClientError ? error.message : "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="reviews w-full flex flex-col gap-6">
      <form className="review-form flex flex-col gap-3 p-5 rounded-2xl border border-line bg-surface" onSubmit={handleSubmit}>
        <textarea
          className="field"
          placeholder={
            session?.user
              ? "What has this channel helped you build or understand?"
              : "Sign in to write a review…"
          }
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            setSubmitted(false);
          }}
          maxLength={REVIEW_MAX}
          rows={3}
          disabled={!session?.user}
        />
        <div className="review-form-row flex justify-between items-center mt-1">
          <span className="composer-count text-[12px] text-muted tabular-nums">
            {body.length}/{REVIEW_MAX}
          </span>
          {session?.user ? (
            <button
              type="submit"
              className="button button-primary button-sm text-[var(--button-text)]"
              disabled={submitting || !body.trim()}
            >
              {submitting ? "Posting…" : "Post review"}
            </button>
          ) : (
            <button
              type="button"
              className="button button-primary button-sm text-[var(--button-text)]"
              onClick={() => signIn()}
            >
              Sign in to review
            </button>
          )}
        </div>
        {error && <p className="composer-error text-[13px] text-danger mt-1">{error}</p>}
        {submitted && (
          <p className="review-thanks text-[13px] text-success mt-1">
            Thank you — that means a lot. We read every review before it goes public.
          </p>
        )}
      </form>

      {loading ? (
        <div className="review-list flex flex-col gap-3" aria-busy="true" aria-label="Loading reviews">
          {[1, 2, 3].map((i) => (
            <div key={i} className="p-4 rounded-xl border border-line-soft bg-surface flex flex-col gap-2.5 animate-pulse">
              <div className="h-4 bg-line-soft rounded w-3/4" />
              <div className="h-3 bg-line-soft rounded w-1/4 mt-1" />
            </div>
          ))}
        </div>
      ) : loadError ? (
        <div className="p-5 rounded-xl border border-line bg-surface text-center flex flex-col items-center gap-2">
          <p className="text-[13.5px] text-muted m-0">Could not load reviews.</p>
          <button
            type="button"
            onClick={load}
            className="button button-ghost button-sm"
          >
            Retry
          </button>
        </div>
      ) : reviews && reviews.length > 0 ? (
        <div className="review-list flex flex-col gap-3">
          {reviews.map((r) => (
            <div className="review-item p-4 rounded-xl border border-line-soft bg-surface flex flex-col gap-2" key={r.id}>
              <p className="text-[14px] text-ink leading-relaxed m-0">{r.body}</p>
              <span className="text-[12px] font-medium text-muted">{r.author.name ?? "A student"}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
