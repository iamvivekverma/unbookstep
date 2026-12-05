"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, X, Clock, Mail } from "lucide-react";
import apiClient, { ApiClientError } from "@/api/client";
import { useConfirm } from "./ConfirmDialog";
import PaginationBar from "./admin/PaginationBar";

type MentorApplication = {
  id: string;
  name: string;
  email: string;
  roleTitle?: string | null;
  youtubeChannel?: string | null;
  channelUrl?: string | null;
  portfolioUrl?: string | null;
  subscribers: string | null;
  topics: string;
  bio: string | null;
  socialLinks?: {
    github?: string | null;
    linkedin?: string | null;
    website?: string | null;
  } | null;
  /** False for applications sent before email codes existed: nobody ever proved they own this address. */
  emailVerified?: boolean;
  status: "pending" | "approved" | "rejected";
  notes: string | null;
  approvalEmailSent?: boolean | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  createdAt: string;
};

type AdminMentorRow = {
  id: string;
  name: string;
  slug: string;
  title: string;
  email: string | null;
  userRole: string | null;
  isSuspended: boolean;
  suspendedAt: string | null;
  suspensionReason: string | null;
  courseCount: number;
  publishedCourseCount: number;
  createdAt: string;
};

type Counts = { total: number; pending: number; approved: number; rejected: number };
type PageMeta = { page: number; limit: number; total: number; totalPages: number };
type StatusFilter = "pending" | "approved" | "rejected" | "all";
type SubSection = "applications" | "directory";

const PAGE_LIMIT = 20;

function waitingLabel(createdAtIso: string): { text: string; overdue: boolean } {
  const days = Math.max(0, Math.floor((Date.now() - new Date(createdAtIso).getTime()) / 86_400_000));
  if (days === 0) return { text: "Submitted today", overdue: false };
  if (days === 1) return { text: "Waiting 1 day", overdue: false };
  return { text: `Waiting ${days} days`, overdue: days >= 2 };
}

