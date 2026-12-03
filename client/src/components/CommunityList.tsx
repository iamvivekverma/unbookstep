"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { MessageCircle, Pin, Lock, ArrowUpRight, Search, SlidersHorizontal } from "lucide-react";
import NewPostForm from "./NewPostForm";
import Avatar from "./Avatar";
import apiClient from "@/api/client";
import { parseApiDate } from "@/lib/date";

type PostSummary = {
  id: string;
  title: string;
  body: string;
  tag: string | null;
  isPinned: boolean;
  isLocked: boolean;
  createdAt: string;
  replyCount: number;
  author: { name: string | null; image: string | null };
};

function timeAgo(iso: string) {
  const parsed = parseApiDate(iso);
  const diffMs = Date.now() - parsed.getTime();
  const mins = Math.max(0, Math.floor(diffMs / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return parsed.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function CommunityList() {
  const [posts, setPosts] = useState<PostSummary[] | null>(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [activeTag, setActiveTag] = useState("");
  const [sort, setSort] = useState<"recent" | "replies">("recent");

  const load = useCallback(async () => {
    try {
      setError(false);
      const data = await apiClient.request<{ items: PostSummary[] }>("/posts?limit=50");
      setPosts(data.items);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const tags = Array.from(new Set((posts ?? []).map((post) => post.tag).filter(Boolean) as string[]));
  const visiblePosts = [...(posts ?? [])]
    .filter((post) => {
      const q = query.trim().toLowerCase();
      if (activeTag && post.tag !== activeTag) return false;
      if (!q) return true;
      return `${post.title} ${post.body} ${post.tag ?? ""} ${post.author.name ?? ""}`.toLowerCase().includes(q);
    })
    .sort((a, b) => {
      if (sort === "replies") return Number(b.replyCount) - Number(a.replyCount);
      return parseApiDate(b.createdAt).getTime() - parseApiDate(a.createdAt).getTime();
    });

  return (
    <div className="community-feed w-full">
      <div className="community-composer-card mb-8">
        <div>
          <span className="community-kicker">Ask the community</span>
          <h2>What are you stuck on?</h2>
          <p>
            Give people enough context to understand the problem and help you move forward.
          </p>
        </div>
        <NewPostForm onCreated={load} />
      </div>

      {error && (
        <div className="community-error-card p-5 rounded-2xl border border-danger/30 bg-danger/5 flex justify-between items-center gap-4 mb-6">
          <div>
            <strong className="text-[14px] text-ink font-semibold">Couldn&rsquo;t load the community.</strong>
            <p className="text-[13px] text-muted m-0">Check your connection and try again.</p>
          </div>
          <button
            type="button"
            className="button button-ghost button-sm"
            onClick={load}
          >
            Try again
          </button>
        </div>
      )}

      <div className="community-feed-head">
        <div>
          <span className="community-kicker">Recent discussions</span>
          <h2>Questions from the community</h2>
        </div>
        <span className="community-count">{posts?.length ?? 0}</span>
      </div>

      <div className="community-toolbar">
        <label className="community-search">
          <Search aria-hidden="true" />
          <span className="sr-only">Search questions</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search questions"
          />
        </label>
        <label className="community-sort">
          <SlidersHorizontal aria-hidden="true" />
          <span className="sr-only">Sort questions</span>
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as "recent" | "replies")}
          >
            <option value="recent">Recent</option>
            <option value="replies">Most replies</option>
          </select>
        </label>
      </div>

      {tags.length > 0 ? (
        <div className="community-tag-filter" aria-label="Question tags">
          <button
            type="button"
            className={`community-filter-chip${!activeTag ? " active" : ""}`}
            onClick={() => setActiveTag("")}
          >
            All
          </button>
          {tags.slice(0, 8).map((tag) => (
            <button
              key={tag}
              type="button"
              className={`community-filter-chip${activeTag === tag ? " active" : ""}`}
              onClick={() => setActiveTag(tag)}
            >
              #{tag}
            </button>
          ))}
        </div>
      ) : null}

      {posts === null && !error ? (
        <div className="community-card-list flex flex-col gap-3" aria-label="Loading discussions">
          <div className="community-question-skeleton h-28 rounded-2xl bg-surface animate-pulse" />
          <div className="community-question-skeleton h-28 rounded-2xl bg-surface animate-pulse" />
          <div className="community-question-skeleton h-28 rounded-2xl bg-surface animate-pulse" />
        </div>
      ) : posts && posts.length === 0 ? (
        <div className="community-empty-card py-16 px-6 text-center rounded-2xl border border-line bg-surface flex flex-col items-center justify-center gap-2">
          <span className="community-kicker text-[12px] font-bold text-muted">Nothing here yet</span>
          <h2 className="text-[20px] font-semibold text-ink m-0">Be the first to ask something.</h2>
          <p className="text-[14px] text-muted m-0">Small questions are welcome. Share what you tried, what happened, and what you expected.</p>
        </div>
      ) : (
        <div className="community-card-list flex flex-col gap-3">
          {visiblePosts.map((post) => (
            <Link
              href={`/community/${post.id}`}
              className="community-question-card group rounded-[18px] border border-line bg-surface p-5 sm:px-6 sm:py-5.5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 no-underline text-inherit transition-all duration-150 hover:border-black/25 dark:hover:border-white/25 hover:shadow-[0_10px_28px_-12px_rgba(0,0,0,0.08)] hover:-translate-y-0.5"
              key={post.id}
            >
              <div className="community-question-main min-w-0 flex-1">
                <div className="community-question-labels flex flex-wrap items-center gap-2 mb-2">
                  {post.isPinned && (
                    <span className="question-status inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[12px] font-bold bg-blue/10 text-blue">
                      <Pin className="size-3" /> Pinned
                    </span>
                  )}
                  {post.isLocked && (
                    <span className="question-status inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[12px] font-bold bg-black/10 dark:bg-white/10 text-muted">
                      <Lock className="size-3" /> Closed
                    </span>
                  )}
                  {post.tag && (
                    <span className="post-tag px-2.5 py-0.5 rounded-full text-[12px] font-medium bg-black/5 dark:bg-white/5 text-muted">
                      {post.tag}
                    </span>
                  )}
                </div>
                <h3 className="text-[17px] font-semibold tracking-tight m-0 mb-1.5 text-ink leading-snug">
                  {post.title}
                </h3>
                <p className="community-question-excerpt text-[13.5px] text-muted m-0 mb-3 leading-relaxed line-clamp-2">
                  {post.body.length > 190 ? `${post.body.slice(0, 190)}…` : post.body}
                </p>
                <div className="community-question-author flex items-center gap-2 text-[12.5px] text-muted">
                  <Avatar name={post.author.name} size={23} className="thread-avatar" />
                  <strong className="text-ink font-medium">{post.author.name ?? "A student"}</strong>
                  <span>·</span>
                  <span>{timeAgo(post.createdAt)}</span>
                </div>
              </div>

              <div className="community-question-side flex items-center gap-4 shrink-0 sm:self-center">
                <div className="community-reply-count flex items-center gap-1.5 text-[13px] text-muted tabular-nums">
                  <MessageCircle className="size-4" aria-hidden="true" />
                  <strong className="text-ink">{post.replyCount}</strong>
                  <span>{post.replyCount === 1 ? "reply" : "replies"}</span>
                </div>
                <ArrowUpRight
                  aria-hidden="true"
                  className="community-question-arrow size-4 text-muted transition-transform duration-150 group-hover:text-ink group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                />
              </div>
            </Link>
          ))}
        </div>
      )}

      {posts && posts.length > 0 && visiblePosts.length === 0 ? (
        <div className="community-empty-card py-16 px-6 text-center rounded-2xl border border-line bg-surface flex flex-col items-center justify-center gap-2 mt-6">
          <span className="community-kicker text-[12px] font-bold text-muted">No matches</span>
          <h2 className="text-[20px] font-semibold text-ink m-0">Nothing matched that search.</h2>
          <p className="text-[14px] text-muted m-0">Try a different phrase or clear the search field.</p>
        </div>
      ) : null}
    </div>
  );
}
