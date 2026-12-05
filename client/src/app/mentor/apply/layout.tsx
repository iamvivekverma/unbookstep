import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Become a mentor",
  description: "Apply to teach practical engineering courses on Un BookStep.",
  alternates: { canonical: "/mentor/apply" },
};

export default function MentorApplyLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
