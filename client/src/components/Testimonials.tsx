"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { TestimonialItem } from "@/lib/testimonialTypes";
import { useSession, signIn } from "@/features/auth/AuthProvider";
import apiClient, { ApiClientError } from "@/api/client";
import { avatarSvg } from "@/lib/avatar";
import { useAuthProviders } from "@/features/auth/useAuthProviders";
import Avatar from "@/components/Avatar";
import GoogleButton from "@/components/auth/GoogleButton";

/*
 * Hero testimonials: round avatars in an overlapping row under the buttons.
 * Tapping a learner face opens a clean Apple-style card.
 * The circular "+" button at the end allows learners to sign in and share their own testimonial.
 */

type Ctx = {
  items: TestimonialItem[];
  openAt: (index: number, trigger: HTMLElement | null) => void;
  openAdd: () => void;
  closeAdd: () => void;
  isAddOpen: boolean;
};

const TestimonialsContext = createContext<Ctx | null>(null);

function useTestimonials(): Ctx {
  const c = useContext(TestimonialsContext);
  if (!c) throw new Error("Testimonial components must be rendered inside <TestimonialsProvider>");
  return c;
}

export function TestimonialsProvider({
  items: initialItems,
  children,
}: {
  items: TestimonialItem[];
  children: ReactNode;
}) {
  const [items, setItems] = useState<TestimonialItem[]>(initialItems);
  const [index, setIndex] = useState<number | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const trigger = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Fetch the latest real reviews from the community database and merge them at the front
  useEffect(() => {
    let cancelled = false;
    async function loadLatestReviews() {
      try {
        const res = await apiClient.request<{
          items: Array<{
            id: string;
            body: string;
            role?: string | null;
            createdAt?: string;
            author?: { name: string | null; image: string | null };
          }>;
        }>("/reviews?limit=20");

        if (cancelled || !res?.items || res.items.length === 0) return;

        const dynamicReviews: TestimonialItem[] = res.items.map((r) => {
          const authorName = r.author?.name?.trim() || "Learner";
          const svg = avatarSvg(authorName, 80, authorName);
          const fallbackAvatar = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
          return {
            id: r.id,
            name: authorName,
            role: r.role?.trim() || "Learner",
            quote: r.body,
            avatar: r.author?.image || fallbackAvatar,
          };
        });

        setItems((prev) => {
          const existingIds = new Set(prev.map((it) => it.id));
          const fresh = dynamicReviews.filter((d) => !existingIds.has(d.id));
          return [...fresh, ...prev];
        });
      } catch {
        // Fallback silently to curated initialItems if offline or DB empty
      }
    }

    loadLatestReviews();
    return () => {
      cancelled = true;
    };
  }, []);

  const openAt = useCallback((i: number, el: HTMLElement | null) => {
    trigger.current = el;
    setIndex(i);
  }, []);

  const close = useCallback(() => setIndex(null), []);
  const openAdd = useCallback(() => setIsAddOpen(true), []);
  const closeAdd = useCallback(() => setIsAddOpen(false), []);

  const open = index !== null;

  // Lock page scroll while open; hand focus back to the avatar that opened it
  useEffect(() => {
    if (!open && !isAddOpen) return;
    const html = document.documentElement;
    html.classList.add("modal-open");
    const el = trigger.current;
    return () => {
      html.classList.remove("modal-open");
      el?.focus?.({ preventScroll: true });
    };
  }, [open, isAddOpen]);

  const value = useMemo(
    () => ({ items, openAt, openAdd, closeAdd, isAddOpen }),
    [items, openAt, openAdd, closeAdd, isAddOpen]
  );

  return (
    <TestimonialsContext.Provider value={value}>
      {children}
      {mounted
        ? createPortal(
            <>
              <AnimatePresence>
                {open && items[index] ? (
                  <TestimonialModal
                    key="tm"
                    items={items}
                    index={index}
                    onIndex={setIndex}
                    onClose={close}
                  />
                ) : null}
              </AnimatePresence>

              <AnimatePresence>
                {isAddOpen ? (
                  <AddTestimonialModal
                    key="add-tm"
                    onClose={closeAdd}
                  />
                ) : null}
              </AnimatePresence>
            </>,
            document.body
          )
        : null}
    </TestimonialsContext.Provider>
  );
}

