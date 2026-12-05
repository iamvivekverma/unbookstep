import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "Terms governing use of the Un BookStep learning platform and mentorship community.",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <div className="inner-page inner-page-narrow">
      <span className="eyebrow mb-2">
        Legal &amp; Terms
      </span>
      <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-ink">Terms of Service</h1>
      <p className="mt-2.5 text-sm text-muted">Effective Date: November 21, 2026</p>

      <div className="prose prose-neutral mt-8 max-w-none dark:prose-invert space-y-6 text-sm sm:text-base leading-relaxed text-ink/90">
        <section>
          <h2 className="text-xl font-semibold text-ink">1. Acceptance of Terms</h2>
          <p>
            Welcome to Un BookStep (&ldquo;we&rdquo;, &ldquo;us&rdquo;, or &ldquo;our&rdquo;). By accessing or using our website, courses, discussion forums, or mentor tools, you agree to be bound by these Terms of Service. If you do not agree to these terms, please do not use the platform.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink">2. Eligibility and Account Registration</h2>
          <p>
            You must be at least 13 years of age to create an account. When registering, you agree to provide accurate, current, and complete information and maintain the security of your password and authentication credentials. You are responsible for all activity that occurs under your account.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink">3. Educational Content &amp; Open Access</h2>
          <p>
            Un BookStep courses, structured curriculums, lesson notes, and community tracks are provided for personal educational purposes. Embedded video lessons utilize privacy-enhanced streaming integrations. All curriculum structure, editorial notes, code exercises, and technical articles created by Un BookStep or its mentors remain protected by applicable intellectual property rights.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink">4. Mentor Relationships</h2>
          <p>
            Approved mentors are independent technical creators who teach practical engineering skills. When applying as a mentor, applicants grant Un BookStep a revocable license to display course metadata, lesson guides, public channel links, and syllabus outlines. Mentors retain full ownership of their underlying video content hosted on third-party platforms.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink">5. User-Generated Content &amp; License</h2>
          <p>
            You retain ownership of questions, code snippets, discussions, and reviews you post to Un BookStep. By posting content to public areas of the platform, you grant Un BookStep a worldwide, non-exclusive, royalty-free license to host, display, and distribute that content to facilitate peer learning.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink">6. AI Study Assistant</h2>
          <p>
            The Study Assistant is an interactive AI learning aid designed to answer technical questions about lesson notes. AI-generated answers are provided for educational assistance and should be verified against official documentation and tested in code.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink">7. Community Guidelines &amp; Moderation</h2>
          <p>
            We cultivate a professional, respectful learning community. You agree not to post abusive, defamatory, harassing, or sexually explicit content, spam, automated links, or copyrighted material without permission. We reserve the right to remove any post, reply, or review and suspend accounts violating these standards.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink">8. Termination &amp; Account Deletion</h2>
          <p>
            You may delete your account at any time via your profile page. We reserve the right to suspend or terminate accounts that violate these terms, engage in security abuse, or disrupt learning for others.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink">9. Disclaimers and Limitation of Liability</h2>
          <p>
            The service is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis without warranties of any kind. Un BookStep is not liable for indirect, incidental, or consequential damages resulting from your use of or inability to access the platform.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink">10. Governing Law</h2>
          <p>
            These Terms are governed by and construed in accordance with the laws of India, without regard to conflict of law principles. Any legal disputes arising under these Terms shall be subject to the exclusive jurisdiction of the competent courts in New Delhi, India.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink">11. Contact Information</h2>
          <p>
            For questions regarding these Terms, contact our legal and support team at <a href="mailto:support@unbookstep.space" className="text-link underline">support@unbookstep.space</a>.
          </p>
        </section>
      </div>
    </div>
  );
}
