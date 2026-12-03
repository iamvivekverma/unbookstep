import { ImageResponse } from "next/og";

// The picture shown when a link to the site is shared (WhatsApp, LinkedIn, X, Slack...).
export const alt = "Un BookStep: tech skills, taught by doing.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "#000000",
          color: "#F5F5F7",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 34, fontWeight: 700 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 44, height: 44, borderRadius: 12, background: "#F5F5F7", color: "#000000", fontSize: 20, fontWeight: 800 }}>UN</div>
          <div style={{ display: "flex" }}>Un BookStep</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 96, fontWeight: 800, lineHeight: 1.04, letterSpacing: -3 }}>Tech skills,</div>
          <div style={{ display: "flex", fontSize: 96, fontWeight: 800, lineHeight: 1.04, letterSpacing: -3, color: "#86868B" }}>
            taught by doing.
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 30, color: "#86868B" }}>Real projects. Taught in order.</div>
      </div>
    ),
    size
  );
}
