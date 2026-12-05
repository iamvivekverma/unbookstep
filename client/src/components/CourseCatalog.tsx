"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import type { CourseSummary } from "@/api/server";
import CourseIndex from "./CourseIndex";

type Format = "all" | "video" | "written";

const PAGE_SIZE = 12;
const FORMAT_LABELS: Record<Format, string> = { all: "All", video: "Video", written: "Written" };

export default function CourseCatalog({
  courses,
  initialFormat = "all",
  initialMentor = "all",
}: {
  courses: CourseSummary[];
  initialFormat?: Format;
  initialMentor?: string;
}) {
  const [query, setQuery] = useState("");
  const [format, setFormat] = useState<Format>(initialFormat);
  const [mentor, setMentor] = useState<string>(initialMentor);
  const [selectedLanguage, setSelectedLanguage] = useState<string>("all");
  const [languageMenuOpen, setLanguageMenuOpen] = useState(false);
  const [shown, setShown] = useState(PAGE_SIZE);
  const languageMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!languageMenuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!languageMenuRef.current?.contains(event.target as Node)) {
        setLanguageMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLanguageMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [languageMenuOpen]);

  const availableLanguages = useMemo(() => {
    const byKey = new Map<string, string>();
    for (const c of courses) {
      const lang = c.language?.trim();
      if (!lang) continue;
      const key = lang.toLowerCase();
      if (!byKey.has(key)) byKey.set(key, lang);
    }
    return Array.from(byKey.values());
  }, [courses]);

  const activeMentorName = useMemo(() => {
    if (mentor === "all") return null;
    return courses.find((c) => c.mentor?.slug === mentor)?.mentor?.name ?? mentor;
  }, [courses, mentor]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let result = courses;

    if (format !== "all") {
      result = result.filter((course) => course.format === format || course.format === "both");
    }

    if (mentor !== "all") {
      result = result.filter((course) => course.mentor?.slug === mentor);
    }

    if (selectedLanguage !== "all") {
      result = result.filter((course) => {
        const lang = (course.language?.trim() || "").toLowerCase();
        return lang === selectedLanguage.toLowerCase();
      });
    }

    if (q) {
      result = result.filter((course) =>
        `${course.title} ${course.tagline}`.toLowerCase().includes(q)
      );
    }

    return result;
  }, [courses, query, format, mentor, selectedLanguage]);

  const searching = query.trim().length > 0 || format !== "all" || mentor !== "all" || selectedLanguage !== "all";
  const summary =
    filtered.length === courses.length
      ? `${courses.length} ${courses.length === 1 ? "course" : "courses"}`
      : `${filtered.length} of ${courses.length} courses`;

  const visible = filtered.slice(0, shown);
  const remaining = filtered.length - visible.length;

  const clearFilters = () => {
    setQuery("");
    setFormat("all");
    setMentor("all");
    setSelectedLanguage("all");
    setShown(PAGE_SIZE);
  };

  return (
    <section className="course-catalog" aria-label="Course catalogue">
      <div className="cat-bar">
        <label className="cat-search">
          <Search aria-hidden="true" size={18} />
          <span className="sr-only">Search courses</span>
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setShown(PAGE_SIZE);
            }}
            placeholder="Search courses"
          />
        </label>

        <div className="cat-segment" role="group" aria-label="Course format">
          {(Object.keys(FORMAT_LABELS) as Format[]).map((fmt) => (
            <button
              key={fmt}
              type="button"
              aria-pressed={format === fmt}
              onClick={() => {
                setFormat(fmt);
                setShown(PAGE_SIZE);
              }}
            >
              {FORMAT_LABELS[fmt]}
            </button>
          ))}
        </div>

        {availableLanguages.length > 1 && (
          <div className="cat-select" ref={languageMenuRef} data-open={languageMenuOpen ? "true" : "false"}>
            <button
              type="button"
              className="cat-select-trigger"
              aria-label="Filter by language"
              aria-haspopup="listbox"
              aria-expanded={languageMenuOpen}
              onClick={() => setLanguageMenuOpen((open) => !open)}
            >
              <span>{selectedLanguage === "all" ? "All languages" : selectedLanguage}</span>
              <ChevronDown size={15} aria-hidden="true" />
            </button>

            {languageMenuOpen && (
              <ul className="cat-select-menu" role="listbox" aria-label="Language filter options">
                {["all", ...availableLanguages].map((lang) => {
                  const active = selectedLanguage === lang;
                  return (
                    <li key={lang} role="presentation">
                      <button
                        type="button"
                        role="option"
                        aria-selected={active}
                        className="cat-select-option"
                        onClick={() => {
                          setSelectedLanguage(lang);
                          setShown(PAGE_SIZE);
                          setLanguageMenuOpen(false);
                        }}
                      >
                        <span>{lang === "all" ? "All languages" : lang}</span>
                        {active && <Check size={14} aria-hidden="true" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="cat-meta">
        <p className="cat-summary" aria-live="polite">{summary}</p>
        {activeMentorName && (
          <span className="cat-chip">
            Taught by {activeMentorName}
            <button
              type="button"
              onClick={() => {
                setMentor("all");
                setShown(PAGE_SIZE);
              }}
              aria-label="Remove mentor filter"
            >
              <X size={13} />
            </button>
          </span>
        )}
      </div>

      {filtered.length ? (
        <>
          <CourseIndex courses={visible} />
          {remaining > 0 && (
            <div className="cat-more">
              <button
                type="button"
                className="button button-ghost"
                onClick={() => setShown((count) => count + PAGE_SIZE)}
              >
                Show {Math.min(PAGE_SIZE, remaining)} more
              </button>
              <p>
                Showing {visible.length} of {filtered.length}
              </p>
            </div>
          )}
        </>
      ) : (
        <div className="course-search-empty">
          <h2>{searching ? "No course matches your filters." : "No courses available yet."}</h2>
          <p>{searching ? "Try a broader search, or clear the filters." : "Check back soon as technical mentors publish new tracks."}</p>
          {searching && (
            <button type="button" className="button button-ghost button-sm mt-5" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      )}
    </section>
  );
}
