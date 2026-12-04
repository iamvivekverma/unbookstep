"use client";

import { motion, useReducedMotion, AnimatePresence } from "framer-motion";
import { ArrowUpRight, ChevronDown, ChevronRight, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSession, signIn, signOut } from "@/features/auth/AuthProvider";

import ThemeToggle from "./ThemeToggle";
import Avatar from "./Avatar";
import apiClient from "@/api/client";
import { cn } from "@/lib/utils";
import { YOUTUBE_URL } from "@/lib/site";

const EASE = [0.22, 1, 0.36, 1] as const;

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]";

const CARD_TOP = 14;
const NAVBAR_H = 54;

const COLLAPSE_AT = CARD_TOP + NAVBAR_H;
const TOP_EPS = 4;
const DELTA = 6;

const CONTENT_W = "min(76rem, calc(100% - 2 * var(--g)))";
const CARD_EDGE = "max(0.75rem, calc((100% - 78rem) / 2))";

// Links that sit next to the Courses dropdown.
const otherLinks: readonly [string, string][] = [
  ["Community", "/community"],
  ["Mentors", "/mentor"],
  ["Contribute", "/contribute"],
];

function isLinkActive(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  // /mentor/apply has its own "Teach" entry, so it should not also light up "Mentors".
  if (href === "/mentor") return pathname === "/mentor";
  return pathname === href || pathname.startsWith(`${href}/`);
}

type NavMode = "top" | "hidden" | "card";

function AppleTextLogo() {
  return (
    <Link
      href="/"
      aria-label="Home"
      className={cn(
        "group inline-flex h-9 items-center justify-center rounded-md no-underline",
        FOCUS
      )}
    >
      <span
        className={cn(
          "[font-family:var(--font-display)]",
          "text-[18px] font-semibold tracking-[-0.025em] text-[var(--ink)]",
          "transition-opacity duration-300 hover:opacity-70"
        )}
      >
        Un BookStep
      </span>
    </Link>
  );
}

function ActiveUnderline({ isActive }: { isActive: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute -bottom-1 left-2.5 right-2.5 h-[1.5px]",
        "origin-center rounded-full bg-[var(--ink)]",
        "transition-transform duration-400 ease-[cubic-bezier(0.22,1,0.36,1)]",
        isActive ? "scale-x-100" : "scale-x-0"
      )}
    />
  );
}