function AvatarButton({ t, i }: { t: TestimonialItem; i: number }) {
  const { openAt } = useTestimonials();
  return (
    <button
      type="button"
      className="av-btn"
      data-name={t.name}
      aria-label={`Read ${t.name}'s testimonial`}
      aria-haspopup="dialog"
      onClick={(e) => openAt(i, e.currentTarget)}
    >
      <img src={t.avatar} alt={t.name} width={96} height={96} draggable={false} />
    </button>
  );
}

/** Big screens: avatars float around the headline. */
export function TestimonialFloaters() {
  const { items } = useTestimonials();
  return (
    <ul className="av-float" aria-label="Learner testimonials">
      {items.slice(0, 6).map((t, i) => (
        <li key={t.id} className={`av av${i + 1}`}>
          <AvatarButton t={t} i={i} />
        </li>
      ))}
    </ul>
  );
}

/** An overlapping row under the buttons with learner avatars + '+' Add Yours button. */
export function TestimonialStack() {
  const { items, openAdd } = useTestimonials();
  // Display a generous amount of latest testimonials (e.g. 8 to 9 avatars)
  const displayItems = items.slice(0, 8);

  return (
    <div className="av-stack-wrap">
      <ul className="av-stack" aria-label="Learner testimonials">
        {displayItems.map((t, i) => (
          <li key={t.id}>
            <AvatarButton t={t} i={i} />
          </li>
        ))}

        {/* Rounded circular button at the end indicating 'Add Your' */}
        <li key="add-yours" className="relative group/add">
          <button
            type="button"
            onClick={openAdd}
            className="av-btn av-btn-add"
            aria-label="Add your testimonial"
            title="Add Your Testimonial"
          >
            <Plus className="size-5 transition-transform duration-300 group-hover/add:rotate-90 group-hover/add:scale-110" />
            <span className="av-tooltip">Add Yours</span>
          </button>
        </li>
      </ul>
      <span className="av-caption">
        {items.length > 0 ? "Tap a face to hear from a learner · or add your own" : "Learned something here? Add your words."}
      </span>
    </div>
  );
}

