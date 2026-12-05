"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink, Save } from "lucide-react";
import apiClient, { ApiClientError } from "@/api/client";
import { studioMessage } from "@/lib/admin/studio-errors";

type MentorProfileData = {
  id: string;
  name: string;
  slug: string;
  title: string;
  bio: string;
  youtubeChannel: string;
  youtubeUrl: string;
  subscribers: string;
  topics: string[];
  social: {
    github?: string | null;
    twitter?: string | null;
    linkedin?: string | null;
    website?: string | null;
  };
};

type FormState = {
  name: string;
  title: string;
  bio: string;
  youtubeChannel: string;
  youtubeUrl: string;
  subscribers: string;
  topicsText: string;
  githubUrl: string;
  twitterUrl: string;
  linkedinUrl: string;
  websiteUrl: string;
};

const toForm = (p: MentorProfileData): FormState => ({
  name: p.name ?? "",
  title: p.title ?? "",
  bio: p.bio ?? "",
  youtubeChannel: p.youtubeChannel ?? "",
  youtubeUrl: p.youtubeUrl ?? "",
  subscribers: p.subscribers ?? "",
  topicsText: (p.topics ?? []).join(", "),
  githubUrl: p.social?.github ?? "",
  twitterUrl: p.social?.twitter ?? "",
  linkedinUrl: p.social?.linkedin ?? "",
  websiteUrl: p.social?.website ?? "",
});

export default function MentorProfileEditor() {
  const [profile, setProfile] = useState<MentorProfileData | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    apiClient
      .request<{ profile: MentorProfileData }>("/mentors/mine/profile")
      .then((res) => {
        if (!active) return;
        setProfile(res.profile);
        setForm(toForm(res.profile));
      })
      .catch((err) => {
        if (!active) return;
        setStatus({
          type: "error",
          text: err instanceof ApiClientError ? err.message : "Could not load your mentor profile.",
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    if (form.name.trim().length < 2) {
      setStatus({ type: "error", text: "Enter your display name (at least 2 characters)." });
      return;
    }
    if (form.title.trim().length < 2) {
      setStatus({ type: "error", text: "Enter your engineering role / headline (at least 2 characters)." });
      return;
    }
    if (form.bio.trim().length < 10) {
      setStatus({ type: "error", text: "Write at least 10 characters for your public mentor bio." });
      return;
    }

    setSaving(true);
    setStatus(null);
    const topics = form.topicsText
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 12);

    try {
      const res = await apiClient.request<{ profile: MentorProfileData }>("/mentors/mine/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name: form.name.trim(),
          title: form.title.trim(),
          bio: form.bio.trim(),
          youtubeChannel: form.youtubeChannel.trim() || null,
          youtubeUrl: form.youtubeUrl.trim() || null,
          subscribers: form.subscribers.trim() || null,
          topics,
          githubUrl: form.githubUrl.trim() || null,
          twitterUrl: form.twitterUrl.trim() || null,
          linkedinUrl: form.linkedinUrl.trim() || null,
          websiteUrl: form.websiteUrl.trim() || null,
        }),
      });
      setProfile(res.profile);
      setForm(toForm(res.profile));
      setStatus({ type: "success", text: "Public mentor profile saved." });
    } catch (err) {
      setStatus({ type: "error", text: studioMessage(err) });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="admin-editor py-12 text-center text-muted">Loading mentor profile...</div>;
  }

  if (!form || !profile) {
    return (
      <div className="admin-editor py-12 text-center">
        <p className="text-sm text-danger">{status?.text ?? "Mentor profile not found for this account."}</p>
      </div>
    );
  }

  return (
    <section className="admin-editor space-y-6">
      <div className="admin-editor-head">
        <div>
          <span className="eyebrow">Public identity</span>
          <h2>Mentor Profile</h2>
        </div>
        <Link href={`/courses?mentor=${encodeURIComponent(profile.slug)}`} target="_blank" className="button button-ghost button-xs">
          View public courses <ExternalLink size={13} />
        </Link>
      </div>

      {status ? (
        <div
          className={`admin-toast admin-toast-${status.type}`}
          role={status.type === "error" ? "alert" : "status"}
        >
          <span>{status.text}</span>
        </div>
      ) : null}

      <form onSubmit={save} className="admin-form-grid">
        <label>
          Display Name
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={120} />
        </label>
        <label>
          Engineering Role / Title
          <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required maxLength={160} />
        </label>
        <label className="wide">
          Public Bio (shown on your mentor card &amp; course pages)
          <textarea rows={4} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} required maxLength={10000} />
        </label>
        <label className="wide">
          Topics Taught (comma-separated, up to 12)
          <input
            value={form.topicsText}
            onChange={(e) => setForm({ ...form, topicsText: e.target.value })}
            placeholder="Distributed Systems, Go, Docker, Kubernetes"
          />
        </label>
        <label>
          YouTube Channel Name
          <input value={form.youtubeChannel} onChange={(e) => setForm({ ...form, youtubeChannel: e.target.value })} maxLength={160} />
        </label>
        <label>
          YouTube Channel URL
          <input type="url" value={form.youtubeUrl} onChange={(e) => setForm({ ...form, youtubeUrl: e.target.value })} placeholder="https://youtube.com/@..." />
        </label>
        <label>
          Audience Reach / Subtitle
          <input value={form.subscribers} onChange={(e) => setForm({ ...form, subscribers: e.target.value })} maxLength={50} placeholder="e.g. 25K Learners" />
        </label>
        <label>
          Personal Website / Portfolio
          <input type="url" value={form.websiteUrl} onChange={(e) => setForm({ ...form, websiteUrl: e.target.value })} placeholder="https://..." />
        </label>
        <label>
          GitHub URL
          <input type="url" value={form.githubUrl} onChange={(e) => setForm({ ...form, githubUrl: e.target.value })} placeholder="https://github.com/..." />
        </label>
        <label>
          LinkedIn URL
          <input type="url" value={form.linkedinUrl} onChange={(e) => setForm({ ...form, linkedinUrl: e.target.value })} placeholder="https://linkedin.com/in/..." />
        </label>
        <label>
          Twitter / X URL
          <input type="url" value={form.twitterUrl} onChange={(e) => setForm({ ...form, twitterUrl: e.target.value })} placeholder="https://x.com/..." />
        </label>
        <div className="wide pt-2">
          <button type="submit" className="admin-primary" disabled={saving}>
            <Save size={15} /> {saving ? "Saving…" : "Save public profile"}
          </button>
        </div>
      </form>
    </section>
  );
}
