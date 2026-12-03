"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession, signIn } from "@/features/auth/AuthProvider";
import { ArrowLeft, Check, CheckCircle, Lock, Trash2 } from "lucide-react";
import Avatar from "./Avatar";
import { useConfirm } from "./ConfirmDialog";
import { cn } from "@/lib/utils";
import apiClient, { ApiClientError } from "@/api/client";
import { parseApiDate } from "@/lib/date";

type Reply = {
  id: string;
  authorId?: string | null;
  body: string;
  isAccepted: boolean;
  createdAt: string;
  author: { name: string | null; image: string | null };
};

type Post = {
  id: string;
  title: string;
  body: string;
  tag: string | null;
  authorId: string;
  isLocked: boolean;
  createdAt: string;
  author: { name: string | null; image: string | null };
  replies: Reply[];
};

function formatDate(iso: string) {
  return parseApiDate(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

const REPLY_MAX = 3000;

export default function ThreadView({ postId }: { postId: string }) {
  const { data: session } = useSession();
  const router = useRouter();
  const confirmDialog = useConfirm();
  const [post, setPost] = useState<Post | null | undefined>(undefined);
  const [replyBody, setReplyBody] = useState("");
  const [replyOpen, setReplyOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiClient.request<{ post: Post }>(`/posts/${encodeURIComponent(postId)}`);
      setPost(data.post);
    } catch {
      setPost(null);
    }
  }, [postId]);

  useEffect(() => {
    load();
  }, [load]);

  function openReply() {
    if (!session?.user) {
      signIn();
      return;
    }
    setError(null);
    setReplyOpen(true);
  }

  function cancelReply() {
    if (submitting) return;
    setReplyOpen(false);
    setReplyBody("");
    setError(null);
  }

  async function submitReply(e: React.FormEvent) {
    e.preventDefault();
    if (!session?.user) {
      signIn();
      return;
    }

    const trimmed = replyBody.trim();
    if (!trimmed) return;

    setError(null);
    setSubmitting(true);

    try {
      const data = await apiClient.request<{ post: Post }>(`/posts/${encodeURIComponent(postId)}/replies`, { method: "POST", body: JSON.stringify({ body: trimmed }) });
      setPost(data.post);
      setReplyBody("");
      setReplyOpen(false);
    } catch (error) {
      setError(error instanceof ApiClientError ? error.message : "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function acceptReply(replyId: string) {
    try {
      const data = await apiClient.request<{ post: Post }>(`/replies/${encodeURIComponent(replyId)}/accept`, { method: "POST", body: "{}" });
      setPost(data.post);
    } catch {
      // Non-critical marker action; keep the reader in place.
    }
  }

  async function deletePost() {
    const ok = await confirmDialog({
      title: "Delete this post?",
      message: "The post and all of its replies will be removed. This cannot be undone.",
      confirmText: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await apiClient.request(`/posts/${encodeURIComponent(postId)}`, { method: "DELETE" });
      router.replace("/community");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not delete the post.");
    }
  }

  async function deleteReply(replyId: string) {
    const ok = await confirmDialog({
      title: "Delete this reply?",
      message: "This cannot be undone.",
      confirmText: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await apiClient.request(`/replies/${encodeURIComponent(replyId)}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not delete the reply.");
    }
  }

  if (post === undefined) {
    return <div className="post-skeleton post-skeleton-thread w-full h-64 rounded-2xl bg-surface animate-pulse border border-line" />;
  }

  if (post === null) {
    return (
      <div className="empty-state text-center py-20 px-6 border border-line rounded-2xl bg-surface">
        <span className="block text-muted text-xs font-bold mb-2">Not found</span>
        <h2 className="text-xl font-bold text-ink">This post doesn&rsquo;t exist anymore.</h2>
      </div>
    );
  }

  const userId = session?.user?.id;
  const isAdmin = session?.user?.role === "admin";
  const isOwnPost = Boolean(userId && userId === post.authorId);
  const canDeletePost = isOwnPost || isAdmin;

  return (
    <div className="thread pt-20 sm:pt-28 pb-24">
      <Link
        href="/community"
        className="button button-ghost button-sm mb-7"
      >
        <ArrowLeft className="size-4 shrink-0" /> Back to community
      </Link>

      <div className="thread-post pb-10 border-b border-line">
        <div className="thread-post-head flex items-center flex-wrap gap-2 mb-3">
          {post.tag && (
            <span className="post-tag inline-block px-2.5 py-0.5 rounded-full text-[12px] font-semibold text-blue bg-blue/10 border border-blue/20">
              {post.tag}
            </span>
          )}
          {post.isLocked && (
            <span className="thread-locked inline-flex items-center gap-1.5 text-xs text-muted">
              <Lock className="size-3.5" /> Closed to new replies
            </span>
          )}
          {canDeletePost && (
            <button
              type="button"
              onClick={deletePost}
              className="button button-quiet button-xs ml-auto"
            >
              <Trash2 className="size-3.5" /> Delete
            </button>
          )}
        </div>

        <h1 className="text-[clamp(24px,3.4vw,32px)] font-bold tracking-tight leading-tight text-ink">
          {post.title}
        </h1>

        <div className="thread-author-row flex items-center gap-2.5 mt-4.5">
          <Avatar 
            name={post.author.name} 
            size={34}
            className="thread-avatar shrink-0 rounded-full"
          />
          <div>
            <div className="thread-author-name text-[13px] font-semibold text-ink">
              {post.author.name ?? "A student"}
            </div>
            <div className="thread-meta flex items-center gap-1.5 text-xs text-muted mt-0.5">
              <span>{formatDate(post.createdAt)}</span>
            </div>
          </div>
        </div>

        <p className="thread-body text-[15.5px] leading-[1.65] text-ink mt-5.5 whitespace-pre-wrap">
          {post.body}
        </p>
      </div>

      <div className="thread-replies mt-9">
        <div className="thread-replies-head flex items-end justify-between gap-5 mb-4.5">
          <div>
            <span className="thread-section-kicker block text-muted text-[12px] font-bold">
              Discussion
            </span>
            <h2 className="mt-1.5 text-ink text-[22px] font-semibold tracking-tight">
              {post.replies.length} {post.replies.length === 1 ? "Reply" : "Replies"}
            </h2>
          </div>
          {!post.isLocked && !replyOpen && (
            <button
              type="button"
              className="button button-primary button-sm thread-reply-trigger"
              onClick={openReply}
            >
              Reply
            </button>
          )}
        </div>

        {post.replies.length > 0 ? (
          <div className="reply-list grid gap-2.5">
            {post.replies.map((reply) => (
              <article
                key={reply.id}
                className={cn(
                  "reply p-5 border rounded-[14px] transition-colors",
                  reply.isAccepted
                    ? "reply-accepted bg-blue/5 border-blue/30 shadow-sm"
                    : "bg-bg border-line"
                )}
              >
                {reply.isAccepted && (
                  <div className="reply-accepted-badge inline-flex items-center gap-1.5 text-xs font-semibold text-blue mb-2.5">
                    <CheckCircle className="size-4 shrink-0" /> Accepted answer
                  </div>
                )}
                <p className="reply-body text-[14.5px] leading-relaxed text-ink whitespace-pre-wrap">
                  {reply.body}
                </p>
                <div className="reply-meta flex items-center flex-wrap gap-1.5 mt-3.5 text-muted text-[12px]">
                  <Avatar 
                    name={reply.author.name} 
                    size={23}
                    className="reply-avatar shrink-0 rounded-full"
                  />
                  <span className="font-medium text-ink">{reply.author.name ?? "A student"}</span>
                  <span className="dot opacity-50">·</span>
                  <span>{formatDate(reply.createdAt)}</span>
                  {(isAdmin || (userId && reply.authorId === userId)) && (
                    <button
                      type="button"
                      onClick={() => deleteReply(reply.id)}
                      className="ml-auto inline-flex items-center gap-1 bg-transparent border-0 p-0 text-[12px] text-muted hover:text-danger cursor-pointer"
                    >
                      <Trash2 className="size-3" /> Delete
                    </button>
                  )}
                  {isOwnPost && !reply.isAccepted && !post.isLocked && (
                    <button
                      type="button"
                      className="button button-ghost button-xs ml-auto"
                      onClick={() => acceptReply(reply.id)}
                    >
                      <Check className="size-3" /> Mark as answer
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="thread-empty-replies p-7 px-5 border border-dashed border-line rounded-[14px] bg-surface text-center sm:text-left">
            <span className="block text-[13px] font-semibold text-ink">No replies yet.</span>
            <p className="mt-1 text-muted text-[13px]">Be the first person to share an approach or help out.</p>
          </div>
        )}

        {!post.isLocked && replyOpen && (
          <form className="reply-form mt-5.5 p-5 border border-line rounded-2xl bg-surface flex flex-col gap-3.5" onSubmit={submitReply}>
            <div className="reply-form-head flex items-start justify-between gap-5 mb-1">
              <div>
                <span className="thread-section-kicker block text-muted text-[12px] font-bold">
                  Your reply
                </span>
                <p className="mt-1 text-muted text-[12.5px] leading-snug">
                  Share what you know, what you tried, or a useful direction.
                </p>
              </div>
              <button
                type="button"
                className="button button-quiet button-xs"
                onClick={cancelReply}
                disabled={submitting}
              >
                Cancel
              </button>
            </div>

            <textarea
              placeholder="Write a helpful reply…"
              value={replyBody}
              onChange={(e) => setReplyBody(e.target.value)}
              maxLength={REPLY_MAX}
              rows={6}
              required
              autoFocus
              className="field"
            />

            <div className="reply-form-footer flex items-center justify-between gap-4 mt-1">
              {error ? (
                <p className="composer-error text-danger text-xs font-medium">{error}</p>
              ) : (
                <span className="composer-count text-xs text-muted">
                  {replyBody.length}/{REPLY_MAX}
                </span>
              )}
              <button
                type="submit"
                className="button button-primary button-sm"
                disabled={submitting || !replyBody.trim()}
              >
                {submitting ? "Posting…" : "Post reply"}
              </button>
            </div>
          </form>
        )}

        {!post.isLocked && !replyOpen && post.replies.length > 0 && session?.user && (
          <button
            type="button"
            className="thread-secondary-reply mt-4 text-blue text-[13px] font-semibold hover:underline bg-transparent border-0 cursor-pointer text-left"
            onClick={openReply}
          >
            Add another reply
          </button>
        )}

        {post.isLocked && (
          <p className="thread-locked-note mt-6 text-muted text-[13.5px] text-center p-5 border border-line rounded-xl bg-surface">
            This thread is closed to new replies.
          </p>
        )}

        {!post.isLocked && !session?.user && !replyOpen && (
          <div className="composer-signin thread-signin mt-5.5 border border-line rounded-2xl p-7 text-center bg-surface">
            <p className="text-muted text-sm mb-3.5">Have something useful to add?</p>
            <button
              type="button"
              className="button button-primary button-sm"
              onClick={() => signIn()}
            >
              Sign in to reply
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
