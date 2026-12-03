import type { LucideIcon } from "lucide-react";
import { CalendarDays, ExternalLink, FileText, Languages, Layers, Play } from "lucide-react";
import BackButton from "./BackButton";
import { MentorByline, type AttributionMentor } from "./MentorAttribution";

export type CourseFormat = "video" | "written" | "both";

const FORMATS: Record<CourseFormat, { label: string; Icon: LucideIcon }> = {
  video: { label: "Video course", Icon: Play },
  written: { label: "Written tutorial", Icon: FileText },
  both: { label: "Video and written", Icon: Layers },
};

type CourseHeroProps = {
  title: string;
  /** A lesson page already has its own h1, so its course header uses a paragraph. */
  titleAs?: "h1" | "p";
  titleClassName?: string;
  tagline?: string | null;
  description?: string | null;
  format?: CourseFormat | null;
  language?: string | null;
  /** Already worded, e.g. "Started 12 Jan 2025" or "Updated 3 Mar 2026". */
  dates?: string[];
  mentor?: AttributionMentor | null;
  playlistUrl?: string | null;
  className?: string;
};

/**
 * The top of a course page, shared by video courses and written tutorials.
 * A quiet bar, the title, then one hairline with the author on the left and the facts on the right.
 */
export default function CourseHero({
  title,
  titleAs = "h1",
  titleClassName = "",
  tagline,
  description,
  format,
  language,
  dates = [],
  mentor,
  playlistUrl,
  className = "",
}: CourseHeroProps) {
  const Title = titleAs;
  const facts: Array<{ key: string; Icon: LucideIcon; text: string }> = [];
  if (format) facts.push({ key: "format", Icon: FORMATS[format].Icon, text: FORMATS[format].label });
  if (language) facts.push({ key: "language", Icon: Languages, text: language });
  dates.forEach((text, index) => facts.push({ key: `date-${index}`, Icon: CalendarDays, text }));

  return (
    <header className={`cv-hero${className ? ` ${className}` : ""}`}>
      <div className="cv-hero-bar">
        <BackButton fallbackHref="/courses" className="cv-back" />
        {playlistUrl ? (
          <a className="cv-ext" href={playlistUrl} target="_blank" rel="noopener noreferrer">
            YouTube playlist <ExternalLink size={13} aria-hidden="true" />
          </a>
        ) : null}
      </div>

      <div className="cv-hero-main">
        <Title className={`cv-title${titleClassName ? ` ${titleClassName}` : ""}`}>{title}</Title>
        {tagline ? <p className="cv-tagline">{tagline}</p> : null}
        {description ? <p className="cv-desc">{description}</p> : null}
      </div>

      {mentor || facts.length > 0 ? (
        <div className="cv-hero-meta">
          {mentor ? <MentorByline mentor={mentor} /> : null}
          {facts.length > 0 ? (
            <ul className="cv-facts" aria-label="Course details">
              {facts.map(({ key, Icon, text }) => (
                <li key={key}>
                  <Icon size={15} aria-hidden="true" />
                  {text}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
