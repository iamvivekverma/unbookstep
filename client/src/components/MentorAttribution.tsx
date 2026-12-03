import Link from "next/link";
import Avatar from "./Avatar";
import { formatDate } from "@/lib/reader/format";
import { classifyLink } from "@/lib/reader/urls";

export type MentorSocialMap = {
  youtube?: string | null;
  github?: string | null;
  twitter?: string | null;
  linkedin?: string | null;
};

export type AttributionMentor = {
  slug: string;
  name: string;
  title?: string | null;
  bio?: string | null;
  youtubeUrl?: string | null;
  rating?: number;
  reviewsCount?: number;
  social?: MentorSocialMap | null;
};

export type ExternalMentorLink = {
  key: string;
  label: string;
  href: string;
};

/** Validates and collects external mentor links in consistent display order. */
export function mentorExternalLinks(mentor: AttributionMentor): ExternalMentorLink[] {
  const social = mentor.social ?? {};
  const candidates: Array<{ key: string; label: string; raw?: string | null }> = [
    { key: "youtube", label: "YouTube", raw: social.youtube ?? mentor.youtubeUrl },
    { key: "github", label: "GitHub", raw: social.github },
    { key: "twitter", label: "X", raw: social.twitter },
    { key: "linkedin", label: "LinkedIn", raw: social.linkedin },
  ];

  const seen = new Set<string>();
  const out: ExternalMentorLink[] = [];

  for (const item of candidates) {
    if (!item.raw) continue;
    const checked = classifyLink(item.raw);
    if (!checked || checked.kind !== "external" || seen.has(checked.href)) continue;
    seen.add(checked.href);
    out.push({ key: item.key, label: item.label, href: checked.href });
  }

  return out;
}

/** Formats publication and update dates into concise display strings without repeating identical dates. */
export function formatPostDates({
  createdAt,
  updatedAt,
  startDate,
}: {
  createdAt?: string | null;
  updatedAt?: string | null;
  startDate?: string | null;
}): { published: string | null; updated: string | null } {
  const publishedText = formatDate(createdAt ?? startDate ?? null) || null;
  const updatedText = formatDate(updatedAt ?? null) || null;

  return {
    published: publishedText,
    updated: updatedText && updatedText !== publishedText ? updatedText : null,
  };
}

/** Renders the mentor's catalog filter link and validated social profile links. */
export function MentorLinks({
  mentor,
  className = "cv-by-links",
}: {
  mentor: AttributionMentor;
  className?: string;
}) {
  const firstName = mentor.name.split(" ")[0] || mentor.name;
  const externalLinks = mentorExternalLinks(mentor);

  return (
    <div className={className}>
      <Link href={`/courses?mentor=${encodeURIComponent(mentor.slug)}`}>
        More from {firstName}
      </Link>
      {externalLinks.map((link) => (
        <a key={link.key} href={link.href} target="_blank" rel="noopener noreferrer">
          {link.label}
        </a>
      ))}
    </div>
  );
}

/** One quiet line about the mentor: their rating when it exists, otherwise their bio or title. */
function mentorSubtitle(mentor: AttributionMentor): string | null {
  if (mentor.reviewsCount && mentor.reviewsCount > 0 && mentor.rating && mentor.rating > 0) {
    return `${mentor.rating.toFixed(2)} rating from ${mentor.reviewsCount} ${mentor.reviewsCount === 1 ? "review" : "reviews"}`;
  }
  return mentor.bio || mentor.title || null;
}

/** The author of a course, shown in the course header on both video and written courses. */
export function MentorByline({ mentor }: { mentor: AttributionMentor }) {
  const subtitle = mentorSubtitle(mentor);
  return (
    <div className="cv-by">
      <Avatar name={mentor.name} seed={mentor.slug} size={48} className="cv-by-avatar rounded-full shrink-0" />
      <div className="cv-by-body">
        <strong className="cv-by-name">{mentor.name}</strong>
        {subtitle ? <span className="cv-by-sub">{subtitle}</span> : null}
        <MentorLinks mentor={mentor} className="cv-by-links" />
      </div>
    </div>
  );
}

/** Shared author/instructor spotlight block used on both video and written course pages. */
export function MentorProfileCard({
  mentor,
  roleLabel = "Taught by",
  dateSummary,
  className = "",
}: {
  mentor: AttributionMentor;
  roleLabel?: string;
  dateSummary?: string | null;
  className?: string;
}) {
  return (
    <section
      className={`cv-instructor${className ? ` ${className}` : ""}`}
      aria-label={`${roleLabel} ${mentor.name}`}
    >
      <Avatar name={mentor.name} seed={mentor.slug} size={52} className="rounded-full shrink-0" />
      <div className="cv-instructor-body">
        <p className="cv-instructor-label">
          {roleLabel}
          {dateSummary ? <span> · {dateSummary}</span> : null}
        </p>
        <h3>{mentor.name}</h3>
        {mentor.title ? <p className="cv-instructor-role">{mentor.title}</p> : null}
        {mentor.bio ? <p className="cv-instructor-bio">{mentor.bio}</p> : null}
        <MentorLinks mentor={mentor} className="cv-instructor-links" />
      </div>
    </section>
  );
}
