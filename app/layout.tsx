import type { Metadata } from "next";
import { IBM_Plex_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://ptero-fly.vercel.app"),
  title: "Ptero-fly — Minecraft Server Control",
  description:
    "High-speed Pterodactyl Minecraft server control workspace with live WebSocket console, telemetry, files, Modrinth/Hangar/CurseForge plugins, schedules, databases, and backups.",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`dark ${ibmPlexSans.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-[#08090e] font-sans text-slate-100 antialiased bg-tactical-grid">
        {children}
      </body>
    </html>
  );
}
