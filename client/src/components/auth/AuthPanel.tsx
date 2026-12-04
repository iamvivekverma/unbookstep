"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import apiClient from "@/api/client";
import { useRefreshSession } from "@/features/auth/AuthProvider";
import { useAuthProviders } from "@/features/auth/useAuthProviders";
import { useCountdown } from "@/features/auth/useCountdown";
import { errorCode, errorMessage, retryAfter, serverFieldErrors } from "@/lib/api-errors";
import { OTP_LENGTH, cleanOtp } from "@/lib/otp";
import { safeReturnTo } from "@/lib/safe-redirect";
import GoogleButton from "./GoogleButton";
import OtpField from "./OtpField";
import PasswordField from "./PasswordField";
import { inputClass } from "./styles";

type Mode = "sign-in" | "register";
type Step = "details" | "code";
type FieldKey = "name" | "email" | "password" | "code";
type FieldErrors = Partial<Record<FieldKey, string>>;
export type AuthNotice = { tone: "info" | "success" | "error"; text: string; action?: { label: string; run: () => void } };

const emailRule = z.string().trim().email("Enter a valid email address.");
const signInSchema = z.object({ email: emailRule, password: z.string().min(1, "Enter your password.") });
const registerSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(120, "That name is too long."),
  email: emailRule,
  password: z.string().min(12, "Use at least 12 characters.").max(128, "That password is too long."),
});

const FIELD_KEYS: FieldKey[] = ["name", "email", "password", "code"];
const fieldErrorsFrom = (issues: Array<{ path: PropertyKey[]; message: string }>): FieldErrors => {
  const out: FieldErrors = {};
  for (const issue of issues) {
    const key = String(issue.path[0]) as FieldKey;
    if (FIELD_KEYS.includes(key) && !out[key]) out[key] = issue.message;
  }
  return out;
};

type Props = {
  /** "page" is the full /auth/sign-in screen; "modal" lives inside the dialog opened from the navbar. */
  variant: "page" | "modal";
  /** Runs after the person is signed in (close the dialog, or go to the page they wanted). */
  onAuthenticated: () => void | Promise<void>;
  /** Runs when a link inside the panel leaves the screen, so a dialog can close itself. */
  onNavigate?: () => void;
  /** Where Google should send the person afterwards. Defaults to the page they are on. */
  returnTo?: string;
  initialMode?: Mode;
  initialNotice?: AuthNotice | null;
};

