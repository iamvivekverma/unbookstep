"use client";

import { useEffect, useRef, useState } from "react";

type Props = {
  open: boolean;
  busy: boolean;
  error: string | null;
  isMentor?: boolean;
  onCancel: () => void;
  /** Called with what the person typed. The caller does the request and reports errors back. */
  onConfirm: (values: { confirmation: string; currentPassword?: string }) => void;
};

/**
 * Account deletion needs two things from the person: typing DELETE, and (for email accounts)
 * their password. The password field is a real masked input, unlike a browser prompt() box,
 * which would show the password in plain text on screen.
 */
export default function DeleteAccountDialog({ open, busy, error, isMentor = false, onCancel, onConfirm }: Props) {
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLFormElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) {
      setConfirmation("");
      setPassword("");
      if (triggerRef.current) {
        triggerRef.current.focus();
        triggerRef.current = null;
      }
      return;
    }
    triggerRef.current = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        event.preventDefault();
        onCancel();
      } else if (event.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const ready = confirmation === "DELETE" && !busy;

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-black/45 backdrop-blur-md" onClick={busy ? undefined : onCancel} />
      <form
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-account-title"
        aria-describedby="delete-account-desc"
        className="relative w-full max-w-[400px] rounded-[24px] border border-[var(--nav-border)] bg-[var(--surface)] p-6 shadow-2xl"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) onConfirm({ confirmation, currentPassword: password || undefined });
        }}
      >
        <h3 id="delete-account-title" className="text-[17px] font-semibold tracking-tight text-ink">
          Delete your account?
        </h3>
        <p id="delete-account-desc" className="mt-2 text-[13.5px] leading-relaxed text-muted">
          This permanently removes your account, learning progress, notes and the posts you wrote. It cannot be undone.
        </p>
        {isMentor ? (
          <p className="mt-2.5 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-[12.5px] leading-relaxed text-danger">
            Mentor account check: archive your active courses in Mentor Studio (or ask an admin to reassign them) before deleting your account. Archived courses remain preserved without your author link.
          </p>
        ) : null}

        <label className="mt-5 block text-[12.5px] font-medium text-ink">
          Type DELETE to confirm
          <input
            ref={inputRef}
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            autoComplete="off"
            className="mt-1.5 field"
          />
        </label>

        <label className="mt-4 block text-[12.5px] font-medium text-ink">
          Current password
          <span className="font-normal text-muted"> (only if you signed up with email and password)</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            className="mt-1.5 field"
          />
        </label>

        {error && (
          <p role="alert" className="mt-3 text-[13px] font-medium text-danger">
            {error}
          </p>
        )}

        <div className="mt-6 flex items-center gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="button button-ghost button-sm flex-1 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!ready}
            className="button button-danger button-sm flex-1 cursor-pointer"
          >
            {busy ? "Deleting…" : "Delete account"}
          </button>
        </div>
      </form>
    </div>
  );
}
