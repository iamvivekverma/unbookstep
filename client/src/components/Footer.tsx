"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { YOUTUBE_URL, GITHUB_URL } from "@/lib/site";

type FooterLink = { label: string; href: string; external?: boolean };
type FooterGroup = { id: string; title: string; links: FooterLink[] };

const DIRECTORY: FooterGroup[] = [
  {
    id: "learn",
    title: "Learn",
    links: [
      { label: "All courses", href: "/courses" },
      { label: "Video courses", href: "/courses?format=video" },
      { label: "Written tutorials", href: "/courses?format=written" },
      { label: "Mentors", href: "/mentor" },
      { label: "Community", href: "/community" },
    ],
  },
  {
    id: "platform",
    title: "Platform",
    links: [
      { label: "Teach on Un BookStep", href: "/mentor/apply" },
      { label: "Contribute", href: "/contribute" },
      { label: "GitHub", href: GITHUB_URL, external: true },
      { label: "YouTube", href: YOUTUBE_URL, external: true },
      { label: "Support", href: "mailto:support@unbookstep.space", external: true },
    ],
  },
  {
    id: "company",
    title: "About Un BookStep",
    links: [
      { label: "Our story", href: "/about" },
      { label: "Privacy Policy", href: "/privacy" },
      { label: "Terms of Service", href: "/terms" },
    ],
  },
];

export default function Footer() {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <footer className="site-footer" aria-label="Footer">
      <div className="footer-container">
        <div className="footer-main">
          <div>
            <div className="footer-brand">Un BookStep</div>
            <p className="footer-tagline">
              Tech skills, taught by doing. Structured courses, community, and engineering mentorship — free and open source.
            </p>
          </div>

          <nav aria-label="Directory" className="footer-columns">
            {DIRECTORY.map((group) => {
              const isOpen = Boolean(openGroups[group.id]);
              return (
                <div key={group.id} className="footer-col" data-open={isOpen ? "true" : "false"}>
                  <h2 className="footer-col-title">{group.title}</h2>
                  <button
                    type="button"
                    className="footer-col-toggle"
                    aria-expanded={isOpen}
                    aria-controls={`footer-col-${group.id}`}
                    onClick={() => toggleGroup(group.id)}
                  >
                    <span>{group.title}</span>
                    <ChevronDown
                      size={14}
                      aria-hidden="true"
                      className="footer-col-chevron"
                    />
                  </button>
                  <ul id={`footer-col-${group.id}`} className="footer-col-links">
                    {group.links.map((item) => (
                      <li key={item.label}>
                        {item.external ? (
                          <a
                            href={item.href}
                            target={item.href.startsWith("http") ? "_blank" : undefined}
                            rel={item.href.startsWith("http") ? "noreferrer" : undefined}
                          >
                            {item.label}
                          </a>
                        ) : (
                          <Link href={item.href}>{item.label}</Link>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </nav>
        </div>

        <div className="footer-bottom">
          <span>Copyright &copy; {new Date().getFullYear()} Un BookStep. Built for people who build.</span>
          <div className="footer-legal-links">
            <Link href="/privacy">Privacy Policy</Link>
            <span aria-hidden="true" className="opacity-40">|</span>
            <Link href="/terms">Terms of Service</Link>
            <span aria-hidden="true" className="opacity-40">|</span>
            <Link href="/about">About</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
