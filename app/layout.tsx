import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ptero-fly — Minecraft Server Control",
  description: "Authenticated Pterodactyl Minecraft hosting workspace with live telemetry, console, files, plugins, and backups.",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#08090e] text-slate-100 antialiased bg-tactical-grid">
        {children}
      </body>
    </html>
  );
}
