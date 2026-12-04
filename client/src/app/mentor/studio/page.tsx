import type { Metadata } from "next";
import MentorGate from "@/components/MentorGate";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mentor Studio",
  robots: { index: false, follow: false },
};

export default function MentorStudioPage() {
  return <MentorGate />;
}
