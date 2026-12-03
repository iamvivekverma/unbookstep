"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Check, X, Clock, Mail } from "lucide-react";
import apiClient, { ApiClientError } from "@/api/client";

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
  reviewedAt: string | null;
  reviewedBy: string | null;
  createdAt: string;
};

export default function MentorApplicationsManager() {
  const [applications, setApplications] = useState<MentorApplication[]>([]);
  const [filter, setFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);

  async function loadApplications() {
    setLoading(true);
    try {
      const data = await apiClient.request<{ items: MentorApplication[] }>("/mentors/admin/applications?status=all");
      setApplications(data.items ?? []);
    } catch (error) {
      setToast({ message: error instanceof ApiClientError ? error.message : "Failed to load mentor applications.", type: "error" });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadApplications();
  }, []);

  async function handleApprove(id: string) {
    const app = applications.find((a) => a.id === id);
    const confirmed = window.confirm(`Approve ${app?.name || "this applicant"} as a technical mentor? An onboarding email will be sent.`);
    if (!confirmed) return;

    setActionLoading(id);
    try {
      const data = await apiClient.request<{ message?: string; mentor?: { emailSent?: boolean } }>(`/mentors/admin/applications/${id}/approve`, { method: "POST" });
      const base = data.message || "Mentor approved.";
      setToast({
        message: data.mentor?.emailSent === false ? `${base} The approval email could not be sent, so please tell them directly.` : base,
        type: data.mentor?.emailSent === false ? "error" : "success",
      });
      void loadApplications();
    } catch (error) {
      setToast({ message: error instanceof ApiClientError ? error.message : "Network error approving mentor.", type: "error" });
    } finally {
      setActionLoading(null);
    }
  }

  async function handleReject(id: string) {
    const reason = window.prompt("Optional reason for rejecting this application:");
    if (reason === null) return;
    const finalReason = reason.trim() || "No reason supplied.";

    setActionLoading(id);
    try {
      await apiClient.request(`/mentors/admin/applications/${id}/reject`, { method: "POST", body: JSON.stringify({ reason: finalReason }) });
      setToast({ message: "Application rejected.", type: "success" });
      void loadApplications();
    } catch (error) {
      setToast({ message: error instanceof ApiClientError ? error.message : "Network error rejecting application.", type: "error" });
    } finally {
      setActionLoading(null);
    }
  }

  const pendingCount = applications.filter((a) => a.status === "pending").length;
  const approvedCount = applications.filter((a) => a.status === "approved").length;
  const shownApplications = filter === "all" ? applications : applications.filter((a) => a.status === filter);

  return (
    <div className="space-y-6">
      {/* Toast */}
      {toast && (
        <div
          className={`p-4 rounded-xl text-sm flex items-center justify-between ${
            toast.type === "success"
              ? "bg-ink/5 border border-line text-ink"
              : "bg-danger/10 border border-danger/25 text-danger"
          }`}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-xs opacity-70 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      {/* Stats Summary */}
      <div className="admin-overview">
        <div className="admin-stat-card">
          <span>Total Applicants</span>
          <strong>{applications.length}</strong>
        </div>
        <div className="admin-stat-card">
          <span>Pending Review</span>
          <strong>{pendingCount}</strong>
        </div>
        <div className="admin-stat-card">
          <span>Approved Mentors</span>
          <strong>{approvedCount}</strong>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line-soft)] pb-3">
        {(["all", "pending", "approved", "rejected"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold  transition-all ${
              filter === tab
                ? "bg-[var(--ink)] text-[var(--bg)]"
                : "text-muted hover:text-ink hover:bg-[var(--nav-hover)]"
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Applications List */}
      {loading ? (
        <div className="py-12 text-center text-sm text-muted">Loading applications...</div>
      ) : shownApplications.length === 0 ? (
        <div className="py-16 text-center rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          <p className="text-muted text-sm">No mentor applications found in this filter.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {shownApplications.map((app) => (
            <div
              key={app.id}
              className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 space-y-4 shadow-2xs"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-lg font-bold text-ink">{app.name}</h3>
                    {app.roleTitle && (
                      <span className="text-xs text-muted font-medium">
                        ({app.roleTitle})
                      </span>
                    )}
                    <span
                      className={`text-[12px] font-semibold  px-2 py-0.5 rounded-full ${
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
                        <span className="rounded-full bg-ink/5 px-2 py-0.5 text-[12px] font-semibold text-muted" title="Sent before email codes existed. Approving gives the mentor role to whoever owns this address, so email the applicant first to confirm.">
                          Email not verified
                        </span>
                      )}
                    </span>
                    <span>•</span>
                    <span className="flex items-center gap-1">
                      <Clock size={12} />
                      Applied: {new Date(app.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {app.channelUrl && (
                    <a
                      href={app.channelUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="button button-ghost button-xs"
                    >
                      <span>YouTube ({app.youtubeChannel || "Channel"})</span>
                      <ArrowUpRight size={13} />
                    </a>
                  )}
                  {app.socialLinks?.github && (
                    <a
                      href={app.socialLinks.github}
                      target="_blank"
                      rel="noreferrer"
                      className="button button-ghost button-xs"
                    >
                      <span>GitHub</span>
                      <ArrowUpRight size={13} />
                    </a>
                  )}
                  {app.socialLinks?.linkedin && (
                    <a
                      href={app.socialLinks.linkedin}
                      target="_blank"
                      rel="noreferrer"
                      className="button button-ghost button-xs"
                    >
                      <span>LinkedIn</span>
                      <ArrowUpRight size={13} />
                    </a>
                  )}
                  {app.portfolioUrl && (
                    <a
                      href={app.portfolioUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="button button-ghost button-xs"
                    >
                      <span>Portfolio</span>
                      <ArrowUpRight size={13} />
                    </a>
                  )}
                </div>
              </div>

              {/* Details Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[var(--line-soft)] text-sm">
                <div>
                  <span className="text-xs text-muted block">
                    Technologies / Topics Taught
                  </span>
                  <p className="mt-0.5 text-ink font-medium">{app.topics}</p>
                </div>
                <div>
                  <span className="text-xs text-muted block">
                    Audience Reach / Subscribers
                  </span>
                  <p className="mt-0.5 text-ink font-medium">
                    {app.subscribers || "Not specified"}
                  </p>
                </div>
              </div>

              {app.bio && (
                <div className="pt-2">
                  <span className="text-xs text-muted block">
                    Course Pitch &amp; Background
                  </span>
                  <p className="mt-1 text-sm text-ink leading-relaxed whitespace-pre-wrap bg-[var(--bg)] p-3 rounded-xl border border-[var(--line-soft)]">
                    {app.bio}
                  </p>
                </div>
              )}

              {/* Action Buttons */}
              {app.status === "pending" && (
                <div className="pt-3 border-t border-[var(--line-soft)] flex items-center justify-end gap-3">
                  <button
                    type="button"
                    disabled={actionLoading === app.id}
                    onClick={() => handleReject(app.id)}
                    className="button button-quiet button-xs button-danger-quiet"
                  >
                    <X size={13} className="mr-1 inline" />
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={actionLoading === app.id}
                    onClick={() => handleApprove(app.id)}
                    className="button button-primary button-xs"
                  >
                    <Check size={13} className="mr-1 inline" />
                    {actionLoading === app.id ? "Approving & Dispatching Email..." : "Approve & Send Welcome Email"}
                  </button>
                </div>
              )}

              {app.status === "approved" && (
                <div className="pt-2 text-xs text-ink flex items-center gap-1.5">
                  <Check size={14} />
                  <span>Approved by {app.reviewedBy || "Admin"}. Official welcome email sent to {app.email}.</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
