"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log fatal client error
    console.error("Global application error:", error);
  }, [error]);

  return (
    <html lang="en">
      <body
        className="flex min-h-screen flex-col items-center justify-center p-6 text-center font-sans antialiased bg-black text-[#F5F5F7]"
        style={{
          margin: 0,
          padding: "24px",
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', Inter, sans-serif",
          backgroundColor: "#000000",
          color: "#F5F5F7",
        }}
      >
        <div className="max-w-md space-y-4" style={{ maxWidth: "480px", textAlign: "center" }}>
          <span className="text-xs font-semibold text-muted" style={{ fontSize: "13px", color: "#A1A1A6", fontWeight: 600 }}>
            Service interruption
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight" style={{ fontSize: "28px", fontWeight: 700, margin: "12px 0", letterSpacing: "-0.03em" }}>
            Something unexpected occurred.
          </h1>
          <p className="text-sm leading-relaxed text-muted" style={{ fontSize: "14px", lineHeight: 1.6, color: "#A1A1A6", margin: "0 0 24px" }}>
            The page could not be displayed right now. Please try reloading or check back shortly.
          </p>
          <div className="pt-2">
            <button
              onClick={() => (typeof reset === "function" ? reset() : window.location.reload())}
              type="button"
              className="inline-flex items-center justify-center rounded-full bg-[#F5F5F7] px-6 py-2.5 text-sm font-semibold text-black transition-opacity hover:opacity-90 active:opacity-75 cursor-pointer"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                borderRadius: "9999px",
                backgroundColor: "#F5F5F7",
                padding: "10px 24px",
                fontSize: "14px",
                fontWeight: 600,
                color: "#000000",
                border: "none",
                cursor: "pointer",
              }}
            >
              Try again
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}