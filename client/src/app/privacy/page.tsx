import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "Learn how Un BookStep collects, uses, and safeguards your personal and learning data.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <div className="inner-page inner-page-narrow">
      <span className="eyebrow mb-2">
        Privacy &amp; Data Protection
      </span>
      <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-ink">Privacy Policy</h1>
      <p className="mt-2.5 text-sm text-muted">Last updated: November 21, 2026</p>

      <div className="prose prose-neutral mt-8 max-w-none dark:prose-invert space-y-6 text-sm sm:text-base leading-relaxed text-ink/90">
        <section>
          <h2 className="text-xl font-semibold text-ink">1. Overview &amp; Commitment</h2>
          <p>
            Un BookStep (&ldquo;we&rdquo;, &ldquo;us&rdquo;, or &ldquo;our&rdquo;) is committed to protecting your privacy and ensuring the security of your personal information. This Privacy Policy describes how we collect, use, disclose, and safeguard personal and educational data when you use our website, courses, and related services.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink">2. Information We Collect</h2>
          <p>We collect information necessary to provide and improve our educational services, categorized as follows:</p>
          <ul className="list-disc pl-5 mt-2 space-y-1">
            <li><strong>Account Information:</strong> Name, email address, cryptographically hashed credentials, and authentication identifiers when you register or sign in through third-party identity providers.</li>
            <li><strong>Learning Activity:</strong> Course progression, completed milestones, saved study notes, and assessment interactions to track your learning journey.</li>
            <li><strong>User Contributions:</strong> Discussion posts, comments, code questions, and platform testimonials that you voluntarily share in public community areas.</li>
            <li><strong>Creator &amp; Mentor Information:</strong> Professional backgrounds, technical specialties, public portfolio links, and channel references submitted during mentor applications.</li>
            <li><strong>Technical Diagnostics:</strong> Standard Internet connection data, including IP address, browser type, operating system, and system interaction logs used strictly for network security, fraud prevention, and platform stability.</li>
          </ul>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink">3. How We Use Your Information</h2>
          <p>We process your data strictly for legitimate educational and operational purposes, including to:</p>
          <ul className="list-disc pl-5 mt-2 space-y-1">
            <li>Authenticate user access and manage student accounts.</li>
            <li>Maintain, synchronize, and display curriculum progress and personal notes.</li>
            <li>Facilitate interactive study tools and community discussions.</li>
            <li>Deliver transactional service notifications, including account verifications and critical platform updates.</li>
            <li>Protect platform integrity, investigate suspicious activities, and enforce our terms of service.</li>
          </ul>
          <p className="mt-2">
            We do not sell, rent, or trade your personal data to third parties for advertising or commercial marketing purposes.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink">4. Third-Party Service Providers</h2>
          <p>
            We engage vetted third-party service providers who assist in operating our platform under strict confidentiality and data protection obligations:
          </p>
          <ul className="list-disc pl-5 mt-2 space-y-1">
            <li><strong>Infrastructure &amp; Data Hosting:</strong> Enterprise cloud hosting and managed database services maintaining industry-standard security certifications.</li>
            <li><strong>Video Delivery:</strong> Course video streaming is embedded using privacy-enhanced video playback integrations designed to restrict third-party cookie placement prior to user interaction. By accessing lesson videos, you acknowledge that video delivery is governed by the respective streaming provider&rsquo;s terms and privacy policies.</li>
            <li><strong>Authentication Services:</strong> Federated single-sign-on providers (such as Google OAuth) when you explicitly choose to sign in via their services.</li>
            <li><strong>Intelligent Study Assistance:</strong> Prompts submitted to the interactive study assistant and associated lesson context are processed by enterprise artificial intelligence providers solely to generate educational responses. Personal queries are not used to train public foundation models.</li>
            <li><strong>Communications:</strong> Secure transactional email gateways utilized exclusively for operational messages, security codes, and account maintenance.</li>
          </ul>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink">5. Data Security &amp; Storage</h2>
          <p>
            We employ modern administrative, technical, and physical safeguards designed to protect personal data against unauthorized access, loss, or alteration. All data transmissions are encrypted using Transport Layer Security (TLS/HTTPS), and authentication credentials are protected using industry-standard cryptographic techniques. While we take comprehensive precautions, no transmission over the Internet is entirely impenetrable, and users are encouraged to maintain strong, unique credentials.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink">6. Data Retention &amp; Account Deletion</h2>
          <p>
            Personal data is retained only for as long as your account remains active or as needed to provide our educational services. Unverified registrations and transient authorization tokens are periodically purged from active systems.
          </p>
          <p className="mt-2">
            You may request a copy of your personal data or permanently delete your account at any time through your account settings or by contacting our team. Upon confirmed deletion, your personal details, notes, and progress records are permanently removed from active production systems.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink">7. Your Rights &amp; Choices</h2>
          <p>
            Depending on your jurisdiction, you may have rights to access, review, correct, export, or restrict the processing of your personal data. You may exercise these rights directly within your account settings or by contacting our data protection team.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-ink">8. Contact Information</h2>
          <p>
            If you have questions, feedback, or concerns regarding this Privacy Policy or our data practices, please reach out to our team at{" "}
            <a href="mailto:privacy@unbookstep.space" className="text-link underline">
              privacy@unbookstep.space
            </a>.
          </p>
        </section>
      </div>
    </div>
  );
}