export default function MentorApplicationsManager() {
  const confirmDialog = useConfirm();
  const [section, setSection] = useState<SubSection>("applications");
  const [applications, setApplications] = useState<MentorApplication[]>([]);
  const [mentors, setMentors] = useState<AdminMentorRow[]>([]);
  const [counts, setCounts] = useState<Counts>({ total: 0, pending: 0, approved: 0, rejected: 0 });
  const [meta, setMeta] = useState<PageMeta>({ page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 1 });
  const [filter, setFilter] = useState<StatusFilter>("pending");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [suspendingId, setSuspendingId] = useState<string | null>(null);
  const [suspendReason, setSuspendReason] = useState("");
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiClient.request<{ items: AdminMentorRow[] }>("/mentors/admin/directory?page=1&limit=100");
      setMentors(data.items ?? []);
    } catch (error) {
      setToast({
        message: error instanceof ApiClientError ? error.message : "Failed to load mentor directory.",
        type: "error",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadApplications = useCallback(async (targetFilter: StatusFilter = filter, targetPage: number = page) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    try {
      const data = await apiClient.request<{
        items: MentorApplication[];
        counts?: Counts;
        meta?: PageMeta;
      }>(`/mentors/admin/applications?status=${targetFilter}&page=${targetPage}&limit=${PAGE_LIMIT}`, {
        signal: ctrl.signal,
      });
      setApplications(data.items ?? []);
      if (data.counts) setCounts(data.counts);
      if (data.meta) setMeta(data.meta);
    } catch (error: any) {
      if (error?.name === "AbortError") return;
      setToast({
        message: error instanceof ApiClientError ? error.message : "Failed to load mentor applications.",
        type: "error",
      });
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  }, [filter, page]);

  useEffect(() => {
    if (section === "applications") {
      void loadApplications(filter, page);
      return () => abortRef.current?.abort();
    }
    void loadDirectory();
  }, [section, filter, page, loadApplications, loadDirectory]);

  async function handleApprove(app: MentorApplication) {
    const needsOverride = app.emailVerified === false;
    const confirmed = await confirmDialog({
      title: needsOverride ? "Approve unverified application?" : `Approve ${app.name}?`,
      message: needsOverride
        ? `This legacy application's email (${app.email}) was never verified by OTP. Approving grants Mentor Studio authoring access to whoever owns ${app.email}. Confirm you verified ownership manually.`
        : `Approve ${app.name} as a technical mentor? This grants Mentor Studio authoring access to ${app.email} (courses still require admin review before publishing).`,
      confirmText: needsOverride ? "Confirm & Approve" : "Approve Mentor",
      danger: needsOverride,
    });
    if (!confirmed) return;

    setActionLoading(app.id);
    try {
      const data = await apiClient.request<{ message?: string; mentor?: { emailSent?: boolean } }>(
        `/mentors/admin/applications/${app.id}/approve`,
        {
          method: "POST",
          body: JSON.stringify(needsOverride ? { allowUnverified: true } : {}),
        }
      );
      const base = data.message || "Mentor approved.";
      setToast({
        message:
          data.mentor?.emailSent === false
            ? `${base} The approval email could not be sent, so please tell them directly.`
            : base,
        type: data.mentor?.emailSent === false ? "error" : "success",
      });
      await loadApplications(filter, page);
    } catch (error) {
      setToast({
        message: error instanceof ApiClientError ? error.message : "Network error approving mentor.",
        type: "error",
      });
    } finally {
      setActionLoading(null);
    }
  }

  async function submitReject(id: string) {
    const finalReason = rejectReason.trim();
    if (finalReason.length < 2) {
      setToast({ message: "Enter a brief reason to send in the rejection email.", type: "error" });
      return;
    }
    setActionLoading(id);
    try {
      const res = await apiClient.request<{ emailSent?: boolean }>(`/mentors/admin/applications/${id}/reject`, {
        method: "POST",
        body: JSON.stringify({ reason: finalReason }),
      });
      setRejectingId(null);
      setRejectReason("");
      setToast({
        message: res?.emailSent === false
          ? "Application rejected, but the rejection email failed to dispatch."
          : "Application rejected and feedback email sent to applicant.",
        type: res?.emailSent === false ? "error" : "success",
      });
      await loadApplications(filter, page);
    } catch (error) {
      setToast({
        message: error instanceof ApiClientError ? error.message : "Network error rejecting application.",
        type: "error",
      });
    } finally {
      setActionLoading(null);
    }
  }

  async function handleResendWelcome(app: MentorApplication) {
    setActionLoading(app.id);
    try {
      const res = await apiClient.request<{ emailSent?: boolean }>(`/mentors/admin/applications/${app.id}/resend-welcome`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      setToast({
        message: res.emailSent ? `Welcome email re-sent to ${app.email}.` : "Email server failed to deliver the welcome email.",
        type: res.emailSent ? "success" : "error",
      });
      await loadApplications(filter, page);
    } catch (error) {
      setToast({ message: error instanceof ApiClientError ? error.message : "Could not resend welcome email.", type: "error" });
    } finally {
      setActionLoading(null);
    }
  }

  async function handleSuspendMentor(mentorId: string) {
    const reason = suspendReason.trim();
    if (reason.length < 2) {
      setToast({ message: "Enter a short reason for suspending this mentor.", type: "error" });
      return;
    }
    setActionLoading(mentorId);
    try {
      await apiClient.request(`/mentors/admin/${mentorId}/suspend`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      });
      setSuspendingId(null);
      setSuspendReason("");
      setToast({ message: "Mentor suspended. Studio access revoked and live courses unpublished.", type: "success" });
      await loadDirectory();
    } catch (error) {
      setToast({ message: error instanceof ApiClientError ? error.message : "Failed to suspend mentor.", type: "error" });
    } finally {
      setActionLoading(null);
    }
  }

  async function handleReactivateMentor(mentor: AdminMentorRow) {
    const confirmed = await confirmDialog({
      title: `Reactivate ${mentor.name}?`,
      message: "This restores Mentor Studio authoring access. Previously unpublished courses remain unpublished until reviewed.",
      confirmText: "Reactivate",
    });
    if (!confirmed) return;
    setActionLoading(mentor.id);
    try {
      await apiClient.request(`/mentors/admin/${mentor.id}/reactivate`, { method: "POST", body: JSON.stringify({}) });
      setToast({ message: `${mentor.name} reactivated.`, type: "success" });
      await loadDirectory();
    } catch (error) {
      setToast({ message: error instanceof ApiClientError ? error.message : "Failed to reactivate mentor.", type: "error" });
    } finally {
      setActionLoading(null);
    }
  }

  const totalPages = Math.max(1, meta.totalPages || 1);

  return (
    <div className="space-y-6">
      {toast && (
        <div
          className={`p-4 rounded-xl text-sm flex items-center justify-between ${
            toast.type === "success"
              ? "bg-ink/5 border border-line text-ink"
              : "bg-danger/10 border border-danger/25 text-danger"
          }`}
          role="alert"
        >
          <span>{toast.message}</span>
          <button type="button" onClick={() => setToast(null)} aria-label="Dismiss notice" className="text-xs opacity-70 hover:opacity-100">
            ✕
          </button>
        </div>
      )}

      {/* Server-wide KPI Summary */}
      <div className="admin-overview">
        <div className="admin-stat-card">
          <span>Total Applicants</span>
          <strong>{counts.total}</strong>
        </div>
        <div className="admin-stat-card">
          <span>Pending Review</span>
          <strong>{counts.pending}</strong>
        </div>
        <div className="admin-stat-card">
          <span>Approved Mentors</span>
          <strong>{counts.approved}</strong>
        </div>
      </div>

      {/* Section switcher: Review Applications vs Mentor Directory */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line-soft)] pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSection("applications")}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
              section === "applications"
                ? "bg-[var(--ink)] text-[var(--bg)]"
                : "text-muted hover:text-ink hover:bg-[var(--nav-hover)]"
            }`}
          >
            Applications ({counts.pending} pending)
          </button>
          <button
            type="button"
            onClick={() => setSection("directory")}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
              section === "directory"
                ? "bg-[var(--ink)] text-[var(--bg)]"
                : "text-muted hover:text-ink hover:bg-[var(--nav-hover)]"
            }`}
          >
            Mentor Directory ({counts.approved})
          </button>
        </div>

        {section === "applications" ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {(["pending", "approved", "rejected", "all"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setFilter(tab);
                  setPage(1);
                }}
                className={`rounded-full px-3 py-1 text-xs font-semibold capitalize transition-all ${
                  filter === tab
                    ? "bg-ink/10 text-ink border border-[var(--line)]"
                    : "text-muted hover:text-ink"
                }`}
              >
                {tab}
                {tab === "pending" && counts.pending > 0 ? ` (${counts.pending})` : ""}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {section === "directory" ? (
        loading ? (
          <div className="py-12 text-center text-sm text-muted">Loading mentors...</div>
        ) : mentors.length === 0 ? (
          <div className="py-16 text-center rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
            <p className="text-muted text-sm">No mentor profiles exist yet.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {mentors.map((mentor) => (
              <div key={mentor.id} className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-ink">{mentor.name}</h3>
                      <span className="text-xs text-muted">{mentor.title}</span>
                      {mentor.isSuspended ? (
                        <span className="rounded-full border border-danger/30 bg-danger/10 px-2.5 py-0.5 text-[11px] font-semibold text-danger">
                          Suspended
                        </span>
                      ) : (
                        <span className="rounded-full border border-line bg-ink/5 px-2.5 py-0.5 text-[11px] font-semibold text-ink">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {mentor.email ?? "No linked account"} · {mentor.courseCount} courses ({mentor.publishedCourseCount} live)
                    </p>
                    {mentor.isSuspended && mentor.suspensionReason ? (
                      <p className="mt-1 text-xs text-danger">Reason: {mentor.suspensionReason}</p>
                    ) : null}
                  </div>
                  <div>
                    {mentor.isSuspended ? (
                      <button
                        type="button"
                        disabled={actionLoading === mentor.id}
                        onClick={() => void handleReactivateMentor(mentor)}
                        className="button button-primary button-xs"
                      >
                        Reactivate
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={actionLoading === mentor.id}
                        onClick={() => {
                          setSuspendingId(suspendingId === mentor.id ? null : mentor.id);
                          setSuspendReason("");
                        }}
                        className="button button-quiet button-xs button-danger-quiet"
                      >
                        Suspend access
                      </button>
                    )}
                  </div>
                </div>
                {suspendingId === mentor.id ? (
                  <div className="pt-3 border-t border-[var(--line-soft)] space-y-2">
                    <textarea
                      rows={2}
                      value={suspendReason}
                      onChange={(e) => setSuspendReason(e.target.value)}
                      placeholder="Reason for suspending this mentor (unpublishes active courses and revokes studio access)..."
                      className="field text-sm"
                    />
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setSuspendingId(null)} className="button button-ghost button-xs">
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={actionLoading === mentor.id}
                        onClick={() => void handleSuspendMentor(mentor.id)}
                        className="button button-quiet button-xs button-danger-quiet"
                      >
                        Confirm Suspend
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )
      ) : loading ? (
        <div className="py-12 text-center text-sm text-muted">Loading applications...</div>
      ) : applications.length === 0 ? (
        <div className="py-16 text-center rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          <p className="text-muted text-sm">No mentor applications found in this filter.</p>
        </div>
      ) : (
        <>
          <div className="space-y-4">
            {applications.map((app) => (
              <div
                key={app.id}
                className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 space-y-4 shadow-2xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="text-lg font-bold text-ink">{app.name}</h3>
                      {app.roleTitle && <span className="text-xs text-muted font-medium">({app.roleTitle})</span>}
                      <span
                        className={`text-[12px] font-semibold px-2 py-0.5 rounded-full ${
                          app.status === "approved"
                            ? "bg-ink/5 text-ink border border-line"
                            : app.status === "rejected"
                              ? "bg-danger/10 text-danger border border-danger/25"
                              : "bg-ink/5 text-muted border border-line"
                        }`}
                      >
                        {app.status}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted">
                      <span className="flex items-center gap-1">
                        <Mail size={12} />
                        <a href={`mailto:${app.email}`} className="hover:underline text-ink">
                          {app.email}
                        </a>
                        {app.emailVerified ? (
                          <span className="rounded-full bg-ink/5 px-2 py-0.5 text-[12px] font-semibold text-ink" title="The applicant entered a code we emailed to this address.">
                            Email verified
                          </span>
                        ) : (
                          <span className="rounded-full bg-danger/10 px-2 py-0.5 text-[12px] font-semibold text-danger" title="Sent before email codes existed. Confirm ownership before approving.">
                            Email not verified
                          </span>
                        )}
                      </span>
                      <span>•</span>
                      <span className="flex items-center gap-1">
                        <Clock size={12} />
                        Applied: {new Date(app.createdAt).toLocaleDateString()}
                      </span>
                      {app.status === "pending" ? (() => {
                        const sla = waitingLabel(app.createdAt);
                        return (
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${sla.overdue ? "bg-danger/10 text-danger border border-danger/25" : "bg-ink/5 text-muted border border-line"}`}>
                            {sla.text}
                          </span>
                        );
                      })() : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {app.channelUrl && (
                      <a href={app.channelUrl} target="_blank" rel="noreferrer" className="button button-ghost button-xs">
                        <span>YouTube ({app.youtubeChannel || "Channel"})</span>
                        <ArrowUpRight size={13} />
                      </a>
                    )}
                    {app.socialLinks?.github && (
                      <a href={app.socialLinks.github} target="_blank" rel="noreferrer" className="button button-ghost button-xs">
                        <span>GitHub</span>
                        <ArrowUpRight size={13} />
                      </a>
                    )}
                    {app.socialLinks?.linkedin && (
                      <a href={app.socialLinks.linkedin} target="_blank" rel="noreferrer" className="button button-ghost button-xs">
                        <span>LinkedIn</span>
                        <ArrowUpRight size={13} />
                      </a>
                    )}
                    {app.portfolioUrl && (
                      <a href={app.portfolioUrl} target="_blank" rel="noreferrer" className="button button-ghost button-xs">
                        <span>Portfolio</span>
                        <ArrowUpRight size={13} />
                      </a>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[var(--line-soft)] text-sm">
                  <div>
                    <span className="text-xs text-muted block">Technologies / Topics Taught</span>
                    <p className="mt-0.5 text-ink font-medium">{app.topics}</p>
                  </div>
                  <div>
                    <span className="text-xs text-muted block">Audience Reach / Subscribers</span>
                    <p className="mt-0.5 text-ink font-medium">{app.subscribers || "Not specified"}</p>
                  </div>
                </div>

                {app.bio && (
                  <div className="pt-2">
                    <span className="text-xs text-muted block">Course Pitch &amp; Background</span>
                    <p className="mt-1 text-sm text-ink leading-relaxed whitespace-pre-wrap bg-[var(--bg)] p-3 rounded-xl border border-[var(--line-soft)]">
                      {app.bio}
                    </p>
                  </div>
                )}

                {app.status === "pending" && (
                  rejectingId === app.id ? (
                    <div className="pt-3 border-t border-[var(--line-soft)] space-y-3">
                      <label className="block text-xs font-medium text-muted">
                        Rejection feedback (emailed to the applicant and stored in audit logs)
                        <textarea
                          rows={2}
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="Explain clearly what to strengthen before re-applying..."
                          className="field mt-1.5"
                          maxLength={1000}
                        />
                      </label>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setRejectingId(null);
                            setRejectReason("");
                          }}
                          className="button button-ghost button-xs"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={actionLoading === app.id}
                          onClick={() => void submitReject(app.id)}
                          className="button button-quiet button-xs button-danger-quiet"
                        >
                          {actionLoading === app.id ? "Rejecting..." : "Confirm Rejection"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="pt-3 border-t border-[var(--line-soft)] flex items-center justify-end gap-3">
                      <button
                        type="button"
                        disabled={actionLoading === app.id}
                        onClick={() => {
                          setRejectingId(app.id);
                          setRejectReason("");
                        }}
                        className="button button-quiet button-xs button-danger-quiet"
                      >
                        <X size={13} className="mr-1 inline" />
                        Reject
                      </button>
                      <button
                        type="button"
                        disabled={actionLoading === app.id}
                        onClick={() => void handleApprove(app)}
                        className="button button-primary button-xs"
                      >
                        <Check size={13} className="mr-1 inline" />
                        {actionLoading === app.id ? "Approving & Dispatching Email..." : "Approve & Send Welcome Email"}
                      </button>
                    </div>
                  )
                )}

                {app.status === "approved" && (
                  <div className="pt-2 text-xs text-ink flex items-center justify-between gap-2 flex-wrap border-t border-[var(--line-soft)]">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Check size={14} />
                      <span>
                        Approved by {app.reviewedBy || "Admin"}
                        {app.reviewedAt ? ` on ${new Date(app.reviewedAt).toLocaleDateString()}` : ""}.{" "}
                        {app.approvalEmailSent === false
                          ? `Welcome email failed to send to ${app.email}.`
                          : app.approvalEmailSent === true
                            ? `Welcome email sent to ${app.email}.`
                            : `Onboarding email: ${app.email}.`}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={actionLoading === app.id}
                      onClick={() => void handleResendWelcome(app)}
                      className="button button-ghost button-xs"
                    >
                      {app.approvalEmailSent === false ? "Retry welcome email" : "Resend welcome email"}
                    </button>
                  </div>
                )}

                {app.status === "rejected" && (
                  <div className="pt-2 text-xs text-muted space-y-1 border-t border-[var(--line-soft)]">
                    <p>
                      Rejected by <strong className="text-ink">{app.reviewedBy || "Admin"}</strong>
                      {app.reviewedAt ? ` on ${new Date(app.reviewedAt).toLocaleDateString()}` : ""}.
                    </p>
                    {app.notes ? <p className="text-danger">Reason: {app.notes}</p> : null}
                  </div>
                )}
              </div>
            ))}
          </div>

          {!loading ? (
            <PaginationBar
              page={meta.page}
              totalPages={totalPages}
              summary={`Page ${meta.page} of ${totalPages} (${meta.total} matching)`}
              disabled={loading}
              onPageChange={setPage}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