function UserMenu({
  variant,
  onOpenSignIn,
}: {
  variant: "pinned" | "mobile";
  onOpenSignIn: () => void;
}) {
  const { data: session, status } = useSession();

  if (status === "loading") {
    return (
      <div
        className={cn(
          "shrink-0 animate-pulse rounded-full bg-[var(--nav-hover)]",
          variant === "pinned" ? "size-8" : "h-11 w-full"
        )}
      />
    );
  }

  if (!session?.user) {
    if (variant === "mobile") {
      return (
        <button
          type="button"
          onClick={onOpenSignIn}
          className={cn("nav-mobile-signin", FOCUS)}
        >
          Sign in
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={onOpenSignIn}
        className={cn(
          "nav-glass-button flex h-8 shrink-0 items-center justify-center rounded-full px-3.5",
          "[font-family:var(--font-sans)]",
          "text-[12px] font-medium tracking-[-0.01em]",
          "text-[var(--ink)]",
          FOCUS
        )}
      >
        Sign in
      </button>
    );
  }

  const isAdmin = session.user.role === "admin";
  const isMentor = session.user.role === "mentor";

  if (variant === "mobile") {
    return (
      <div className="nav-mobile-account">
        <Link
          href="/community/profile"
          className={cn("nav-mobile-profile", FOCUS)}
        >
          <Avatar 
            name={session.user.name} 
            email={session.user.email} 
            size={36}
            className="nav-mobile-avatar"
          />
          <span className="min-w-0 text-left">
            <strong>{session.user.name ?? "Your profile"}</strong>
            <small>
              {session.user.email ?? "View your community activity"}
            </small>
          </span>
          <ChevronRight aria-hidden="true" className="ml-auto size-4 text-[var(--muted)]" />
        </Link>

        {(isAdmin || isMentor) && (
          <div className="flex flex-col gap-0.5 my-2 pt-2 border-t border-[var(--line-soft)]">
            {isAdmin && (
              <>
                <Link
                  href="/admin"
                  className={cn(
                    "flex items-center justify-between rounded-lg px-3 py-2 text-[14px] text-[var(--ink)] hover:bg-[var(--nav-hover)] transition-colors",
                    FOCUS
                  )}
                >
                  <span>Course Studio</span>
                </Link>
                <Link
                  href="/admin/ai"
                  className={cn(
                    "flex items-center justify-between rounded-lg px-3 py-2 text-[14px] text-[var(--ink)] hover:bg-[var(--nav-hover)] transition-colors",
                    FOCUS
                  )}
                >
                  <span>AI Assistant</span>
                </Link>
              </>
            )}
            {isMentor && (
              <Link
                href="/mentor/studio"
                className={cn(
                  "flex items-center justify-between rounded-lg px-3 py-2 text-[14px] text-[var(--ink)] hover:bg-[var(--nav-hover)] transition-colors",
                  FOCUS
                )}
              >
                <span>Mentor Studio</span>
              </Link>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => signOut({ callbackUrl: "/community" })}
          className={cn("nav-mobile-signout", FOCUS)}
        >
          Sign out
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      {isAdmin && (
        <Link
          href="/admin"
          title="Open Course Studio"
          className={cn(
            "nav-glass-button flex h-8 shrink-0 items-center justify-center rounded-full px-3",
            "[font-family:var(--font-sans)]",
            "text-[12px] font-medium tracking-[-0.01em]",
            "text-[var(--ink)]",
            FOCUS
          )}
        >
          Studio
        </Link>
      )}
      {isMentor && (
        <Link
          href="/mentor/studio"
          title="Open Mentor Studio"
          className={cn(
            "nav-glass-button flex h-8 shrink-0 items-center justify-center rounded-full px-3",
            "[font-family:var(--font-sans)]",
            "text-[12px] font-medium tracking-[-0.01em]",
            "text-[var(--ink)]",
            FOCUS
          )}
        >
          Mentor Studio
        </Link>
      )}

      <Link
        href="/community/profile"
        title={`Open ${session.user.name ?? "your"} profile`}
        aria-label="Open your community profile"
        className={cn(
          "nav-glass-button flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full",
          "transition-transform duration-200 hover:scale-105",
          FOCUS
        )}
      >
        <Avatar
          name={session.user.name}
          email={session.user.email}
          size={32}
          className="nav-pinned-avatar"
        />
      </Link>
    </div>
  );
}

type FeaturedCourse = { slug: string; title: string; tagline: string | null };

function CoursesNavDropdown({ pathname }: { pathname: string | null }) {
  const [isOpen, setIsOpen] = useState(false);
  // Featured courses come from the API so the menu can never point at a course that was
  // renamed or archived. null = not loaded yet, [] = none (or the API is unreachable).
  const [featured, setFeatured] = useState<FeaturedCourse[] | null>(null);
  useEffect(() => {
    if (!isOpen || featured !== null) return;
    let live = true;
    apiClient
      .request<{ items: FeaturedCourse[] }>("/courses?limit=2")
      .then((data) => {
        if (live) setFeatured(data.items ?? []);
      })
      .catch(() => {
        if (live) setFeatured([]);
      });
    return () => {
      live = false;
    };
  }, [isOpen, featured]);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const isActive = Boolean(pathname?.startsWith("/courses"));

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <div ref={dropdownRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className={cn(
          "relative flex h-8 items-center gap-1 rounded-md px-3 cursor-pointer",
          "[font-family:var(--font-sans)]",
          "text-[12px] font-normal leading-none tracking-[-0.01em]",
          "text-[color-mix(in_srgb,var(--ink)_78%,transparent)] transition-all duration-300 ease-out",
          "hover:text-[var(--ink)] hover:bg-[var(--nav-hover)]",
          FOCUS,
          isActive && "text-[var(--ink)] font-medium"
        )}
      >
        <span>Courses</span>
        <ChevronDown
          size={12}
          className={cn(
            "transition-transform duration-200 opacity-60",
            isOpen && "rotate-180"
          )}
        />
        <ActiveUnderline isActive={isActive} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.18, ease: EASE }}
            className="absolute left-1/2 top-full -translate-x-1/2 pt-2.5 z-[105]"
          >
            <div className="w-[520px] overflow-hidden rounded-2xl border border-[var(--nav-border)] bg-[var(--nav-bg-card)] p-6 shadow-[0_24px_48px_rgba(0,0,0,0.12)] backdrop-blur-2xl">
              <div className="grid grid-cols-2 gap-8 text-left">
                {/* Column 1: Browse */}
                <div className="space-y-3">
                  <div className="text-[12px] font-medium tracking-normal text-[var(--muted)]">
                    Browse
                  </div>
                  <ul className="space-y-3 [font-family:var(--font-sans)]">
                    <li>
                      <Link
                        href="/courses"
                        onClick={() => setIsOpen(false)}
                        className="group block rounded-lg transition-opacity hover:opacity-70"
                      >
                        <div className="text-[14.5px] font-semibold text-[var(--ink)]">
                          All courses
                        </div>
                        <p className="text-[12px] text-[var(--muted)] mt-0.5 leading-snug">
                          Every hands-on track and tutorial
                        </p>
                      </Link>
                    </li>
                    <li>
                      <Link
                        href="/courses?format=video"
                        onClick={() => setIsOpen(false)}
                        className="group block rounded-lg transition-opacity hover:opacity-70"
                      >
                        <div className="text-[14.5px] font-semibold text-[var(--ink)]">
                          Video courses
                        </div>
                        <p className="text-[12px] text-[var(--muted)] mt-0.5 leading-snug">
                          Structured video series from engineering mentors
                        </p>
                      </Link>
                    </li>
                    <li>
                      <Link
                        href="/courses?format=written"
                        onClick={() => setIsOpen(false)}
                        className="group block rounded-lg transition-opacity hover:opacity-70"
                      >
                        <div className="text-[14.5px] font-semibold text-[var(--ink)]">
                          Written tutorials
                        </div>
                        <p className="text-[12px] text-[var(--muted)] mt-0.5 leading-snug">
                          Step-by-step guides and reference notes
                        </p>
                      </Link>
                    </li>
                  </ul>
                </div>

                {/* Column 2: Featured */}
                <div className="space-y-3">
                  <div className="text-[12px] font-medium tracking-normal text-[var(--muted)]">
                    Explore
                  </div>
                  <ul className="space-y-3 [font-family:var(--font-sans)]">
                    {featured === null && (
                      <li aria-hidden="true" className="space-y-2">
                        <div className="h-3.5 w-32 rounded bg-[var(--nav-hover)]" />
                        <div className="h-3 w-40 rounded bg-[var(--nav-hover)]" />
                      </li>
                    )}
                    {featured?.length === 0 && (
                      <li className="text-[12px] text-[var(--muted)] leading-snug">New courses are on the way.</li>
                    )}
                    {featured?.map((course) => (
                      <li key={course.slug}>
                        <Link
                          href={`/courses/${course.slug}`}
                          onClick={() => setIsOpen(false)}
                          className="group block rounded-lg transition-opacity hover:opacity-70"
                        >
                          <div className="text-[14.5px] font-semibold text-[var(--ink)]">{course.title}</div>
                          {course.tagline && (
                            <p className="text-[12px] text-[var(--muted)] mt-0.5 leading-snug">{course.tagline}</p>
                          )}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function NavRow({ pathname }: { pathname: string | null }) {
  return (
    <div
      className="pointer-events-none relative mx-auto grid h-full items-center px-4 sm:px-6 lg:px-10"
      style={{ width: CONTENT_W, gridTemplateColumns: "1fr auto 1fr" }}
    >
      <div className="pointer-events-auto flex h-9 items-center justify-self-start">
        <AppleTextLogo />
      </div>

      <nav
        aria-label="Primary navigation"
        className="pointer-events-auto hidden items-center justify-center gap-1 lg:flex"
      >
        <CoursesNavDropdown pathname={pathname} />

        {otherLinks.map(([label, href]) => {
          const isActive = isLinkActive(pathname, href);

          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "relative flex h-8 items-center rounded-md px-3",
                "[font-family:var(--font-sans)]",
                "text-[12px] font-normal leading-none tracking-[-0.01em]",
                "text-[color-mix(in_srgb,var(--ink)_78%,transparent)] transition-all duration-300 ease-out",
                "hover:text-[var(--ink)] hover:bg-[var(--nav-hover)]",
                FOCUS,
                isActive && "text-[var(--ink)] font-medium"
              )}
            >
              <span>{label}</span>
              <ActiveUnderline isActive={isActive} />
            </Link>
          );
        })}
      </nav>

      <div className="justify-self-end" />
    </div>
  );
}

export default function Navbar() {
  const pathname = usePathname();

  const [mode, setMode] = useState<NavMode>("top");
  const modeRef = useRef<NavMode>("top");

  const [open, setOpen] = useState(false);
  const reduceMotion = useReducedMotion();

  const applyMode = (next: NavMode) => {
    if (modeRef.current === next) return;
    modeRef.current = next;
    setMode(next);
  };

  useEffect(() => {
    let lastY = window.scrollY;
    let ticking = false;

    const update = () => {
      ticking = false;
      const y = window.scrollY;

      if (y <= TOP_EPS) {
        lastY = y;
        applyMode("top");
        return;
      }

      const dy = y - lastY;
      if (Math.abs(dy) < DELTA) return;
      lastY = y;

      const rowStillVisible = modeRef.current === "top" && y <= COLLAPSE_AT;
      if (rowStillVisible) {
        applyMode("top");
        return;
      }

      applyMode(dy > 0 ? "hidden" : "card");
    };

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(update);
    };

    applyMode(lastY > COLLAPSE_AT ? "hidden" : "top");
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const drawerRef = useRef<HTMLElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) {
      document.body.style.overflow = "";
      return;
    }

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const timer = setTimeout(() => {
      const first = drawerRef.current?.querySelector<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      first?.focus();
    }, 50);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
      } else if (e.key === "Tab" && drawerRef.current) {
        const focusables = drawerRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      clearTimeout(timer);
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      menuButtonRef.current?.focus();
    };
  }, [open]);

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");
    const handleResize = (e: MediaQueryListEvent) => {
      if (e.matches) setOpen(false);
    };
    media.addEventListener("change", handleResize);
    return () => media.removeEventListener("change", handleResize);
  }, []);

  const handleMenuClick = () => {
    const isDesktop = window.matchMedia("(min-width: 1024px)").matches;
    if (isDesktop) {
      modeRef.current = "card";
      setMode("card");
      return;
    }
    setOpen((v) => !v);
  };

  const isCardShowingOnDesktop = mode === "card";
  const menuVisibleOnDesktop = mode === "hidden";

  const pinnedButtonClass = cn(
    "flex shrink-0 items-center justify-center rounded-full font-medium leading-none",
    "transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
    "hover:scale-[1.02] active:scale-[0.98]",
    "motion-reduce:transition-none",
    FOCUS
  );

  return (
    <>
      <header className="[--g:1rem] sm:[--g:1.5rem] lg:[--g:2.5rem]">
        {/* Full-width bar at top of page */}
        <motion.div
          aria-hidden={mode !== "top"}
          inert={mode !== "top" ? true : undefined}
          initial={false}
          animate={{ opacity: mode === "top" ? 1 : 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.25, ease: EASE }}
          className={cn(
            "pointer-events-none absolute inset-x-0 top-0 z-[95] h-[54px]",
            "border-b border-[var(--nav-border)] bg-[var(--nav-bg)] backdrop-blur-xl backdrop-saturate-150",
            mode === "top" ? "visible" : "invisible"
          )}
        >
          <NavRow pathname={pathname} />
        </motion.div>

        {/* Floating pill card on scroll up / card mode */}
        <motion.div
          aria-hidden={mode !== "card"}
          inert={mode !== "card" ? true : undefined}
          initial={false}
          animate={{
            opacity: mode === "card" ? 1 : 0,
            y: mode === "card" ? 0 : -70,
          }}
          transition={{ duration: reduceMotion ? 0 : 0.45, ease: EASE }}
          className={cn(
            "pointer-events-none fixed inset-x-0 z-[96] h-[54px]",
            mode === "card" ? "visible" : "invisible"
          )}
          style={{ top: CARD_TOP }}
        >
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-auto absolute inset-y-0 rounded-full",
              "border border-[var(--nav-border)] bg-[var(--nav-bg-card)] shadow-[var(--nav-shadow)]",
              "backdrop-blur-2xl backdrop-saturate-150"
            )}
            style={{ left: CARD_EDGE, right: CARD_EDGE }}
          />
          <NavRow pathname={pathname} />
        </motion.div>

        {/* Fixed actions row: ThemeToggle, UserMenu and the Hamburger that stays visible when scrolled */}
        <div
          className="pointer-events-none fixed inset-x-0 z-[97] transition-[top] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ top: mode === "top" ? 0 : CARD_TOP, height: NAVBAR_H }}
          data-nav-mode={mode}
        >
          <div
            className="mx-auto flex h-full items-center justify-end gap-2 px-4 sm:px-6 lg:px-10"
            style={{ width: CONTENT_W }}
          >
            <div className="pointer-events-auto flex items-center">
              <ThemeToggle />
            </div>

            <div className="pointer-events-auto hidden md:block">
              <UserMenu variant="pinned" onOpenSignIn={() => signIn()} />
            </div>

            {/* Hamburger button: stays visible on scroll down along with toggler and account option */}
            <button
              ref={menuButtonRef}
              type="button"
              onClick={handleMenuClick}
              aria-label={
                menuVisibleOnDesktop ? "Show navigation" : "Open navigation menu"
              }
              aria-expanded={
                menuVisibleOnDesktop ? isCardShowingOnDesktop : open
              }
              aria-controls="mobile-navigation"
              className={cn(
                "pointer-events-auto",
                pinnedButtonClass,
                "nav-glass-button size-8 rounded-full text-[var(--ink)]",
                menuVisibleOnDesktop
                  ? "lg:visible lg:scale-100 lg:opacity-100"
                  : "lg:invisible lg:ml-0 lg:w-0 lg:scale-0 lg:opacity-0"
              )}
            >
              <Menu className="size-4 text-[var(--ink)] stroke-current" strokeWidth={2} />
            </button>
          </div>
        </div>
      </header>

      {open ? (
        <>
          <motion.div
            aria-label="Close navigation"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reduceMotion ? 0 : 0.25, ease: EASE }}
            className="fixed inset-0 z-[110] bg-[var(--overlay)] backdrop-blur-md lg:hidden"
            onClick={() => setOpen(false)}
          />

          <motion.aside
            ref={drawerRef}
            id="mobile-navigation"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            initial={reduceMotion ? false : { x: "-100%", opacity: 0.98 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: "-100%" }}
            transition={{ duration: reduceMotion ? 0 : 0.4, ease: EASE }}
            className={cn(
              "fixed inset-y-0 left-0 z-[120] flex h-[100svh] w-[85vw] max-w-[24rem] flex-col",
              "border-r border-[var(--nav-border)] bg-[var(--nav-bg)]",
              "shadow-[var(--drawer-shadow)] lg:hidden backdrop-blur-2xl"
            )}
          >
            {/* Pinned top navbar of the side nav matching the 54px navbar height */}
            <div className="flex h-[54px] shrink-0 items-center justify-between border-b border-[var(--line-soft)] px-6">
              <AppleTextLogo />
              <div className="flex items-center gap-2">
                <ThemeToggle />
                <button
                  type="button"
                  aria-label="Close menu"
                  onClick={() => setOpen(false)}
                  className={cn(
                    "nav-glass-button flex size-8 items-center justify-center rounded-full text-[var(--ink)]",
                    FOCUS
                  )}
                >
                  <X className="size-4 text-[var(--ink)] stroke-current" />
                </button>
              </div>
            </div>

            {/* Scrollable drawer body */}
            <div className="flex flex-1 flex-col overflow-y-auto px-6 py-5">
              <nav aria-label="Mobile navigation" className="flex flex-col space-y-1">
                {/* Courses section with structured sub-links */}
                <div className="flex flex-col">
                  <Link
                    href="/courses"
                    onClick={() => setOpen(false)}
                    className={cn(
                      "group flex items-center justify-between rounded-xl px-3 py-3",
                      "[font-family:var(--font-display)]",
                      "text-[22px] font-semibold tracking-[-0.015em]",
                      "transition-all duration-200 hover:bg-[var(--nav-hover)]",
                      pathname === "/courses"
                        ? "text-[var(--ink)] bg-[var(--nav-active)]"
                        : "text-[color-mix(in_srgb,var(--ink)_82%,transparent)] hover:text-[var(--ink)]"
                    )}
                  >
                    <span>Courses</span>
                    <ArrowUpRight className="size-4 opacity-30 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:opacity-80" />
                  </Link>
                  <div className="ml-3 my-1 flex flex-col space-y-0.5 border-l-2 border-[var(--line-soft)] pl-3">
                    <Link
                      href="/courses?format=video"
                      onClick={() => setOpen(false)}
                      className="rounded-lg px-2.5 py-1.5 text-[14px] text-muted hover:text-[var(--ink)] hover:bg-[var(--nav-hover)] transition-colors"
                    >
                      Video courses
                    </Link>
                    <Link
                      href="/courses?format=written"
                      onClick={() => setOpen(false)}
                      className="rounded-lg px-2.5 py-1.5 text-[14px] text-muted hover:text-[var(--ink)] hover:bg-[var(--nav-hover)] transition-colors"
                    >
                      Written tutorials
                    </Link>
                  </div>
                </div>

                {otherLinks.map(([label, href], index) => {
                  const isActive = isLinkActive(pathname, href);

                  return (
                    <motion.div
                      key={href}
                      initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        delay: reduceMotion ? 0 : 0.04 * (index + 1),
                        duration: reduceMotion ? 0 : 0.3,
                        ease: EASE,
                      }}
                    >
                      <Link
                        href={href}
                        onClick={() => setOpen(false)}
                        className={cn(
                          "group flex items-center justify-between rounded-xl px-3 py-3.5",
                          "[font-family:var(--font-display)]",
                          "text-[22px] font-semibold tracking-[-0.015em]",
                          "transition-all duration-200 hover:bg-[var(--nav-hover)]",
                          isActive
                            ? "text-[var(--ink)] bg-[var(--nav-active)]"
                            : "text-[color-mix(in_srgb,var(--ink)_82%,transparent)] hover:text-[var(--ink)]"
                        )}
                      >
                        <span>{label}</span>
                        <ArrowUpRight
                          className={cn(
                            "size-4 opacity-30 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:opacity-80",
                            isActive && "opacity-80"
                          )}
                        />
                      </Link>
                    </motion.div>
                  );
                })}
              </nav>

              <div className="mt-auto space-y-3 border-t border-[var(--line-soft)] pt-5 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
                <UserMenu variant="mobile" onOpenSignIn={() => { setOpen(false); signIn(); }} />

                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    window.open(YOUTUBE_URL, "_blank", "noreferrer");
                  }}
                  className={cn("nav-mobile-youtube", FOCUS)}
                >
                  <span>YouTube channel</span>
                  <ArrowUpRight className="size-4 opacity-75" />
                </button>
              </div>
            </div>
          </motion.aside>
        </>
      ) : null}

    </>
  );
}