export default function AuthPanel({ variant, onAuthenticated, onNavigate, returnTo, initialMode = "sign-in", initialNotice = null }: Props) {
  const refreshSession = useRefreshSession();
  const providers = useAuthProviders();
  const countdown = useCountdown();

  const [mode, setMode] = useState<Mode>(initialMode);
  const [step, setStep] = useState<Step>("details");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [trap, setTrap] = useState(""); // hidden field: only a bot fills it in
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<AuthNotice | null>(initialNotice);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [codeLifetime, setCodeLifetime] = useState(10);
  const [codeResent, setCodeResent] = useState(false);
  const codeInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (step === "code") codeInput.current?.focus();
  }, [step]);

  // After a wrong code, select what was typed so the next try simply replaces it.
  useEffect(() => {
    if (step === "code" && errors.code) {
      codeInput.current?.focus();
      codeInput.current?.select();
    }
  }, [step, errors.code]);

  const Heading = variant === "page" ? "h1" : "h2";
  const googleAvailable = providers?.google === true;

  /* ------------------------------ helpers ------------------------------ */

  const switchMode = (next: Mode) => {
    setMode(next);
    setStep("details");
    setCode("");
    setCodeResent(false);
    setErrors({});
    setNotice(null);
  };

  const finish = async () => {
    await refreshSession();
    await onAuthenticated();
  };

  const handleError = (error: unknown) => {
    const kind = errorCode(error);

    if (kind === "EMAIL_NOT_VERIFIED") {
      // An older account that never finished verifying: the sign-up flow below completes it.
      setNotice({
        tone: "error",
        text: "This email hasn't been verified yet. We can email you a code to finish setting up your account.",
        action: {
          label: "Verify with a code",
          run: () => {
            setMode("register");
            setStep("details");
            setErrors({});
            setNotice({ tone: "info", text: "Add your name, then we'll email you a code to verify this address." });
          },
        },
      });
      return;
    }
    if (kind === "ACCOUNT_EXISTS") {
      setMode("sign-in");
      setStep("details");
      setCode("");
      setErrors({});
      setNotice({ tone: "info", text: "You already have an account with this email. Sign in below, or reset your password if you've forgotten it." });
      return;
    }
    if (kind === "INVALID_OTP") {
      setErrors({ code: errorMessage(error) });
      return;
    }

    const fromServer = serverFieldErrors(error);
    const inline = Object.fromEntries(Object.entries(fromServer).filter(([key]) => FIELD_KEYS.includes(key as FieldKey))) as FieldErrors;
    if (Object.keys(inline).length > 0) {
      setErrors(inline);
      return;
    }
    setNotice({ tone: "error", text: errorMessage(error) });
  };

  /* ------------------------------ actions ------------------------------ */

  const signInWithPassword = async () => {
    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) return setErrors(fieldErrorsFrom(parsed.error.issues));
    setBusy(true);
    setErrors({});
    setNotice(null);
    try {
      await apiClient.request("/auth/login", { method: "POST", body: JSON.stringify(parsed.data) });
      await finish();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  /** Sign-up step 1 (also used for "resend"): checks the details and emails a code. Nothing is saved yet. */
  const sendCode = async (resend = false) => {
    const parsed = registerSchema.safeParse({ name, email, password });
    if (!parsed.success) return setErrors(fieldErrorsFrom(parsed.error.issues));
    setBusy(true);
    setErrors({});
    setNotice(null);
    try {
      const result = await apiClient.request<{ resendAfterSeconds: number; expiresInMinutes: number }>("/auth/register", {
        method: "POST",
        body: JSON.stringify({ ...parsed.data, website: trap }),
      });
      countdown.start(result.resendAfterSeconds);
      setCodeLifetime(result.expiresInMinutes);
      setCode("");
      setCodeResent(resend);
      setStep("code");
    } catch (error) {
      if (errorCode(error) === "OTP_COOLDOWN") {
        // A valid code was already sent moments ago; open the code step with its active countdown.
        countdown.start(retryAfter(error) ?? 30);
        setCodeResent(false);
        setStep("code");
      } else {
        handleError(error);
      }
    } finally {
      setBusy(false);
    }
  };

  /** Sign-up step 2: the right code creates the account and signs the person in. */
  const verifyCode = async () => {
    const digits = cleanOtp(code);
    if (digits.length !== OTP_LENGTH) return setErrors({ code: `Enter the ${OTP_LENGTH}-digit code from your email.` });
    const parsed = registerSchema.safeParse({ name, email, password });
    if (!parsed.success) {
      setStep("details");
      return setErrors(fieldErrorsFrom(parsed.error.issues));
    }
    setBusy(true);
    setErrors({});
    setNotice(null);
    try {
      await apiClient.request("/auth/register/verify", { method: "POST", body: JSON.stringify({ ...parsed.data, code: digits }) });
      await finish();
    } catch (error) {
      handleError(error);
    } finally {
      setBusy(false);
    }
  };

  const continueWithGoogle = () => {
    try {
      sessionStorage.setItem("unbookstep-auth-return-to", safeReturnTo(returnTo ?? `${window.location.pathname}${window.location.search}`));
    } catch {
      /* private mode: the server falls back to the default landing page */
    }
    window.location.assign(`${apiClient.baseUrl}/auth/oauth/google`);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (mode === "sign-in") void signInWithPassword();
    else if (step === "details") void sendCode();
    else void verifyCode();
  };

  /* ------------------------------ copy ------------------------------ */

  const title = mode === "sign-in" ? "Welcome back." : step === "details" ? "Create your account." : "Check your email.";
  const intro =
    mode === "sign-in" ? (
      googleAvailable ? "Sign in with your email and password, or continue with Google." : "Sign in with your email and password."
    ) : step === "details" ? (
      "Enter your details and we'll email you a 6-digit code to verify your address."
    ) : codeResent ? (
      <>
        A new 6-digit verification code has been sent to <strong className="font-semibold text-ink">{email.trim()}</strong>. Use the latest code — earlier codes are no longer valid.
      </>
    ) : (
      <>
        We sent a 6-digit verification code to <strong className="font-semibold text-ink">{email.trim()}</strong>. It expires in {codeLifetime} minutes.
      </>
    );
  const submitLabel =
    mode === "sign-in"
      ? busy ? "Signing in…" : "Sign in"
      : step === "details"
        ? busy ? "Sending code…" : "Continue"
        : busy ? "Verifying…" : "Verify and create account";

  const leave = () => onNavigate?.();

  return (
    <div>
      {variant === "page" && <span className="text-xs font-semibold text-muted">Account access</span>}
      <Heading className={`${variant === "page" ? "mt-1.5 text-2xl sm:text-3xl" : "pr-8 text-[21px] sm:text-[22px]"} font-bold tracking-tight text-ink`}>{title}</Heading>
      <p className="mt-2 text-sm leading-relaxed text-muted" aria-live={step === "code" ? "polite" : undefined}>{intro}</p>

      {step === "details" &&
        (providers === null ? (
          <div className="mt-6 h-[42px] animate-pulse rounded-xl bg-surface-2" aria-hidden="true" />
        ) : googleAvailable ? (
          <>
            <div className="mt-6">
              <GoogleButton onClick={continueWithGoogle} disabled={busy} />
            </div>
            <div className="my-5 flex items-center gap-3 text-xs text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">or</div>
          </>
        ) : (
          <div className="mt-5" />
        ))}

      <form className={`space-y-4 ${step === "code" ? "mt-6" : ""}`} onSubmit={onSubmit} noValidate>
        {notice && (
          <div
            role={notice.tone === "error" ? "alert" : "status"}
            className={`rounded-xl p-3 text-sm leading-relaxed ${
              notice.tone === "error"
                ? "border border-danger/25 bg-danger/10 text-danger"
                : notice.tone === "success"
                  ? "border border-line bg-ink/5 text-ink"
                  : "bg-surface-2 text-ink"
            }`}
          >
            <p>{notice.text}</p>
            {notice.action && (
              <button type="button" onClick={notice.action.run} className="mt-2 cursor-pointer text-xs font-semibold underline hover:opacity-80">
                {notice.action.label}
              </button>
            )}
          </div>
        )}

        {step === "details" && (
          <>
            {mode === "register" && (
              <div>
                <label className="block text-sm font-medium text-ink" htmlFor="auth-name">
                  Name
                </label>
                <input
                  id="auth-name"
                  className={`mt-1.5 ${inputClass}`}
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  aria-invalid={Boolean(errors.name)}
                  disabled={busy}
                />
                {errors.name && (
                  <p role="alert" className="mt-1 text-xs text-danger">
                    {errors.name}
                  </p>
                )}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-ink" htmlFor="auth-email">
                Email
              </label>
              <input
                id="auth-email"
                className={`mt-1.5 ${inputClass}`}
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="off"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-invalid={Boolean(errors.email)}
                disabled={busy}
              />
              {errors.email && (
                <p role="alert" className="mt-1 text-xs text-danger">
                  {errors.email}
                </p>
              )}
            </div>

            <PasswordField
              label="Password"
              value={password}
              onChange={setPassword}
              autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
              error={errors.password}
              hint={mode === "register" ? "At least 12 characters." : undefined}
              disabled={busy}
              aside={
                mode === "sign-in" ? (
                  <Link href="/auth/forgot-password" onClick={leave} className="quiet-link text-xs">
                    Forgot password?
                  </Link>
                ) : undefined
              }
            />

            {mode === "register" && (
              // A field real people never see. Bots that fill in every input give themselves away.
              <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
                <label>
                  Leave this empty
                  <input tabIndex={-1} autoComplete="off" name="website" value={trap} onChange={(event) => setTrap(event.target.value)} />
                </label>
              </div>
            )}
          </>
        )}

        {step === "code" && <OtpField value={code} onChange={setCode} error={errors.code} disabled={busy} inputRef={codeInput} />}

        <button className="button button-primary w-full justify-center" disabled={busy} type="submit">
          {submitLabel}
        </button>
      </form>

      {mode === "register" && step === "details" && (
        <p className="mt-4 text-xs leading-relaxed text-muted">
          By creating an account, you agree to the{" "}
          <Link className="inline-link" href="/terms" onClick={leave}>
            Terms of Service
          </Link>{" "}
          and{" "}
          <Link className="inline-link" href="/privacy" onClick={leave}>
            Privacy Policy
          </Link>
          .
        </p>
      )}

      {step === "code" ? (
        <div className="mt-5 space-y-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              className="cursor-pointer text-link"
              onClick={() => {
                setStep("details");
                setCode("");
                setCodeResent(false);
                setErrors({});
                setNotice(null);
              }}
            >
              ← Use a different email
            </button>
            <button type="button" className="cursor-pointer text-link disabled:cursor-not-allowed disabled:opacity-60" disabled={busy || countdown.seconds > 0} onClick={() => void sendCode(true)}>
              {countdown.seconds > 0 ? `Resend code in ${countdown.seconds}s` : "Resend code"}
            </button>
          </div>
          <p className="text-xs leading-relaxed text-muted">Can&rsquo;t find it? Check your spam or promotions folder. The email comes from Un BookStep.</p>
        </div>
      ) : (
        <div className="mt-5 flex flex-wrap justify-between gap-3 text-sm">
          <button type="button" className="cursor-pointer text-link" onClick={() => switchMode(mode === "sign-in" ? "register" : "sign-in")}>
            {mode === "sign-in" ? "Create an account" : "I already have an account"}
          </button>
        </div>
      )}
    </div>
  );
}
