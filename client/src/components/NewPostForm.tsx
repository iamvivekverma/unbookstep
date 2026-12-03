"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSession, signIn } from "@/features/auth/AuthProvider";
import { ArrowUpRight } from "lucide-react";
import apiClient, { ApiClientError } from "@/api/client";
import { useConfirm } from "./ConfirmDialog";

const TITLE_MAX = 140;
const BODY_MAX = 5000;

export default function NewPostForm({ onCreated }: { onCreated?: () => void }) {
  const { data: session, status } = useSession();
  const router = useRouter();
  const confirmDialog = useConfirm();
  const [isOpen, setIsOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tag, setTag] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    if (submitting) return;
    if (title.trim() || body.trim()) {
      const ok = await confirmDialog({
        title: "Discard your question?",
        message: "Any text you wrote will be lost.",
        confirmText: "Discard",
        cancelText: "Keep writing",
        danger: true,
      });
      if (!ok) return;
    }
    setIsOpen(false);
    setTitle("");
    setBody("");
    setTag("");
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (!cleanTitle || !cleanBody) return;

    setError(null);
    setSubmitting(true);
    try {
      const cleanTag = tag.trim().toLowerCase();
      await apiClient.request("/posts", {
        method: "POST",
        body: JSON.stringify({ title: cleanTitle, body: cleanBody, tag: cleanTag || undefined }),
      });
      setIsOpen(false);
      setTitle("");
      setBody("");
      setTag("");
      onCreated?.();
      router.refresh();
    } catch (error) {
      setError(error instanceof ApiClientError ? error.message : "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (status !== "loading" && !session?.user) {
    return (
      <div className="community-signin-card">
        <div className="community-signin-copy">
          <strong>Join the discussion</strong>
          <p>Sign in to ask a question or join a discussion.</p>
        </div>
        <button
          type="button"
          className="button button-primary button-sm community-signin-cta"
          onClick={() => signIn()}
        >
          Sign in
        </button>
      </div>
    );
  }

  if (!isOpen) {
    return (
      <button
        type="button"
        className="button button-primary button-sm composer-open"
        onClick={() => setIsOpen(true)}
      >
        Ask a question <ArrowUpRight aria-hidden="true" className="size-4" />
      </button>
    );
  }

  return (
    <form className="composer p-6 rounded-2xl border border-line bg-surface flex flex-col gap-4" onSubmit={handleSubmit}>
      <div className="composer-head flex justify-between items-start gap-4">
        <div>
          <span className="community-kicker block text-[12px] text-muted font-bold mb-1">
            New question
          </span>
          <h3 className="text-[18px] font-semibold text-ink m-0">Give your question some context.</h3>
        </div>
        <button
          type="button"
          className="composer-cancel-top text-[13px] text-muted hover:text-ink cursor-pointer bg-transparent border-0 p-1"
          onClick={cancel}
          disabled={submitting}
        >
          Cancel
        </button>
      </div>

      <input
        type="text"
        placeholder="Question title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        maxLength={TITLE_MAX}
        required
        autoFocus
        className="field"
      />
      <textarea
        placeholder="What are you trying to do? What have you tried? What happened instead?"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={BODY_MAX}
        rows={7}
        required
        className="field"
      />
      <div className="composer-row flex flex-wrap justify-between items-center gap-3">
        <input
          type="text"
          className="composer-tag field field-sm"
          placeholder="Tag — e.g. react, mongodb"
          value={tag}
          onChange={(e) => setTag(e.target.value.toLowerCase())}
          maxLength={24}
        />
        <span className="composer-count text-[12px] text-muted tabular-nums">{body.length}/{BODY_MAX}</span>
      </div>
      {error && <p className="composer-error text-[13px] text-danger m-0">{error}</p>}
      <div className="composer-actions flex justify-end items-center gap-3 pt-2">
        <button
          type="button"
          className="button button-ghost button-sm"
          onClick={cancel}
          disabled={submitting}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="button button-primary button-sm"
          disabled={submitting || !title.trim() || !body.trim()}
        >
          {submitting ? "Posting…" : "Post question"}
        </button>
      </div>
    </form>
  );
}
