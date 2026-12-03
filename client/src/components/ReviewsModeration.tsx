"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, EyeOff, Trash2 } from "lucide-react";
import apiClient, { ApiClientError } from "@/api/client";
import { useConfirm } from "./ConfirmDialog";
import { parseApiDate } from "@/lib/date";

type Review = {
  id: string;
  body: string;
  role: string | null;
  isPublished: boolean;
  createdAt: string;
  author: { name: string | null; image: string | null };
};

type Filter = "pending" | "published" | "all";

/**
 * Learner reviews are held back until an admin approves them. This is that queue:
 * approve to show a review on the home page, hide it again, or delete it for good.
 */
export default function ReviewsModeration() {
  const confirmDialog = useConfirm();
  const [filter, setFilter] = useState<Filter>("pending");
  const [items, setItems] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiClient.request<{ items: Review[] }>(`/admin/reviews?status=${filter}&limit=50`);
      setItems(data.items);
    } catch (error) {
      setNotice({ text: error instanceof ApiClientError ? error.message : "Could not load reviews.", type: "error" });
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function setPublished(review: Review, isPublished: boolean) {
    setBusyId(review.id);
    try {
      await apiClient.request(`/admin/reviews/${review.id}`, { method: "PATCH", body: JSON.stringify({ isPublished }) });
      setNotice({ text: isPublished ? "Review approved and now public." : "Review hidden from the site.", type: "success" });
      await load();
    } catch (error) {
      setNotice({ text: error instanceof ApiClientError ? error.message : "Could not update the review.", type: "error" });
    } finally {
      setBusyId(null);
    }
  }

  async function remove(review: Review) {
    const ok = await confirmDialog({
      title: "Delete this review?",
      message: "It will be removed permanently. The learner can write a new one.",
      confirmText: "Delete",
      danger: true,
    });
    if (!ok) return;
    setBusyId(review.id);
    try {
      await apiClient.request(`/admin/reviews/${review.id}`, { method: "DELETE" });
      setNotice({ text: "Review deleted.", type: "success" });
      await load();
    } catch (error) {
      setNotice({ text: error instanceof ApiClientError ? error.message : "Could not delete the review.", type: "error" });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line-soft)] pb-3">
        {(["pending", "published", "all"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-all ${
              filter === tab ? "bg-[var(--ink)] text-[var(--bg)]" : "text-muted hover:text-ink hover:bg-[var(--nav-hover)]"
            }`}
          >
            {tab === "pending" ? "Waiting for approval" : tab === "published" ? "Public" : "All"}
          </button>
        ))}
      </div>

      {notice && (
        <p role="status" className={`text-[13px] font-medium ${notice.type === "error" ? "text-danger" : "text-success"}`}>
          {notice.text}
        </p>
      )}

      {loading ? (
        <div className="py-12 text-center text-sm text-muted">Loading reviews…</div>
      ) : items.length === 0 ? (
        <div className="py-16 text-center rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          <p className="text-muted text-sm">
            {filter === "pending" ? "Nothing is waiting for approval." : "No reviews here yet."}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((review) => (
            <li key={review.id} className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
              <p className="text-[14.5px] leading-relaxed text-ink whitespace-pre-wrap">{review.body}</p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-muted">
                  <span className="font-medium text-ink">{review.author.name ?? "A student"}</span>
                  {review.role ? ` · ${review.role}` : ""} · {parseApiDate(review.createdAt).toLocaleDateString()}
                  <span className={`ml-2 rounded-full px-2 py-0.5 text-[12px] font-semibold ${review.isPublished ? "bg-ink/5 text-ink" : "bg-ink/5 text-muted"}`}>
                    {review.isPublished ? "Public" : "Waiting"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {review.isPublished ? (
                    <button type="button" disabled={busyId === review.id} onClick={() => setPublished(review, false)} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] px-3 py-1.5 text-xs font-semibold text-ink hover:bg-[var(--nav-hover)] disabled:opacity-50 cursor-pointer">
                      <EyeOff className="size-3.5" /> Hide
                    </button>
                  ) : (
                    <button type="button" disabled={busyId === review.id} onClick={() => setPublished(review, true)} className="button button-primary button-xs">
                      <Check className="size-3.5" /> Approve
                    </button>
                  )}
                  <button type="button" disabled={busyId === review.id} onClick={() => remove(review)} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] px-3 py-1.5 text-xs font-semibold text-muted hover:text-danger hover:border-danger/40 disabled:opacity-50 cursor-pointer">
                    <Trash2 className="size-3.5" /> Delete
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
