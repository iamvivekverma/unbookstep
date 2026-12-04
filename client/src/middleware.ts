import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { checkAdminWithToken } from "@/lib/admin-check";

// Per-request nonce-based Content-Security-Policy.
export async function middleware(request: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const isDev = process.env.NODE_ENV !== "production";
  const apiOrigin = new URL(process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001/api/v1").origin;

  const csp = [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    // 'strict-dynamic' lets nonce'd scripts load their own chunks. React's dev
    // tooling needs 'unsafe-eval' in development only.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // Inline styles stay allowed: React style props and framer-motion write
    // inline styles, and style injection is far lower risk than script injection.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${apiOrigin}`,
    "font-src 'self' data:",
    `connect-src 'self' ${apiOrigin}${isDev ? " ws: http://localhost:5001 http://127.0.0.1:5001" : ""}`,
    "frame-src 'self' https://www.youtube-nocookie.com https://www.youtube.com",
    "media-src 'self' https://www.youtube-nocookie.com",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const isAdminPath = request.nextUrl.pathname === "/admin" || request.nextUrl.pathname.startsWith("/admin/");
  let response: NextResponse;

  if (isAdminPath) {
    const gate = await checkAdminWithToken(
      request.cookies.get("accessToken")?.value,
      request.cookies.get("ub_admin_gate")?.value
    );
    if (gate.state === "denied") {
      // Rewrite to an unmatched route so Next.js emits a real HTTP 404 status and
      // renders the standard not-found page with zero admin metadata or scripts.
      response = NextResponse.rewrite(new URL("/__unbookstep_not_found__", request.url), {
        request: { headers: requestHeaders },
      });
    } else {
      response = NextResponse.next({ request: { headers: requestHeaders } });
    }
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
    response.headers.set("Referrer-Policy", "no-referrer");
  } else {
    response = NextResponse.next({ request: { headers: requestHeaders } });
  }

  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    "/admin",
    "/admin/:path*",
    {
      // Run on pages only; skip static assets and prefetches.
      source: "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|gif|webp|ico)$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
