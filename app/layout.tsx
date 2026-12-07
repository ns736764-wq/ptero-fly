import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ptero-fly — Server control",
  description: "A secure shared control panel for one Minecraft server.",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body className="font-sans antialiased">{children}</body></html>;
}
