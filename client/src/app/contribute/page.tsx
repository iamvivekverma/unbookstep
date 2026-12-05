import { existsSync } from "node:fs";
import { join } from "node:path";
import Reviews from "@/components/Reviews";

export const metadata = {
  title: "Contribute",
  alternates: { canonical: "/contribute" },
};

export default function ContributePage() {
  // Real payment details come from the deployment, never from a placeholder in the repo:
  //  - drop your QR image at client/public/support-qr.png, and/or
  //  - set NEXT_PUBLIC_UPI_ID (and optionally NEXT_PUBLIC_UPI_NAME) for a tap-to-pay button.
  // If neither exists, the card is simply not shown.
  const hasQr = existsSync(join(process.cwd(), "public", "support-qr.png"));
  const upiId = process.env.NEXT_PUBLIC_UPI_ID?.trim() || "";
  const upiName = process.env.NEXT_PUBLIC_UPI_NAME?.trim() || "Un BookStep";
  const upiLink = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(upiName)}&cu=INR`;

  return (
    <div className="inner-page">
      <div className="page-hero">
        <span className="eyebrow">Contribute</span>
        <h1>Help keep Un BookStep accurate and free.</h1>
        <p>
          Suggest a topic, share a resource, report an issue, or help cover
          hosting costs. Everything helps, and none of it is required.
        </p>
      </div>

      <div className="contribute-actions-grid">
        <article className="contribute-action-card">
          <span className="contribute-action-number">01</span>
          <div>
            <h3>Suggest a topic</h3>
            <p>Tell us what you want to understand next, especially something that would benefit from a proper build-along explanation.</p>
          </div>
          <span className="contribute-action-hint">Shape what comes next</span>
        </article>

        <article className="contribute-action-card">
          <span className="contribute-action-number">02</span>
          <div>
            <h3>Share a resource</h3>
            <p>Found a guide, tool, article or reference that genuinely helped? Pass it on so other learners can use it too.</p>
          </div>
          <span className="contribute-action-hint">Help others discover useful things</span>
        </article>

        <article className="contribute-action-card">
          <span className="contribute-action-number">03</span>
          <div>
            <h3>Report an issue</h3>
            <p>Spot something outdated, broken or unclear? Tell us and help keep every lesson and page in good shape.</p>
          </div>
          <span className="contribute-action-hint">Keep the experience polished</span>
        </article>
      </div>

      <div className="support-section">
        <div className="support-head">
          <h2>Support the platform</h2>
          <p>
            Un BookStep is free to use and open source. If it has helped you
            and you&rsquo;d like to give something back, you can contribute
            any amount you like. It&rsquo;s entirely optional.
          </p>
          <p className="mt-4">
            Every contribution goes toward running the platform: hosting, the
            domain name and day-to-day management.
          </p>
        </div>
        {(hasQr || upiId) && (
          <div className="support-qr-card mx-auto md:mx-0">
            {hasQr && (
              <img
                src="/support-qr.png"
                alt="QR code to support Un BookStep"
                width={200}
                height={200}
                className="mx-auto"
              />
            )}
            {upiId && (
              <>
                <a
                  href={upiLink}
                  className={`button button-primary ${hasQr ? "mt-4" : ""}`}
                >
                  Pay with UPI
                </a>
                <p className="support-qr-note mx-auto break-all">
                  UPI ID: {upiId}
                </p>
              </>
            )}
            {hasQr && !upiId && (
              <p className="support-qr-note mx-auto">
                Scan to contribute whatever feels right to you.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="reviews-section">
        <div className="support-head max-w-[540px] mb-8">
          <h2>Leave a review</h2>
          <p>
            If this channel helped you understand or build something, a few
            words here helps other people find it too.
          </p>
        </div>
        <Reviews />
      </div>
    </div>
  );
}
