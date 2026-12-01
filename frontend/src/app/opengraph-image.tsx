import { ImageResponse } from "next/og";

// The picture shown when a link to the site is shared (WhatsApp, LinkedIn, X...). Drawn here, no file needed.
export const alt = "Twinly: Film once. Show up every week.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 80px",
          background: "linear-gradient(135deg, #ffffff 40%, #e6eef2 75%, #e4d8dc)",
          color: "#1f2633",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 40, fontWeight: 700, color: "#56657e" }}>
          <div style={{ width: 56, height: 56, borderRadius: 16, background: "linear-gradient(135deg, #7a8ca8, #4f5d75)" }} />
          Twinly
        </div>
        <div style={{ marginTop: 40, fontSize: 104, fontWeight: 800, lineHeight: 1, letterSpacing: -4, display: "flex", flexDirection: "column" }}>
          <span>Film once.</span>
          <span>Show up every week.</span>
        </div>
        <div style={{ marginTop: 36, fontSize: 34, color: "#5d6677" }}>Your AI twin writes, films and checks your videos.</div>
      </div>
    ),
    size,
  );
}
