import { ImageResponse } from "next/og";

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px",
          backgroundColor: "#07080d",
          backgroundImage:
            "radial-gradient(circle at 80% 18%, rgba(217, 119, 54, 0.22), transparent 45%), radial-gradient(circle at 18% 85%, rgba(180, 83, 9, 0.16), transparent 45%)",
          color: "#f8fafc",
          border: "1px solid #23283b",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
          <div
            style={{
              width: "56px",
              height: "56px",
              borderRadius: "14px",
              backgroundColor: "rgba(217, 119, 54, 0.16)",
              border: "1px solid rgba(217, 119, 54, 0.5)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "28px",
              fontWeight: 700,
              color: "#fdba74",
            }}
          >
            P
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: "28px", fontWeight: 700, letterSpacing: "0.06em", color: "#ffffff" }}>
              PTERO-FLY
            </span>
            <span style={{ fontSize: "14px", letterSpacing: "0.18em", color: "#94a3b8" }}>
              MINECRAFT SERVER WORKSPACE
            </span>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "880px" }}>
          <div style={{ fontSize: "58px", fontWeight: 700, lineHeight: 1.12, color: "#ffffff" }}>
            Instant Pterodactyl control, rebuilt for speed.
          </div>
          <div style={{ fontSize: "24px", lineHeight: 1.45, color: "#cbd5e1" }}>
            Live WebSocket console, real-time telemetry, files with chmod &amp; URL pull, Modrinth / Hangar / CurseForge
            plugins, automated schedule backups with % rings, MySQL databases, and account SSH/2FA keys.
          </div>
        </div>

        <div style={{ display: "flex", gap: "14px" }}>
          {["WebSocket Console", "Plugins (3 Sources)", "Scheduled Backups %", "Account & SSH Keys"].map(
            (chip) => (
              <div
                key={chip}
                style={{
                  padding: "10px 18px",
                  borderRadius: "999px",
                  backgroundColor: "#111420",
                  border: "1px solid #2b3248",
                  color: "#fdba74",
                  fontSize: "16px",
                  fontWeight: 600,
                }}
              >
                {chip}
              </div>
            )
          )}
        </div>
      </div>
    ),
    size
  );
}
