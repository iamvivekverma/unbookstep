import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";
import "./editorial.css";
import "./reader.css";
import "./studio.css";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { ThemeProvider } from "@/components/ThemeProvider";
import SessionProvider from "@/components/SessionProvider";
import { ConfirmProvider } from "@/components/ConfirmDialog";
import SignInModalHost from "@/components/SignInModalHost";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Un BookStep — Tech skills, taught by doing.", template: "%s — Un BookStep" },
  description: "Learn technology by building real things. Courses, community and mentorship from Un BookStep.",
  applicationName: "Un BookStep",
  referrer: "origin-when-cross-origin",
  robots: { index: true, follow: true },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48", type: "image/x-icon" },
      { url: "/favicon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/favicon-96.png", sizes: "96x96", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    type: "website",
    siteName: "Un BookStep",
    title: "Un BookStep — Tech skills, taught by doing.",
    description: "Learn technology by building real things.",
  },
};

// Colours the browser chrome (mobile address bar, Safari toolbar) to match the active theme.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Per-request CSP nonce set by middleware.ts. Reading it also makes pages
  // render dynamically, which is required for nonces to be unique per request.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const siteStructuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        name: "Un BookStep",
        alternateName: ["Unbookstep", "unbookstep.space"],
        url: `${SITE_URL}/`,
      },
      {
        "@type": "Organization",
        name: "Un BookStep",
        url: `${SITE_URL}/`,
        logo: `${SITE_URL}/icon-192.png`,
      },
    ],
  };

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          type="application/ld+json"
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: JSON.stringify(siteStructuredData).replace(/</g, "\\u003c") }}
        />
        <script
          nonce={nonce}
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: `(() => { try { const saved = localStorage.getItem("unbookstep-theme"); const theme = saved === "dark" ? "dark" : "light"; const root = document.documentElement; root.classList.toggle("dark", theme === "dark"); root.dataset.theme = theme; root.style.colorScheme = theme; if (localStorage.getItem("unbookstep:reader-sidebar") === "hidden") root.dataset.readerSidebar = "hidden"; } catch (_) {} })();`,
          }}
        />
      </head>
      <body>
        <a href="#main" className="skip-link">Skip to content</a>
        <SessionProvider>
          <ThemeProvider>
            <ConfirmProvider>
              <Navbar />
              <main id="main">{children}</main>
              <Footer />
              <SignInModalHost />
            </ConfirmProvider>
          </ThemeProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
