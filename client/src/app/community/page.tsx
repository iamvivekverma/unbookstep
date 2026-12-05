import CommunityList from "@/components/CommunityList";

export const metadata = {
  title: "Community",
  alternates: { canonical: "/community" },
};

export default function CommunityPage() {
  return (
    <div className="inner-page community-page">
      <div className="page-hero community-hero">
        <span className="eyebrow">Community</span>
        <h1>Ask about any lesson, bug, or project.</h1>
        <p>
          Share what you are building, work through a blocker with other
          learners, or pass along something you figured out.
        </p>
      </div>

      <CommunityList />
    </div>
  );
}
