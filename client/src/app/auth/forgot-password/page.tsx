"use client";

import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState } from "react";
import apiClient, { ApiClientError } from "@/api/client";

const schema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
});

type FormValues = z.infer<typeof schema>;

export default function ForgotPasswordPage() {
  const form = useForm<FormValues>({ resolver: zodResolver(schema) });
  const [message, setMessage] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  const onSubmit = async ({ email }: FormValues) => {
    try {
      await apiClient.request("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setMessage("If an account exists with that email address, a password reset link is on its way. Please check your inbox and spam folder.");
      setIsSuccess(true);
    } catch (error) {
      setMessage(error instanceof ApiClientError ? error.message : "Unable to send a reset link right now. Please try again.");
      setIsSuccess(false);
    }
  };

  return (
    <div className="inner-page mx-auto flex min-h-[calc(100vh-180px)] max-w-lg items-center pt-24 sm:pt-28 pb-16 px-4">
      <section className="w-full rounded-3xl border border-line bg-surface p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">Reset your password</h1>
        <p className="mt-2 text-sm text-muted">
          Enter your email address and we&rsquo;ll send you a secure one-hour password reset link.
        </p>

        {isSuccess ? (
          <div className="mt-6 rounded-2xl border border-line bg-surface-2 p-5 text-sm text-ink space-y-4">
            <p className="leading-relaxed">{message}</p>
            <Link className="button button-primary inline-flex w-full justify-center" href="/auth/sign-in">
              Return to sign in
            </Link>
          </div>
        ) : (
          <form className="mt-6 space-y-4" onSubmit={form.handleSubmit(onSubmit)}>
            <div>
              <label htmlFor="forgot-email" className="block text-xs font-semibold text-muted mb-1.5">
                Email address
              </label>
              <input
                id="forgot-email"
                className="field"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                {...form.register("email")}
              />
              {form.formState.errors.email?.message && (
                <span role="alert" className="block mt-1 text-xs text-danger">
                  {form.formState.errors.email.message}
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
              {form.formState.isSubmitting ? "Sending reset link..." : "Send reset link"}
            </button>
          </form>
        )}

        <div className="mt-6 pt-5 border-t border-line text-center">
          <Link className="text-sm font-semibold text-muted hover:text-ink transition-colors" href="/auth/sign-in">
            &larr; Back to sign in
          </Link>
        </div>
      </section>
    </div>
  );
}
