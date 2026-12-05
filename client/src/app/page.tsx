import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { listCourses, listMentors, listRecentPosts } from "@/api/server";
import CourseIndex from "@/components/CourseIndex";
import ContinueLearning from "@/components/ContinueLearning";
import AudienceSwitch from "@/components/AudienceSwitch";
import { TestimonialStack, TestimonialsProvider } from "@/components/Testimonials";
import { getTestimonials } from "@/lib/testimonials";
import MentorCard from "@/components/MentorCard";
import CommunityBand from "@/components/CommunityBand";
import { GITHUB_URL } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata = {
  alternates: { canonical: "/" },
};

export default async function Home() {
  const [courses, mentors, posts] = await Promise.all([
    listCourses(),
    listMentors(),
    listRecentPosts(3),
  ]);
  const testimonials = getTestimonials();
  const topMentors = (mentors ?? []).slice(0, 3);

  return (
    <>
      {/* 1. Hero Section — Pure Apple typography & breathing room */}
      <section className="hero">
        <TestimonialsProvider items={testimonials}>
          <div className="hero-inner">
            <h1 className="hero-title">
              Tech skills,
              <br />
              taught by <span className="hl">doing.</span>
            </h1>
            <p className="hero-sub">
              Not by books. Not by memorising tutorials.{" "}
              <br className="hidden md:inline" />
              Build real things, understand why they work, and ship with confidence.
            </p>
            <div className="hero-actions">
              <Link className="button button-primary" href="/courses">
                Browse courses
              </Link>
              <Link className="button button-secondary" href="/mentor/apply">
                Teach on Un BookStep
              </Link>
            </div>

            <TestimonialStack />
          </div>
        </TestimonialsProvider>
      </section>

      {/* 2. Continue Learning — renders cleanly when progress exists */}
      <div className="w-[min(var(--container-max),calc(100%-2*var(--gutter)))] mx-auto">
        <ContinueLearning />
      </div>

      {/* 3. Courses Band — Light surface (#F5F5F7 / #161617) */}
      <section className="band band-surface">
        <div className="band-inner">
          <div className="section-head">
            <h2>Courses</h2>
            <p>
              Structured courses on engineering topics, taught by mentors and organised into clear, ordered syllabuses.
            </p>
          </div>
          {courses.length > 0 ? (
            <>
              <CourseIndex courses={courses} variant="home" limit={6} />
              <div className="ci-foot">
                <p>More courses from our mentors are on the way, each one built around a real project and taught in order.</p>
                <Link href="/courses" className="button button-ghost">
                  All courses
                </Link>
              </div>
            </>
          ) : (
            <p className="empty-inline">Courses are being prepared.</p>
          )}
        </div>
      </section>

      {/* 4. Audience Switch — Editorial dark contrast band */}
      <AudienceSwitch />

      {/* 5. Mentors Band — Base surface */}
      {topMentors.length > 0 && (
        <section className="band">
          <div className="band-inner">
            <div className="section-head centered">
              <span className="eyebrow mb-2">Technical mentorship</span>
              <h2>Meet the mentors</h2>
              <p>
                Learn from people who build what they teach, and who share the real code behind it.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch">
              {topMentors.map((mentor, index) => (
                <MentorCard key={mentor.id} mentor={mentor} index={index} />
              ))}
            </div>

            <div className="mt-10 flex flex-wrap items-center justify-center gap-5">
              <Link href="/mentor" className="button button-primary">
                See all mentors
              </Link>
              <Link href="/mentor/apply" className="text-link">
                Want to teach? Apply <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* 6. Community — the pitch, and the live thread it promises */}
      <CommunityBand posts={posts} />

      {/* 7. Contribute Band */}
      <section className="band">
        <div className="band-inner">
          <div className="section-head centered">
            <h2>
              Make the learning
              <br />
              better for everyone.
            </h2>
            <p>
              Suggest a topic, report an issue, contribute notes, or share what you build. Free to use with code open on GitHub.
            </p>
            <div className="mt-8 flex flex-wrap justify-center items-center gap-3.5">
              <Link className="button button-primary" href="/contribute">
                Learn how to contribute
              </Link>
              <a
                className="button button-ghost"
                href={GITHUB_URL}
                target="_blank"
                rel="noreferrer"
              >
                GitHub <ArrowRight size={15} aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
