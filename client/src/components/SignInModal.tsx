"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { X } from "lucide-react";
import AuthPanel from "@/components/auth/AuthPanel";

type SignInModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The one sign-in dialog for the whole app. It is opened by signIn() from anywhere (navbar,
 * testimonials, reviews, community), so every entry point behaves the same.
 *
 * There is exactly one way in: email + password, or Google when it is set up. Your role (student,
 * mentor, admin) belongs to your account, so there is nothing to pick here. Applying to become a
 * mentor is a different job and lives on the Mentors page, not in this dialog.
 */
export default function SignInModal({ isOpen, onClose }: SignInModalProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  // The parent passes a new onClose on every render. Keeping it in a ref stops the focus logic
  // below from restarting (and pulling focus out of the box being typed in) each time it re-renders.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    if (!isOpen) return;
    triggerRef.current = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    const timer = setTimeout(() => {
      const first = dialogRef.current?.querySelector<HTMLElement>('input:not([disabled]):not([tabindex="-1"])') ?? dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE);
      first?.focus();
    }, 50);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
      } else if (event.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE);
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

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      clearTimeout(timer);
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
      triggerRef.current?.focus();
    };
  }, [isOpen]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[220] flex items-center justify-center overflow-y-auto p-4 sm:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 bg-black/45 backdrop-blur-xl"
            onClick={onClose}
          />

          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Sign in to Un BookStep"
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative my-auto w-full max-w-[420px] rounded-[28px] border border-[var(--nav-border)] bg-[var(--surface)] p-6 shadow-[0_30px_70px_-15px_rgba(0,0,0,0.3)] backdrop-blur-2xl sm:p-7"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="absolute right-4 top-4 flex size-7 cursor-pointer items-center justify-center rounded-full bg-black/5 text-muted transition-colors hover:bg-black/10 hover:text-ink dark:bg-white/10 dark:hover:bg-white/15"
            >
              <X size={14} />
            </button>

            <AuthPanel
              variant="modal"
              onNavigate={onClose}
              onAuthenticated={() => {
                onClose();
                // Re-run the page's server data now that the cookies changed, and stay where the person was.
                router.refresh();
              }}
            />
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
