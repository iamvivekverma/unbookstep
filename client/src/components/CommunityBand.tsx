import Link from "next/link";
import { ArrowUpRight, MessageSquare, Plus } from "lucide-react";
import type { CommunityPreview } from "@/api/server";
import Avatar from "@/components/Avatar";

/**
 * "Don't get stuck alone": the pitch on the left, and on the right the thing itself, the newest real
 * questions as a thread with a prompt to add yours at the end. A hairline links the people in it.
 */
export default function CommunityBand({ posts }: { posts: CommunityPreview[] }) {
  return (
    <section className="community-section">
      <div  className="w-[min(var(--container-max),100%)] mx-auto grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] items-center gap-[clamp(28px,5vw,72px)] p-[clamp(28px,5vw,56px)] border border-[var(--line-soft)] rounded-[var(--radius-tile)] text-[var(--ink)]">
        <div className="cm-copy">
          <h2>Don&rsquo;t get stuck alone.</h2>
          <p>
            Ask a question, share what you built, find a better approach, and learn with people building alongside you.
          </p>
          <Link className="button button-primary" href="/community">
            <MessageSquare size={16} aria-hidden="true" />
            Enter the community
          </Link>
        </div>

        <div className="cm-thread">
          {posts.length > 0 ? (
            <ol className="cm-list" aria-label="Latest questions">
              {posts.map((post) => (
                <li key={post.id}>
                  <Link href={`/community/${post.id}`} className="cm-row">
                    <Avatar name={post.authorName} size={34} className="cm-avatar" />
                    <span className="cm-text">
                      <span className="cm-title">{post.title}</span>
                      <span className="cm-meta">
                        <span className="cm-who">{post.authorName ?? "A student"}</span>
                        <time dateTime={post.createdAt}>{post.ago}</time>
                      </span>
                    </span>
                    <span
                      className="cm-replies"
                      aria-label={`${post.replyCount} ${post.replyCount === 1 ? "reply" : "replies"}`}
                    >
                      <MessageSquare size={14} aria-hidden="true" />
                      {post.replyCount}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          ) : (
            <p className="cm-empty">No questions yet. Yours can be the first.</p>
          )}

          <Link href="/community" className="cm-ask">
            <span className="cm-ask-node" aria-hidden="true">
              <Plus size={16} />
            </span>
            <span className="cm-ask-text">Stuck on something? Ask it here.</span>
            <ArrowUpRight size={16} aria-hidden="true" className="cm-ask-go" />
          </Link>
        </div>
      </div>
    </section>
  );
}
