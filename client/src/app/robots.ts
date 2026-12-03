import type { MetadataRoute } from "next";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  return {
    // Keep /admin out of robots.txt so crawlers and scanners aren't tipped off;
    // unauthorized requests receive HTTP 404 plus X-Robots-Tag: noindex, nofollow, noarchive.
    rules: [{ userAgent: "*", allow: "/", disallow: ["/auth/", "/community/profile", "/api/"] }],
    sitemap: `${base.replace(/\/$/, "")}/sitemap.xml`,
  };
}