function TestimonialModal({
  items,
  index,
  onIndex,
  onClose,
}: {
  items: TestimonialItem[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  const reduce = useReducedMotion();
  const cardRef = useRef<HTMLDivElement>(null);
  const t = items[index];
  const go = useCallback(
    (d: number) => onIndex((index + d + items.length) % items.length),
    [index, items.length, onIndex]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "Tab") {
        const f = cardRef.current?.querySelectorAll<HTMLElement>(
          "button:not([disabled])"
        );
        if (!f || f.length === 0) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, onClose]);

  useEffect(() => {
    cardRef.current?.querySelector<HTMLElement>(".tm-close")?.focus({ preventScroll: true });
  }, []);

  return (
    <motion.div
      className="tm-overlay"
      onMouseDown={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
    >
      <motion.div
        ref={cardRef}
        className="tm-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tm-name"
        onMouseDown={(e) => e.stopPropagation()}
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
        transition={
          reduce
            ? { duration: 0.15 }
            : { type: "spring", stiffness: 360, damping: 32, mass: 0.8 }
        }
      >
        <button
          type="button"
          className="tm-close"
          aria-label="Close testimonial"
          onClick={onClose}
        >
          <X size={18} strokeWidth={2.4} />
        </button>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={t.id}
            className="tm-body"
            initial={{ opacity: 0, y: reduce ? 0 : 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduce ? 0 : -8 }}
            transition={{ duration: 0.2 }}
          >
            <span className="tm-avatar">
              <img src={t.avatar} alt="" width={104} height={104} />
            </span>
            <svg className="tm-mark" viewBox="0 0 48 36" aria-hidden="true">
              <defs>
                <linearGradient id="tm-g" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="currentColor" />
                  <stop offset="1" stopColor="currentColor" />
                </linearGradient>
              </defs>
              <path
                fill="url(#tm-g)"
                d="M0 36V20.4C0 8.6 6.6 1.8 18.6 0l1.6 5.4C13.8 7 11.2 10.4 10.8 15.6H20V36H0Zm27.6 0V20.4C27.6 8.6 34.2 1.8 46.2 0l1.6 5.4C41.4 7 38.8 10.4 38.4 15.6h9.2V36H27.6Z"
              />
            </svg>
            <blockquote className="tm-quote">{t.quote}</blockquote>
            <p className="tm-name" id="tm-name">
              {t.name}
            </p>
            {t.role && (
              <p className="text-[12.5px] text-muted font-medium mt-1">
                {t.role}
              </p>
            )}
          </motion.div>
        </AnimatePresence>

        <div className="tm-nav">
          <button
            type="button"
            className="tm-arrow"
            aria-label="Previous testimonial"
            onClick={() => go(-1)}
          >
            <ChevronLeft size={20} strokeWidth={2.4} />
          </button>
          <div className="tm-dots">
            {items.map((it, i) => (
              <button
                key={it.id}
                type="button"
                aria-label={`Show ${it.name}'s testimonial`}
                aria-current={i === index}
                className={i === index ? "is-on" : undefined}
                onClick={() => onIndex(i)}
              />
            ))}
          </div>
          <button
            type="button"
            className="tm-arrow"
            aria-label="Next testimonial"
            onClick={() => go(1)}
          >
            <ChevronRight size={20} strokeWidth={2.4} />
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

/**
 * Add Testimonial Modal:
 * If signed in: allows writing and posting a testimonial directly to /api/v1/reviews.
 * If signed out: prompts the user to sign in to leave their testimonial.
 */
function AddTestimonialModal({
  onClose,
}: {
  onClose: () => void;
}) {
  const { data: session } = useSession();
  const providers = useAuthProviders();
  const reduce = useReducedMotion();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [quote, setQuote] = useState("");
  const [role, setRole] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const suggestedRoles = [
    "Student",
    "Self-taught developer",
    "Career switcher",
    "Community member",
  ];

  useEffect(() => {
    const first = dialogRef.current?.querySelector<HTMLElement>(
      'input:not([disabled]), textarea:not([disabled]), button:not([disabled])'
    );
    first?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const firstEl = focusables[0];
        const lastEl = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === firstEl) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!session?.user) {
      signIn();
      return;
    }
    const cleanQuote = quote.trim();
    if (cleanQuote.length < 5) {
      setError("Please write at least a few words about what you built or learned.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await apiClient.request("/reviews", {
        method: "POST",
        body: JSON.stringify({ body: cleanQuote, role: role.trim() || undefined }),
      });
      // New reviews are checked before they go public, so confirm instead of showing it live.
      setDone(true);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to publish your testimonial. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <motion.div
      className="fixed inset-0 z-[200] flex items-center justify-center p-4 sm:p-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      {/* Frosted Backdrop */}
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-md"
        onClick={onClose}
      />

      {/* Sheet Container */}
      <motion.div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-tm-title"
        className="relative w-full max-w-[480px] rounded-3xl border border-[var(--nav-border)] bg-[var(--surface)] p-6 sm:p-8 shadow-[0_32px_64px_rgba(0,0,0,0.25)] backdrop-blur-2xl z-10"
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 10 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      >
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close dialog"
          className="absolute right-5 top-5 flex size-8 items-center justify-center rounded-full border border-[var(--nav-border)] text-muted hover:text-ink hover:bg-[var(--nav-hover)] transition-colors cursor-pointer"
        >
          <X size={15} />
        </button>

        {!session?.user ? (
          /* Sign-in prompt state */
          <div className="flex flex-col items-center text-center pt-2">
            <h3 id="add-tm-title" className="text-[22px] font-bold tracking-tight text-ink">
              Add your testimonial
            </h3>
            <p className="mt-2 text-[14px] text-muted leading-relaxed max-w-[360px]">
              Sign in to share your experience and what you built with Un BookStep.
            </p>

            <div className="w-full mt-6 space-y-3">
              {providers?.google && (
                <GoogleButton
                  onClick={() => {
                    onClose();
                    signIn("google");
                  }}
                />
              )}

              {/* Opens the same sign-in popup as the navbar. This dialog stays underneath, so
                  after signing in the person lands straight on the testimonial form. */}
              <button
                type="button"
                onClick={() => signIn()}
                className={
                  providers?.google
                    ? "inline-block cursor-pointer text-[13px] text-muted hover:text-ink font-medium transition-colors pt-1"
                    : "button button-primary w-full"
                }
              >
                {providers?.google ? "Sign in with email instead" : "Sign in to continue"}
              </button>
            </div>
          </div>
        ) : done ? (
          <div className="flex flex-col items-center text-center pt-4 pb-2">
            <h3 id="add-tm-title" className="text-[20px] font-semibold text-ink tracking-tight">Thank you.</h3>
            <p className="mt-2 text-[14px] leading-relaxed text-muted max-w-[320px]">
              Your words are in. We read every review before it goes public, so it will appear here shortly.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="button button-primary button-sm mt-6"
            >
              Done
            </button>
          </div>
        ) : (
          /* Signed-in creation form */
          <form onSubmit={handleSubmit} className="pt-1">
            <h3 id="add-tm-title" className="sr-only">Write your testimonial</h3>
            {/* User Profile Header */}
            <div className="flex items-center gap-3 mb-5 pb-4 border-b border-[var(--line-soft)]">
              <Avatar
                name={session.user.name}
                email={session.user.email}
                size={40}
                className="rounded-full border border-[var(--line-soft)]"
              />
              <div className="min-w-0 text-left">
                <p className="text-[14px] font-semibold text-ink leading-snug">
                  {session.user.name || "Learner"}
                </p>
                <span className="text-[12px] font-medium text-[var(--blue)]">
                  Learner
                </span>
              </div>
            </div>

            <div className="space-y-4 text-left">
              <div>
                <label className="block text-[12px] font-semibold text-muted mb-1.5">
                  Your Role or Course
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {suggestedRoles.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRole(r)}
                      className={`text-[12px] px-2.5 py-1 rounded-full border transition-all cursor-pointer ${
                        role === r
                          ? "border-[var(--blue)] bg-[var(--blue)]/10 text-[var(--blue)] font-semibold"
                          : "border-[var(--line-soft)] bg-[var(--surface-2)] text-muted hover:text-ink"
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  placeholder="e.g. Student, Self-taught developer"
                  maxLength={50}
                  className="field field-sm"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[12px] font-semibold text-muted">
                    Your Experience
                  </label>
                  <span className="text-[12px] text-muted tabular-nums">
                    {quote.length}/400
                  </span>
                </div>
                <textarea
                  value={quote}
                  onChange={(e) => setQuote(e.target.value)}
                  placeholder="What did you build? What finally clicked for you? How has Un BookStep helped your engineering journey?"
                  maxLength={400}
                  rows={4}
                  required
                  className="field"
                />
              </div>

              {error && (
                <p className="text-[12.5px] text-danger font-medium">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="button button-quiet button-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || quote.trim().length < 5}
                  className="button button-primary button-sm"
                >
                  {submitting ? "Sending…" : "Submit review"}
                </button>
              </div>
            </div>
          </form>
        )}
      </motion.div>
    </motion.div>
  );
}
