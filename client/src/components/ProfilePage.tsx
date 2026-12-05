"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { signIn, signOut, useSession } from "@/features/auth/AuthProvider";
import { ArrowUpRight, MessageCircle } from "lucide-react";
import Avatar from "./Avatar";
import DeleteAccountDialog from "./DeleteAccountDialog";
import apiClient from "@/api/client";
import { parseApiDate } from "@/lib/date";

type ProfileData = {
  user: {
    id: string;
    name: string | null;
    email: string | null;
    image: string | null;
    createdAt: string;
  };
  posts: Array<{
    id: string;
    title: string;
    tag: string | null;
    createdAt: string;
    replyCount: number;
  }>;
  replies: Array<{
    id: string;
    body: string;
    isAccepted: boolean;
    createdAt: string;
    postId: string;
    postTitle: string;
  }>;
  learning: Array<{
    id: string;
    slug: string;
    title: string;
    totalVideos: number;
    completedVideos: number;
  }>;
};

function formatDate(iso: string) {
  return parseApiDate(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function ProfilePage() {
  const { data: session, status } = useSession();
  const [data, setData] = useState<ProfileData | null>(null);
  const [error, setError] = useState(false);
  const [accountAction, setAccountAction] = useState<"export" | "delete" | null>(null);
  const [accountMessage, setAccountMessage] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [mentorStatus, setMentorStatus] = useState<{
    status: "pending" | "approved" | "rejected";
    notes: string | null;
    revokedAt: string | null;
    suspensionReason: string | null;
    createdAt: string;
  } | null>(null);

  useEffect(() => {
    if (status !== "authenticated") return;

    let cancelled = false;

    apiClient.request<ProfileData>("/community/me")
      .then((json) => {
        if (!cancelled) setData(json);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });

    apiClient.request<{ application: typeof mentorStatus }>("/mentors/apply/my-status")
      .then((json) => {
        if (!cancelled) setMentorStatus(json.application ?? null);
      })
      .catch(() => {
        /* non-blocking */
      });

    return () => {
      cancelled = true;
    };
  }, [status]);

  if (status === "loading") {
    return <div className="profile-loading w-full h-70 rounded-2xl bg-surface animate-pulse border border-line" />;
  }

  if (!session?.user) {
    return (
      <div className="profile-guard max-w-[540px] mx-auto mt-15 p-8 sm:p-10 border border-line rounded-2xl bg-surface text-center shadow-sm">
        <span className="profile-kicker block text-muted text-[12px] font-bold">
          Community profile
        </span>
        <h1 className="mt-3 mb-2 text-2xl font-bold tracking-tight text-ink">
          Sign in to see your profile.
        </h1>
        <p className="text-muted text-sm mb-6">
          Your questions, replies and account details will appear here.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => signIn()}
            className="button button-primary button-sm"
          >
            Sign in
          </button>
          <Link href="/community" className="button button-ghost button-sm">
            Back to community
          </Link>
        </div>
      </div>
    );
  }

  const user = data?.user ?? {
    id: (session.user as any).id ?? "",
    name: session.user.name ?? null,
    email: session.user.email ?? null,
    image: session.user.image ?? null,
    createdAt: "",
  };

  async function downloadData() {
    setAccountAction("export");
    setAccountMessage(null);
    try {
      const payload = await apiClient.request<Record<string, unknown>>("/auth/data-export");
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "unbookstep-account-data.json";
      link.click();
      URL.revokeObjectURL(url);
      setAccountMessage("Your data download has started.");
    } catch {
      setAccountMessage("We could not prepare your data export. Please try again.");
    } finally {
      setAccountAction(null);
    }
  }

  async function deleteAccount(values: { confirmation: string; currentPassword?: string }) {
    setAccountAction("delete");
    setDeleteError(null);
    try {
      await apiClient.request("/auth/account", { method: "DELETE", body: JSON.stringify(values) });
      window.location.assign("/");
    } catch (requestError) {
      setDeleteError(requestError instanceof Error ? requestError.message : "We could not delete your account. Please try again.");
      setAccountAction(null);
    }
  }

  return (
    <div className="pt-4 sm:pt-8 md:pt-12 pb-24">
      <section className="profile-header-card flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 p-7 sm:p-8 border border-line rounded-2xl bg-surface mb-8 shadow-sm">
        <div className="profile-identity flex items-center gap-5">
          <Avatar 
            name={user.name} 
            email={user.email}
            size={76}
            className="profile-avatar shrink-0 rounded-full"
          />
          <div className="profile-copy">
            <span className="profile-kicker block text-muted text-[12px] font-bold">
              Your community profile
            </span>
            <h1 className="text-[22px] font-bold tracking-tight text-ink my-0.5">
              {user.name ?? "A student"}
            </h1>
            <p className="text-muted text-[13.5px]">
              {user.email ?? "Your account"}
            </p>
            {user.createdAt && (
              <span className="profile-member inline-block mt-1.5 text-muted text-xs">
                Member since {formatDate(user.createdAt)}
              </span>
            )}
          </div>
        </div>

        <div className="profile-actions flex items-center gap-2.5 shrink-0 w-full sm:w-auto">
          <Link
            href="/community"
            className="button button-ghost button-sm flex-1 sm:flex-initial"
          >
            Community <ArrowUpRight aria-hidden="true" className="size-4" />
          </Link>
          <button
            type="button"
            className="button button-ghost button-sm flex-1 sm:flex-initial"
            onClick={() => signOut({ callbackUrl: "/community" })}
          >
            Sign out
          </button>
        </div>
      </section>

      {error && (
        <p className="composer-error profile-error mb-6 text-danger text-sm font-medium">
          Couldn&rsquo;t load your community activity. Try refreshing.
        </p>
      )}

      {mentorStatus ? (
        <section className="profile-section mb-8 rounded-2xl border border-line bg-surface p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="profile-kicker block text-muted text-[12px] font-bold">Mentor Application</span>
              <h2 className="mt-1 text-lg font-bold tracking-tight text-ink">
                {mentorStatus.revokedAt
                  ? "Mentor access suspended"
                  : mentorStatus.status === "approved"
                    ? "Approved mentor"
                    : mentorStatus.status === "rejected"
                      ? "Application not approved"
                      : "Application under review"}
              </h2>
              <p className="mt-1 text-sm text-muted">
                {mentorStatus.revokedAt
                  ? mentorStatus.suspensionReason || "Contact support for help restoring mentor privileges."
                  : mentorStatus.status === "approved"
                    ? "Your mentor account is active. Open Mentor Studio to author and submit courses."
                    : mentorStatus.status === "rejected"
                      ? mentorStatus.notes || "You may update your details and re-apply anytime."
                      : `Submitted on ${formatDate(mentorStatus.createdAt)}. We review mentor applications within 2 business days.`}
              </p>
            </div>
            {mentorStatus.status === "approved" && !mentorStatus.revokedAt ? (
              <Link href="/mentor/studio" className="button button-primary button-sm">
                Open Mentor Studio
              </Link>
            ) : mentorStatus.status === "rejected" ? (
              <Link href="/mentor/apply" className="button button-ghost button-sm">
                Re-apply as Mentor
              </Link>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="profile-section mb-9 rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <span className="profile-kicker block text-muted text-[12px] font-bold">Account controls</span>
        <h2 className="mt-1 text-lg font-bold tracking-tight text-ink">Your data</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">Download the information currently associated with this account, or permanently delete your account and personal learning/community data. A deleted post is anonymised so another member&rsquo;s reply is not erased with it.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" className="button button-ghost" disabled={accountAction !== null} onClick={downloadData}>{accountAction === "export" ? "Preparing download…" : "Download my data"}</button>
          <button type="button" className="button button-danger" disabled={accountAction !== null} onClick={() => { setDeleteError(null); setDeleteOpen(true); }}>{accountAction === "delete" ? "Deleting account…" : "Delete my account"}</button>
        </div>
        {accountMessage ? <p className="mt-3 text-sm text-muted" role="status">{accountMessage}</p> : null}
        <DeleteAccountDialog
          open={deleteOpen}
          busy={accountAction === "delete"}
          error={deleteError}
          isMentor={session.user.role === "mentor"}
          onCancel={() => setDeleteOpen(false)}
          onConfirm={deleteAccount}
        />
      </section>

      <section className="profile-section mb-9">
        <div className="profile-section-head flex items-end justify-between mb-4">
          <div>
            <span className="profile-kicker block text-muted text-[12px] font-bold">
              Your learning
            </span>
            <h2 className="text-lg font-bold tracking-tight text-ink mt-0.5">Course progress</h2>
          </div>
          <span className="profile-count inline-flex items-center justify-center min-w-6 h-6 px-2 rounded-full bg-surface border border-line text-xs font-bold text-muted">
            {data?.learning?.length ?? 0}
          </span>
        </div>

        {data?.learning?.length ? (
          <div className="profile-learning-grid grid grid-cols-1 sm:grid-cols-2 gap-3">
            {data.learning.map((course) => {
              const pct = course.totalVideos ? Math.round((course.completedVideos / course.totalVideos) * 100) : 0;
              return (
                <Link
                  key={course.id}
                  href={`/courses/${course.slug}`}
                  className="profile-learning-card block p-4.5 border border-line rounded-2xl bg-surface shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md hover:border-blue/40"
                >
                  <div className="profile-learning-top flex items-center justify-between gap-3 text-[13px] font-medium text-ink">
                    <strong>{course.title}</strong>
                    <span className="text-blue text-[12px] font-bold">{pct}%</span>
                  </div>
                  <div className="profile-learning-track h-1 mt-3 overflow-hidden rounded-full bg-line">
                    <span
                      className="block h-full rounded-full bg-blue transition-[width] duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="mt-2.5 text-muted text-xs">
                    {course.completedVideos} of {course.totalVideos} lessons complete
                  </p>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="profile-empty p-8 border border-dashed border-line rounded-2xl bg-surface text-center flex flex-col items-center justify-center gap-3">
            <p className="text-muted text-[13.5px]">Start a course and your progress will appear here.</p>
            <Link
              href="/courses"
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-blue hover:underline"
            >
              Browse courses <ArrowUpRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        )}
      </section>

      <section className="profile-section mb-9">
        <div className="profile-section-head flex items-end justify-between mb-4">
          <div>
            <span className="profile-kicker block text-muted text-[12px] font-bold">
              Questions you asked
            </span>
            <h2 className="text-lg font-bold tracking-tight text-ink mt-0.5">Your posts</h2>
          </div>
          <span className="profile-count inline-flex items-center justify-center min-w-6 h-6 px-2 rounded-full bg-surface border border-line text-xs font-bold text-muted">
            {data?.posts.length ?? 0}
          </span>
        </div>

        {data?.posts.length ? (
          <div className="profile-post-list grid gap-2.5">
            {data.posts.map((post) => (
              <Link
                key={post.id}
                href={`/community/${post.id}`}
                className="profile-post-card flex items-center justify-between gap-4 p-4.5 border border-line rounded-xl bg-surface transition-all duration-200 hover:border-ink hover:bg-surface-2 group"
              >
                <div>
                  {post.tag && (
                    <span className="post-tag inline-block px-2.5 py-0.5 rounded-full text-[12px] font-semibold text-blue bg-blue/10 border border-blue/20 mb-1.5">
                      {post.tag}
                    </span>
                  )}
                  <h3 className="text-[14.5px] font-semibold text-ink group-hover:text-blue transition-colors">
                    {post.title}
                  </h3>
                  <p className="text-xs text-muted mt-1">{formatDate(post.createdAt)}</p>
                </div>
                <div className="profile-post-meta flex items-center gap-1.5 text-xs text-muted font-medium shrink-0">
                  <MessageCircle aria-hidden="true" className="size-4" />
                  {post.replyCount}
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="profile-empty p-8 border border-dashed border-line rounded-2xl bg-surface text-center flex flex-col items-center justify-center gap-3">
            <p className="text-muted text-[13.5px]">You haven&rsquo;t asked a question yet.</p>
            <Link
              href="/community"
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-blue hover:underline"
            >
              Ask your first question <ArrowUpRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        )}
      </section>

      <section className="profile-section mb-9">
        <div className="profile-section-head flex items-end justify-between mb-4">
          <div>
            <span className="profile-kicker block text-muted text-[12px] font-bold">
              Your participation
            </span>
            <h2 className="text-lg font-bold tracking-tight text-ink mt-0.5">Your replies</h2>
          </div>
          <span className="profile-count inline-flex items-center justify-center min-w-6 h-6 px-2 rounded-full bg-surface border border-line text-xs font-bold text-muted">
            {data?.replies.length ?? 0}
          </span>
        </div>

        {data?.replies.length ? (
          <div className="profile-reply-list grid gap-2.5">
            {data.replies.map((reply) => (
              <Link
                key={reply.id}
                href={`/community/${reply.postId}`}
                className="profile-reply-card block p-4.5 border border-line rounded-xl bg-surface transition-all duration-200 hover:border-ink hover:bg-surface-2 group"
              >
                <div className="profile-reply-top flex items-center gap-2 text-xs text-muted mb-1">
                  <span>Reply to</span>
                  {reply.isAccepted && <strong className="text-blue font-semibold">Accepted answer</strong>}
                </div>
                <h3 className="text-[14px] font-semibold text-ink group-hover:text-blue transition-colors">
                  {reply.postTitle}
                </h3>
                <p className="text-[13px] text-muted line-clamp-2 mt-1.5 leading-relaxed">
                  {reply.body}
                </p>
                <span className="profile-reply-date block text-[12px] text-muted mt-2">
                  {formatDate(reply.createdAt)}
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="profile-empty p-8 border border-dashed border-line rounded-2xl bg-surface text-center flex flex-col items-center justify-center gap-3">
            <p className="text-muted text-[13.5px]">You haven&rsquo;t replied to a community question yet.</p>
            <Link
              href="/community"
              className="inline-flex items-center gap-1 text-[13px] font-semibold text-blue hover:underline"
            >
              Browse questions <ArrowUpRight aria-hidden="true" className="size-4" />
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
