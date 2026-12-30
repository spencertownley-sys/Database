import { ImageResponse } from "next/og";

export const alt = "Downbeat: Find time to play";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Static social card, rendered once at build time.
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "80px",
          background: "linear-gradient(135deg, #ffffff 0%, #f1ebff 100%)",
          color: "#0f0a1f",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "24px" }}>
          <div
            style={{
              width: "96px",
              height: "96px",
              borderRadius: "22px",
              background: "#6D34F4",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <svg width="60" height="60" viewBox="0 0 24 24" fill="none">
              <path d="M9 18V6l10-2v12" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="6" cy="18" r="3" stroke="#fff" strokeWidth="2" />
              <circle cx="16" cy="16" r="3" stroke="#fff" strokeWidth="2" />
            </svg>
          </div>
          <div style={{ fontSize: "64px", fontWeight: 700, letterSpacing: "-1px" }}>Downbeat</div>
        </div>
        <div style={{ marginTop: "56px", fontSize: "76px", fontWeight: 700, letterSpacing: "-2px" }}>
          Find time to play.
        </div>
        <div style={{ marginTop: "24px", fontSize: "34px", color: "#4b4560", maxWidth: "960px" }}>
          Share one link. Everyone taps their availability. No logins for the band.
        </div>
      </div>
    ),
    size
  );
}
