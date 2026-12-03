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

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: "Un BookStep — Tech skills, taught by doing.", template: "%s — Un BookStep" },
  description: "Learn technology by building real things. Courses, community and mentorship from Un BookStep.",
  applicationName: "Un BookStep",
  referrer: "origin-when-cross-origin",
  robots: { index: true, follow: true },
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

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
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
