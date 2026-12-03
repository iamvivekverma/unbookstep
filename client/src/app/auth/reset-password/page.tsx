"use client";

import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import apiClient, { ApiClientError } from "@/api/client";

const schema = z
  .object({
    password: z.string().min(12, "Use at least 12 characters.").max(128),
    confirmation: z.string(),
  })
  .refine((value) => value.password === value.confirmation, {
    path: ["confirmation"],
    message: "Passwords do not match.",
  });

type FormValues = z.infer<typeof schema>;

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token");
  const form = useForm<FormValues>({ resolver: zodResolver(schema) });
  const [message, setMessage] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  const onSubmit = async ({ password }: FormValues) => {
    if (!token) {
      setMessage("This password reset link is missing a valid token. Please request a new one.");
      setIsSuccess(false);
      return;
    }
    try {
      await apiClient.request("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, password }),
      });
      setMessage("Your password has been reset successfully. You can now sign in with your new password.");
      setIsSuccess(true);
      form.reset();
    } catch (error) {
      setMessage(error instanceof ApiClientError ? error.message : "Unable to reset your password. The link may have expired.");
      setIsSuccess(false);
    }
  };

  return (
    <section className="w-full rounded-3xl border border-line bg-surface p-6 shadow-sm sm:p-8">
      <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">Choose a new password</h1>
      <p className="mt-2 text-sm text-muted">
        Enter your new password below. It must be at least 12 characters.
      </p>

      {isSuccess ? (
        <div className="mt-6 rounded-2xl border border-line bg-surface-2 p-5 text-sm text-ink space-y-4">
          <p className="leading-relaxed">{message}</p>
          <Link className="button button-primary inline-flex w-full justify-center" href="/auth/sign-in">
            Sign in now
          </Link>
        </div>
      ) : (
        <form className="mt-6 space-y-4" onSubmit={form.handleSubmit(onSubmit)}>
          <div>
            <label htmlFor="new-password" className="block text-xs font-semibold text-muted mb-1.5">
              New password
            </label>
            <input
              id="new-password"
              className="field"
              type="password"
              autoComplete="new-password"
              placeholder="At least 12 characters"
              {...form.register("password")}
            />
            {form.formState.errors.password?.message && (
              <span role="alert" className="block mt-1 text-xs text-danger">
                {form.formState.errors.password.message}
              </span>
            )}
          </div>

          <div>
            <label htmlFor="confirm-password" className="block text-xs font-semibold text-muted mb-1.5">
              Confirm new password
            </label>
            <input
              id="confirm-password"
              className="field"
              type="password"
              autoComplete="new-password"
              placeholder="Repeat your password"
              {...form.register("confirmation")}
            />
            {form.formState.errors.confirmation?.message && (
              <span role="alert" className="block mt-1 text-xs text-danger">
                {form.formState.errors.confirmation.message}
              </span>
            )}
          </div>

          {message && !isSuccess && (
            <p role="alert" className="text-xs text-danger">
              {message}
            </p>
          )}

          <button
            className="button button-primary w-full justify-center mt-2 cursor-pointer"
            type="submit"
            disabled={form.formState.isSubmitting}
          >
            {form.formState.isSubmitting ? "Resetting password..." : "Reset password"}
          </button>
        </form>
      )}

      <div className="mt-6 pt-5 border-t border-line text-center">
        <Link className="text-sm font-semibold text-muted hover:text-ink transition-colors" href="/auth/sign-in">
          &larr; Back to sign in
        </Link>
      </div>
    </section>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="inner-page mx-auto flex min-h-[calc(100vh-180px)] max-w-lg items-center pt-24 sm:pt-28 pb-16 px-4">
      <Suspense fallback={<div className="py-12 text-center text-muted">Loading reset form...</div>}>
        <ResetPasswordForm />
      </Suspense>
    </div>
  );
}
