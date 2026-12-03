"use client";

import { useId, type Ref } from "react";
import { cleanOtp } from "@/lib/otp";

type Props = {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  disabled?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  label?: string;
};

/**
 * The box for the 6-digit email code.
 * One real input (not six small ones) so phone autofill, paste and screen readers all just work:
 * `one-time-code` lets iOS and Android offer the code straight from the email or SMS.
 */
export default function OtpField({ value, onChange, error, disabled, inputRef, label = "6-digit code" }: Props) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        ref={inputRef}
        value={value}
        onChange={(event) => onChange(cleanOtp(event.target.value))}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        enterKeyHint="done"
        spellCheck={false}
        autoCapitalize="off"
        placeholder="······"
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className="mt-1.5 w-full rounded-xl border border-line bg-bg py-3 pl-[calc(0.875rem+0.45em)] pr-3.5 text-center font-mono text-2xl font-semibold tracking-[0.45em] text-ink outline-none placeholder:text-muted/40 focus:ring-2 focus:ring-[var(--button)] disabled:opacity-60"
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
