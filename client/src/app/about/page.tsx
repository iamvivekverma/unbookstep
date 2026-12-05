import Link from "next/link";
import { YOUTUBE_URL } from "@/lib/site";
import { Play } from "@/components/Icons";

export const metadata = {
  title: "About",
  description: "The story and philosophy behind Un BookStep.",
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return (
    <div className="inner-page inner-page-narrow">
      <div className="page-hero text-left">
        <span className="eyebrow">About Un BookStep</span>
        <h1>
          Hi, I&rsquo;m Vivek.
          <br className="hidden sm:inline" />{" "}
          Thanks for being here.
        </h1>
        <p className="mx-0">
          I make Un BookStep because I remember what it felt like to be
          stuck on something small for hours with no one to ask.
        </p>
      </div>

      <div className="mentor-story">
        <p>
          I&rsquo;m not a big company, and I don&rsquo;t have it all figured
          out. I&rsquo;m just someone who enjoys building things and has
          picked up a few useful habits along the way — the kind that
          usually only come from getting stuck and working through it
          yourself.
        </p>
        <p>
          Most tutorials show you what to type. I try to explain why
          it&rsquo;s typed that way — the decision behind it, what happens
          if you do it differently, and the small details that don&rsquo;t
          usually make it into a video but make a real difference once
          you&rsquo;re building on your own.
        </p>
        <p>
          I&rsquo;m still learning too. Every course on this site is
          something I&rsquo;ve genuinely built and worked through myself
          first — not repackaged from somewhere else. If something in a
          video is unclear or wrong, I&rsquo;d genuinely like to know. The{" "}
          <Link href="/community" className="inline-link font-medium">community</Link> and the{" "}
          <Link href="/contribute" className="inline-link font-medium">contribute page</Link> exist for exactly that.
        </p>
        <p>
          If any of this has helped you, even a little, thank you for
          spending your time here. That&rsquo;s genuinely enough.
        </p>
      </div>

      <div className="mentor-cta flex flex-wrap items-center justify-center gap-3.5">
        <a
          className="button button-primary"
          href={YOUTUBE_URL}
          target="_blank"
          rel="noreferrer"
        >
          <Play /> Watch on YouTube
        </a>
        <Link className="button button-ghost" href="/courses">
          Explore Courses
        </Link>
      </div>
    </div>
  );
}
