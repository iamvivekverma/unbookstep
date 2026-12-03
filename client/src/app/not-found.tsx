import Link from "next/link";

export default function NotFound() {
  return (
    <div className="route-status">
      <span className="eyebrow">404</span>
      <h1>That page isn&rsquo;t here.</h1>
      <p>The link may be outdated or the course or discussion was removed.</p>
      <Link className="button button-primary" href="/">Back home</Link>
    </div>
  );
}
