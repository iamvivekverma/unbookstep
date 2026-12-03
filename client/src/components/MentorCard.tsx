import type { ReactNode } from "react";
import Link from "next/link";
import { SquarePlay, Users } from "lucide-react";
import { mentorIllustrationSvg } from "@/lib/avatar";

export type MentorCardData = {
  id: string;
  slug: string;
  name: string;
  title: string;
  bio: string;
  avatarUrl?: string | null;
  youtubeChannel?: string | null;
  youtubeUrl?: string | null;
  subscribers?: string | null;
  rating?: number;
  reviewsCount?: number;
  topics?: string[];
  social?: {
    youtube?: string | null;
    github?: string | null;
    twitter?: string | null;
    instagram?: string | null;
    linkedin?: string | null;
    website?: string | null;
  };
};

const MENTOR_TINTS = ["rose", "sky", "mint", "cream"] as const;

function pickTint(slug: string, index?: number) {
  if (typeof index === "number" && index >= 0) {
    return MENTOR_TINTS[index % MENTOR_TINTS.length];
  }
  let h = 2166136261;
  for (let i = 0; i < slug.length; i += 1) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return MENTOR_TINTS[(h >>> 0) % MENTOR_TINTS.length];
}

function GitHubIcon({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
    </svg>
  );
}

function LinkedInIcon({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 8.76c-.95 0-1.72-.77-1.72-1.72s.77-1.72 1.72-1.72 1.72.77 1.72 1.72-.77 1.72-1.72 1.72m1.4 9.74v-8.37H5.06v8.37h2.8z" />
    </svg>
  );
}

function TwitterIcon({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function InstagramIcon({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

function SocialLink({ href, label, children }: { href: string; label: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} className="mc-social-link">
      {children}
    </a>
  );
}

/**
 * Framed pastel mentor card: clean white outer frame, soft pastel showcase
 * panel with floating ToonHead bust, outline icon metadata, rating bar, and
 * dark pill CTA matching the platform's Apple aesthetic.
 */
export default function MentorCard({
  mentor,
  index,
}: {
  mentor: MentorCardData;
  index?: number;
}) {
  const reviewsCount = mentor.reviewsCount ?? 0;
  const ratingValue = mentor.rating ?? 0;
  const hasRating = ratingValue > 0 && reviewsCount > 0;
  const ratingPercent = hasRating ? Math.min(100, Math.max(0, Math.round((ratingValue / 5) * 100))) : 0;
  const social = mentor.social ?? {};
  const youtube = mentor.youtubeUrl || social.youtube || null;
  const coursesHref = `/courses?mentor=${encodeURIComponent(mentor.slug)}`;
  const badgeText = mentor.topics?.[0] || "Mentor";
  const tint = pickTint(mentor.slug, index);
  const portraitSrc = mentor.avatarUrl
    ? mentor.avatarUrl
    : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        mentorIllustrationSvg(mentor.slug, 128, mentor.name)
      )}`;
  const subscriberLabel = mentor.subscribers || (reviewsCount > 0 ? `${reviewsCount} reviews` : "Active mentor");

  return (
    <article className="mc" data-tint={tint}>
      <div className="mc-panel">
        <div className="mc-upper">
          <div className="mc-identity">
            <span className="mc-badge">{badgeText}</span>
            <h3 className="mc-name">
              <Link href={coursesHref} className="mc-name-link">
                {mentor.name}
              </Link>
            </h3>
            <p className="mc-role">{mentor.title}</p>
          </div>

          <div className="mc-bust" aria-hidden="true">
            <img
              src={portraitSrc}
              alt=""
              width={104}
              height={104}
              className={mentor.avatarUrl ? "mc-bust-photo" : "mc-bust-svg"}
            />
          </div>
        </div>

        <p className="mc-bio">{mentor.bio}</p>

        <div className="mc-stats">
          {youtube ? (
            <a href={youtube} target="_blank" rel="noopener noreferrer" className="mc-stat-link">
              <SquarePlay size={14} strokeWidth={1.8} aria-hidden="true" />
              <span>{mentor.youtubeChannel || mentor.name}</span>
            </a>
          ) : null}
          {youtube && subscriberLabel ? <span className="mc-stat-dot" aria-hidden="true">•</span> : null}
          <span className="mc-stat">
            <Users size={14} strokeWidth={1.8} aria-hidden="true" />
            <span>{subscriberLabel}</span>
          </span>
        </div>

        <div className="mc-meter">
          <div className="mc-meter-head">
            <span>{hasRating ? `Learner rating · ${reviewsCount} reviews` : "Learner rating"}</span>
            <strong>{hasRating ? `${ratingValue.toFixed(2)} / 5` : "New"}</strong>
          </div>
          <div className="mc-meter-track" aria-hidden="true">
            {hasRating ? (
              <span className="mc-meter-fill" style={{ width: `${ratingPercent}%` }} />
            ) : (
              <span className="mc-meter-dot" />
            )}
          </div>
        </div>
      </div>

      <div className="mc-foot">
        <div className="mc-foot-meta">
          {(social.github || social.linkedin || social.twitter || social.instagram) ? (
            <div className="mc-social">
              {social.github ? (
                <SocialLink href={social.github} label={`${mentor.name} on GitHub`}>
                  <GitHubIcon className="size-4" />
                </SocialLink>
              ) : null}
              {social.linkedin ? (
                <SocialLink href={social.linkedin} label={`${mentor.name} on LinkedIn`}>
                  <LinkedInIcon className="size-4" />
                </SocialLink>
              ) : null}
              {social.twitter ? (
                <SocialLink href={social.twitter} label={`${mentor.name} on X`}>
                  <TwitterIcon className="size-4" />
                </SocialLink>
              ) : null}
              {social.instagram ? (
                <SocialLink href={social.instagram} label={`${mentor.name} on Instagram`}>
                  <InstagramIcon className="size-4" />
                </SocialLink>
              ) : null}
            </div>
          ) : (
            <span className="mc-foot-label">Courses available</span>
          )}
        </div>

        <Link href={coursesHref} className="mc-cta">
          View courses
        </Link>
      </div>
    </article>
  );
}
