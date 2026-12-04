"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSession } from "@/features/auth/AuthProvider";

const LazyAdminPanel = dynamic(() => import("./AdminPanel"), {
  ssr: false,
  loading: () => (
    <div className="route-status" role="status" aria-live="polite">
      <p>Loading Course Studio&hellip;</p>
    </div>
  ),
});

const LazyAdminAI = dynamic(() => import("./AdminAI"), {
  ssr: false,
  loading: () => (
    <div className="route-status" role="status" aria-live="polite">
      <p>Loading AI Assistant&hellip;</p>
    </div>
  ),
});

function StealthNotFound() {
  return (
    <div className="route-status">
      <span className="eyebrow">404</span>
      <h1>That page isn&rsquo;t here.</h1>
      <p>The link may be outdated or the course or discussion was removed.</p>
      <Link className="button button-primary" href="/">
        Back home
      </Link>
    </div>
  );
}

export default function AdminGate({
  view,
  initialEmail,
}: {
  view: "studio" | "ai";
  initialEmail?: string;
}) {
  const { data, status } = useSession();

  if (status === "loading") {
    return (
      <div className="route-status" role="status" aria-live="polite">
        <p>Checking session&hellip;</p>
      </div>
    );
  }

  const isAllowedAdmin =
    status !== "unauthenticated" &&
    data?.user &&
    data.user.role === "admin" &&
    (data.user as { isAdmin?: boolean }).isAdmin !== false;
  if (!isAllowedAdmin || !data?.user) {
    return <StealthNotFound />;
  }

  const email = data.user.email || initialEmail || "";
  return view === "ai" ? <LazyAdminAI adminEmail={email} /> : <LazyAdminPanel adminEmail={email} />;
}
