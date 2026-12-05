"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, MailCheck } from "lucide-react";
import apiClient from "@/api/client";
import OtpField from "@/components/auth/OtpField";
import { useCountdown } from "@/features/auth/useCountdown";
import { useSession } from "@/features/auth/AuthProvider";
import { errorCode, errorMessage, retryAfter } from "@/lib/api-errors";
import { OTP_LENGTH, cleanOtp } from "@/lib/otp";

export default function MentorApplyPage() {
  const { data: session } = useSession();
  const uid = useId();
  const [form, setForm] = useState({
    name: "",
    email: "",
    roleTitle: "",
    topics: "",
    bio: "",
    githubUrl: "",
    linkedinUrl: "",
    portfolioUrl: "",
    youtubeChannel: "",
    channelUrl: "",
    subscribers: "",
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [alreadyApproved, setAlreadyApproved] = useState(false);
  const [codeResent, setCodeResent] = useState(false);
  const [step, setStep] = useState<"form" | "code" | "done">("form");
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const [codeLifetime, setCodeLifetime] = useState(10);
  const [trap, setTrap] = useState("");
  const [existingApp, setExistingApp] = useState<{
    status: "pending" | "approved" | "rejected";
    notes: string | null;
    revokedAt: string | null;
    suspensionReason: string | null;
    createdAt: string;
  } | null>(null);
  const countdown = useCountdown();
  const codeInput = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!session?.user) return;
    setForm((prev) => ({
      ...prev,
      name: prev.name || session.user.name || "",
      email: prev.email || session.user.email || "",
    }));
    let active = true;
    apiClient
      .request<{ application: typeof existingApp }>("/mentors/apply/my-status")
      .then((res) => {
        if (active) setExistingApp(res.application ?? null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session?.user]);

  useEffect(() => {
    if (step === "form") return;
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (step === "code") codeInput.current?.focus({ preventScroll: true });
  }, [step]);

  useEffect(() => {
    if (step === "code" && codeError) {
      codeInput.current?.focus({ preventScroll: true });
      codeInput.current?.select();
    }
  }, [step, codeError]);

  const buildPayload = () => ({
    name: form.name.trim(),
    email: form.email.trim(),
    roleTitle: form.roleTitle.trim() || undefined,
    topics: form.topics.trim(),
    bio: form.bio.trim() || undefined,
    githubUrl: form.githubUrl.trim() || undefined,
    linkedinUrl: form.linkedinUrl.trim() || undefined,
    portfolioUrl: form.portfolioUrl.trim() || undefined,
    youtubeChannel: form.youtubeChannel.trim() || undefined,
    channelUrl: form.channelUrl.trim() || undefined,
    subscribers: form.subscribers.trim() || undefined,
    website: trap.trim() || undefined,
  });

  async function requestCode(isResend = false) {
    if (!form.name.trim() || !form.email.trim() || !form.roleTitle.trim() || form.topics.trim().length < 2 || form.bio.trim().length < 10) {
      setError("Complete all required fields (Topics needs at least 2 characters and your Public Mentor Bio needs at least 10 characters).");
      return;
    }
    setError("");
    setAlreadyApproved(false);
    if (!isResend) setCodeResent(false);
    setLoading(true);

    try {
      const res = await apiClient.request<{ message?: string; expiresInMinutes?: number; resendAfterSeconds?: number }>("/mentors/apply/code", {
        method: "POST",
        body: JSON.stringify(buildPayload()),
      });
      setCodeLifetime(res.expiresInMinutes ?? 10);
      countdown.start(res.resendAfterSeconds ?? 60);
      setCodeResent(isResend);
      setStep("code");
    } catch (err) {
      const code = errorCode(err);
      if (code === "RATE_LIMITED" || code === "OTP_COOLDOWN" || code === "OTP_LIMIT") {
        const wait = retryAfter(err);
        if (wait) countdown.start(wait);
        setError(errorMessage(err, wait ? `Too many requests. Please wait ${wait} seconds.` : "Too many requests. Please wait a few moments and try again."));
      } else {
        setError(errorMessage(err, "Could not send verification code. Please check your email and try again."));
      }
    } finally {
      setLoading(false);
    }
  }

  async function submitApplication() {
    const raw = cleanOtp(code);
    if (raw.length !== OTP_LENGTH) {
      setCodeError(`Enter the full ${OTP_LENGTH}-digit code.`);
      return;
    }

    setCodeError("");
    setError("");
    setAlreadyApproved(false);
    setLoading(true);

    try {
      await apiClient.request("/mentors/apply", {
        method: "POST",
        body: JSON.stringify({ ...buildPayload(), code: raw }),
      });
      setStep("done");
    } catch (err) {
      const errCode = errorCode(err);
      if (errCode === "INVALID_OTP" || errCode === "OTP_INVALID" || errCode === "OTP_EXPIRED" || errCode === "OTP_MAX_ATTEMPTS") {
        setCodeError(errorMessage(err, "Incorrect or expired code. Please check your email or request a new one."));
      } else if (errCode === "RATE_LIMITED" || errCode === "OTP_COOLDOWN" || errCode === "OTP_LIMIT") {
        const wait = retryAfter(err);
        if (wait) countdown.start(wait);
        setError(errorMessage(err, "Too many attempts. Please wait a moment before trying again."));
      } else if (errCode === "APPLICATION_ALREADY_APPROVED") {
        setAlreadyApproved(true);
        setError(errorMessage(err, "This email is already approved as a mentor."));
      } else {
        setError(errorMessage(err, "Unable to submit your application. Please try again."));
      }
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!loading) void requestCode();
  }

  return (
    <div className="inner-page inner-page-narrow">
      {/* Header */}
      <div className="page-hero">
        <span className="eyebrow">Technical mentorship</span>
        <h1>
          Mentor on Un BookStep.
        </h1>
        <p>
          We welcome engineering mentors and technical educators across all disciplines. Share your practical craft, publish structured tracks, and mentor builders through real-world projects.
        </p>
      </div>

      <div ref={top} className="scroll-mt-24" />
      {session?.user?.role === "mentor" ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line-soft)] bg-[var(--surface)] px-5 py-4">
          <span className="text-sm text-ink">You are already signed in as an approved mentor.</span>
          <Link href="/mentor/studio" className="button button-primary button-sm">
            Open Mentor Studio
          </Link>
        </div>
      ) : existingApp ? (
        <div className="mb-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-5 py-4 text-sm">
          <strong className="text-ink block">
            {existingApp.revokedAt
              ? "Previous mentor access was suspended"
              : existingApp.status === "pending"
                ? "Your application is under review"
                : existingApp.status === "rejected"
                  ? "Previous application was not approved"
                  : "Application approved"}
          </strong>
          <p className="mt-1 text-muted">
            {existingApp.revokedAt
              ? existingApp.suspensionReason || "Reach out to an administrator before re-applying."
              : existingApp.status === "pending"
                ? `Submitted on ${new Date(existingApp.createdAt).toLocaleDateString()}. We email an update once reviewed.`
                : existingApp.status === "rejected"
                  ? existingApp.notes || "You can update your details below and submit a fresh application."
                  : "Sign in with your approved email to access Mentor Studio."}
          </p>
        </div>
      ) : null}
      {step === "done" ? (
        <div className="rounded-[24px] border border-[var(--line-soft)] bg-[var(--surface)] p-8 sm:p-12 text-center shadow-[var(--card-shadow)]">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-ink/5 text-ink">
            <CheckCircle2 size={28} />
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-ink">Application Submitted</h2>
          <p className="mt-3 text-muted text-[15px] leading-relaxed max-w-[480px] mx-auto">
            Thank you, <strong>{form.name}</strong>. The Un BookStep team will review your background and proposed curriculum. You will receive an update directly at <strong>{form.email}</strong> within 2 business days.
          </p>
          <div className="mt-8 flex items-center justify-center gap-3">
            <Link href="/" className="button button-primary">
              Return Home
            </Link>
            <Link href="/courses" className="button button-ghost">
              Explore Courses
            </Link>
          </div>
        </div>
      ) : step === "code" ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!loading) void submitApplication();
          }}
          noValidate
          className="rounded-[24px] border border-[var(--line-soft)] bg-[var(--surface)] p-6 sm:p-10 shadow-[var(--card-shadow)] space-y-6"
        >
          <div className="text-center">
            <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-[var(--accent)]/12 text-[var(--link)]">
              <MailCheck size={26} aria-hidden="true" />
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-ink">Confirm your email</h2>
            <p className="mx-auto mt-2 max-w-[460px] text-[15px] leading-relaxed text-muted" aria-live="polite">
              {codeResent ? (
                <>
                  A new 6-digit verification code has been sent to <strong className="font-semibold text-ink">{form.email.trim()}</strong>. Use the latest code — earlier codes are no longer valid.
                </>
              ) : (
                <>
                  We sent a 6-digit verification code to <strong className="font-semibold text-ink">{form.email.trim()}</strong> to submit your application. It expires in {codeLifetime} minutes.
                </>
              )}
            </p>
          </div>

          {error && (
            <div role="alert" className="p-4 rounded-xl bg-danger/10 border border-danger/25 text-danger text-sm flex flex-wrap items-center justify-between gap-2">
              <span>{error}</span>
              {alreadyApproved ? (
                <Link href="/auth/sign-in?returnTo=%2Fmentor%2Fstudio" className="font-semibold underline underline-offset-2 text-ink">
                  Sign in to Mentor Studio →
                </Link>
              ) : null}
            </div>
          )}

          <div className="mx-auto max-w-xs">
            <OtpField value={code} onChange={setCode} error={codeError} disabled={loading} inputRef={codeInput} />
          </div>

          <div className="flex flex-col-reverse items-center justify-between gap-4 border-t border-[var(--line)] pt-4 sm:flex-row">
            <button
              type="button"
              className="cursor-pointer text-sm text-link"
              onClick={() => {
                setStep("form");
                setCodeResent(false);
                setError("");
                setCodeError("");
              }}
            >
              &larr; Edit my details
            </button>
            <button type="submit" disabled={loading} className="button button-primary inline-flex cursor-pointer items-center gap-2">
              <span>{loading ? "Submitting..." : "Submit Application"}</span>
              <ArrowRight size={14} />
            </button>
          </div>

          <div className="space-y-2 text-center text-sm">
            <button
              type="button"
              className="cursor-pointer text-link disabled:cursor-not-allowed disabled:opacity-60"
              disabled={loading || countdown.seconds > 0}
              onClick={() => void requestCode(true)}
            >
              {countdown.seconds > 0 ? `Resend code in ${countdown.seconds}s` : "Resend code"}
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="rounded-[24px] border border-[var(--line-soft)] bg-[var(--surface)] p-6 sm:p-10 shadow-[var(--card-shadow)] space-y-6">
          {error && (
            <div role="alert" className="p-4 rounded-xl bg-danger/10 border border-danger/25 text-danger text-sm flex flex-wrap items-center justify-between gap-2">
              <span>{error}</span>
              {alreadyApproved ? (
                <Link href="/auth/sign-in?returnTo=%2Fmentor%2Fstudio" className="font-semibold underline underline-offset-2 text-ink">
                  Sign in to Mentor Studio →
                </Link>
              ) : null}
            </div>
          )}

          {/* Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label htmlFor={`${uid}-name`} className="block text-[13px] font-medium text-ink mb-1.5">
                Full Name <span aria-hidden="true" className="text-danger">*</span><span className="sr-only"> (required)</span>
              </label>
              <input
                id={`${uid}-name`}
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Alex Sharma"
                className="field"
              />
            </div>

            <div>
              <label htmlFor={`${uid}-email`} className="block text-[13px] font-medium text-ink mb-1.5">
                Email Address <span aria-hidden="true" className="text-danger">*</span><span className="sr-only"> (required)</span>
              </label>
              <input
                id={`${uid}-email`}
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="alex@example.com"
                className="field"
              />
            </div>
          </div>

          {/* Technical Specialty & Role */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div>
              <label htmlFor={`${uid}-role`} className="block text-[13px] font-medium text-ink mb-1.5">
                Primary Engineering Role / Title <span aria-hidden="true" className="text-danger">*</span><span className="sr-only"> (required)</span>
              </label>
              <input
                id={`${uid}-role`}
                type="text"
                required
                value={form.roleTitle}
                onChange={(e) => setForm({ ...form, roleTitle: e.target.value })}
                placeholder="e.g. Staff Backend Engineer / Cloud Architect"
                className="field"
              />
            </div>

            <div>
              <label htmlFor={`${uid}-topics`} className="block text-[13px] font-medium text-ink mb-1.5">
                Primary Technologies / Topics <span aria-hidden="true" className="text-danger">*</span><span className="sr-only"> (required)</span>
              </label>
              <input
                id={`${uid}-topics`}
                type="text"
                required
                value={form.topics}
                onChange={(e) => setForm({ ...form, topics: e.target.value })}
                placeholder="e.g. Distributed Systems, Kubernetes, Go, Kafka"
                className="field"
              />
            </div>
          </div>

          {/* Social & Technical Presence Links */}
          <div className="pt-2 border-t border-[var(--line-soft)] space-y-4">
            <span className="text-[12px] font-semibold text-muted block">
              Technical Presence &amp; Profiles (Optional)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor={`${uid}-github`} className="block text-[12px] font-medium text-muted mb-1">
                  GitHub Profile URL
                </label>
                <input
                  id={`${uid}-github`}
                  type="url"
                  value={form.githubUrl}
                  onChange={(e) => setForm({ ...form, githubUrl: e.target.value })}
                  placeholder="https://github.com/..."
                  className="field"
                />
              </div>

              <div>
                <label htmlFor={`${uid}-linkedin`} className="block text-[12px] font-medium text-muted mb-1">
                  LinkedIn Profile URL
                </label>
                <input
                  id={`${uid}-linkedin`}
                  type="url"
                  value={form.linkedinUrl}
                  onChange={(e) => setForm({ ...form, linkedinUrl: e.target.value })}
                  placeholder="https://linkedin.com/in/..."
                  className="field"
                />
              </div>

              <div>
                <label htmlFor={`${uid}-portfolio`} className="block text-[12px] font-medium text-muted mb-1">
                  Personal Site / Portfolio
                </label>
                <input
                  id={`${uid}-portfolio`}
                  type="url"
                  value={form.portfolioUrl}
                  onChange={(e) => setForm({ ...form, portfolioUrl: e.target.value })}
                  placeholder="https://yourblog.dev"
                  className="field"
                />
              </div>
            </div>

            {/* Optional YouTube & Audience Fields */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div>
                <label htmlFor={`${uid}-yt-name`} className="block text-[12px] font-medium text-muted mb-1">
                  YouTube Channel Name <span className="opacity-60">(Optional)</span>
                </label>
                <input
                  id={`${uid}-yt-name`}
                  type="text"
                  value={form.youtubeChannel}
                  onChange={(e) => setForm({ ...form, youtubeChannel: e.target.value })}
                  placeholder="Only if you teach on YouTube"
                  className="field"
                />
              </div>

              <div>
                <label htmlFor={`${uid}-yt-url`} className="block text-[12px] font-medium text-muted mb-1">
                  YouTube Channel URL <span className="opacity-60">(Optional)</span>
                </label>
                <input
                  id={`${uid}-yt-url`}
                  type="url"
                  value={form.channelUrl}
                  onChange={(e) => setForm({ ...form, channelUrl: e.target.value })}
                  placeholder="https://youtube.com/@..."
                  className="field"
                />
              </div>

              <div>
                <label htmlFor={`${uid}-subscribers`} className="block text-[12px] font-medium text-muted mb-1">
                  Audience Reach / Subscribers <span className="opacity-60">(Optional)</span>
                </label>
                <input
                  id={`${uid}-subscribers`}
                  type="text"
                  maxLength={50}
                  value={form.subscribers}
                  onChange={(e) => setForm({ ...form, subscribers: e.target.value })}
                  placeholder="e.g. 15K Subscribers / Blog readers"
                  className="field"
                />
              </div>
            </div>
          </div>

          {/* Public Bio & Mentorship Vision */}
          <div>
            <label htmlFor={`${uid}-bio`} className="block text-[13px] font-medium text-ink mb-1.5">
              Public Mentor Bio &amp; Course Vision <span aria-hidden="true" className="text-danger">*</span><span className="sr-only"> (required)</span>
            </label>
            <p className="text-xs text-muted mb-2">
              This intro becomes your public bio on Mentor &amp; Course pages once approved (you can edit it later in Mentor Studio).
            </p>
            <textarea
              id={`${uid}-bio`}
              required
              rows={4}
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
              placeholder="Share your background and the practical courses or tracks you plan to teach on Un BookStep..."
              className="field"
            />
          </div>

          {/* Honeypot field for bot prevention */}
          <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
            <label>
              Leave this empty
              <input tabIndex={-1} autoComplete="off" name="website" value={trap} onChange={(e) => setTrap(e.target.value)} />
            </label>
          </div>

          <div className="pt-3 flex flex-col gap-4 border-t border-[var(--line)] sm:flex-row sm:items-center sm:justify-between">
            <span className="max-w-[420px] text-xs leading-relaxed text-muted">
              Next, we email a 6-digit code to confirm your address. Nothing is submitted until you enter it. We review applications within 2 business days.
            </span>
            <button
              type="submit"
              disabled={loading}
              className="button button-primary inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{loading ? "Sending code..." : "Continue"}</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </form>
      )}

      {/* Benefits */}
      <div className="mt-16 grid grid-cols-1 sm:grid-cols-3 gap-6 pt-12 border-t border-[var(--line)]">
        <div>
          <h3 className="font-semibold text-ink text-[15px]">Curriculum Freedom</h3>
          <p className="mt-1.5 text-xs text-muted leading-relaxed">
            Design practical, project-first learning paths with interactive markdown notes, code sandboxes, and milestone checkpoints.
          </p>
        </div>
        <div>
          <h3 className="font-semibold text-ink text-[15px]">Motivated Builders</h3>
          <p className="mt-1.5 text-xs text-muted leading-relaxed">
            Mentor serious developers who build end-to-end applications rather than surface-level tutorial watchers.
          </p>
        </div>
        <div>
          <h3 className="font-semibold text-ink text-[15px]">Global Technical Impact</h3>
          <p className="mt-1.5 text-xs text-muted leading-relaxed">
            Elevate your voice in the engineering community and help close the gap between theory and production systems.
          </p>
        </div>
      </div>
    </div>
  );
}
