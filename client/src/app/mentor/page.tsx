import Link from "next/link";
import { listMentors } from "@/api/server";
import MentorCard from "@/components/MentorCard";
import Avatar from "@/components/Avatar";
import { ArrowRight } from "lucide-react";

const MENTOR_REVIEW_STACK = [
  {
    name: "Kabir",
    seed: "kabir-un",
    quote: "Clear, step by step",
    metric: "96%",
    tier: 1 as const,
    avatarSize: 32,
  },
  {
    name: "Sneha M.",
    seed: "sneha-un",
    quote: "Real production code",
    metric: "98%",
    tier: 2 as const,
    avatarSize: 36,
  },
  {
    name: "Diya",
    seed: "diya-un",
    quote: "Fast mentor support",
    metric: "4.92 ★",
    tier: 3 as const,
    avatarSize: 42,
  },
  {
    name: "Aarav",
    seed: "aarav-un",
    quote: "Best hands-on mentor",
    metric: "4.96 ★",
    tier: 4 as const,
    avatarSize: 48,
  },
];

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Technical Mentors",
  description: "Meet the mentors teaching on Un BookStep, or apply to publish your own course.",
  alternates: { canonical: "/mentor" },
};

export default async function MentorsPage() {
  const mentors = await listMentors();

  return (
    <div className="inner-page">
      {/* Page Hero */}
      <div className="page-hero">
        <span className="eyebrow">Technical mentorship</span>
        <h1>Learn from engineers who build in production.</h1>
        <p>
          Un BookStep connects learners with mentors from across engineering. Follow their structured courses, ask questions, and learn from people who do the work.
        </p>
      </div>

      {/* Mentors Grid */}
      {mentors.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
          {mentors.map((mentor, index) => (
            <MentorCard key={mentor.id} mentor={mentor} index={index} />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <span>Mentor network</span>
          <h2>Mentors are joining soon.</h2>
          <p>
            Our first mentors are joining soon. Want to be one of them? Apply below.
          </p>
        </div>
      )}

      {/* Become a Technical Mentor Section */}
      <div className="mentor-cta-card mt-20 flex w-full flex-col items-center text-center">
        <span className="eyebrow mb-3">Mentor network</span>
        <h2 className="text-[clamp(26px,3.8vw,38px)] font-semibold tracking-tight text-ink max-w-[620px] mx-auto leading-[1.15]">
          Teach what you build in production.
        </h2>
        <p className="mentor-cta-sub mt-4 text-[16px] max-w-[580px] mx-auto leading-relaxed">
          Publish a structured video course or written tutorial on any engineering topic. Reach learners already on Un BookStep, and build a community around your teaching.
        </p>

        <ul className="mentor-stack" aria-label="Learner feedback on mentors">
          {MENTOR_REVIEW_STACK.map((item) => (
            <li
              key={item.name}
              className={`mentor-stack-pill mentor-stack-pill--${item.tier}`}
            >
              <div className="mentor-stack-avatar">
                <Avatar name={item.name} seed={item.seed} size={item.avatarSize} />
              </div>
              <span className="mentor-stack-text">{item.quote}</span>
              <span className="mentor-stack-metric">{item.metric}</span>
            </li>
          ))}
        </ul>

        <div className="mt-9 flex flex-wrap items-center justify-center gap-3.5">
          <Link
            href="/mentor/apply"
            className="button button-primary"
          >
            <span>Apply as a Mentor</span>
            <ArrowRight size={15} />
          </Link>
          <Link
            href="/courses"
            className="button button-ghost"
          >
            Explore courses
          </Link>
        </div>
      </div>
    </div>
  );
}
