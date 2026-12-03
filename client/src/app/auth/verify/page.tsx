import Link from "next/link";

/**
 * Landing page for the old "click this link to verify" emails.
 * Email addresses are now confirmed with a 6-digit code typed into the sign-up screen, so a link
 * from an earlier email has nothing left to do. This explains that instead of showing an error.
 */
export default function VerifyEmailPage() {
  return (
    <div className="route-status mx-auto max-w-md px-4 pb-16 pt-24 text-center sm:pt-28">
      <span className="eyebrow">Account verification</span>
      <h1 className="mb-4 mt-2 text-2xl font-bold tracking-tight text-ink sm:text-3xl">We now verify email with a code.</h1>
      <p className="text-sm leading-relaxed text-muted">
        Links from older emails no longer work. Create your account again and we&rsquo;ll email you a 6-digit code instead. It takes less than a minute. If you already have an account, just sign in.
      </p>
      <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
        <Link className="button button-primary inline-flex items-center justify-center" href="/auth/sign-in?mode=register">
          Create your account
        </Link>
        <Link className="button button-ghost inline-flex items-center justify-center" href="/auth/sign-in">
          Sign in
        </Link>
      </div>
    </div>
  );
}
