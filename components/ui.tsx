import type { ButtonHTMLAttributes, ReactNode } from "react";

export function Button({ children, className = "", variant = "default", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode; variant?: "default" | "ghost" | "danger" }) {
  const styles = variant === "default" ? "bg-electric text-white hover:bg-[#ad8aff]" : variant === "danger" ? "bg-red-500/10 text-red-300 border border-red-400/20 hover:bg-red-500/20" : "bg-white/[.04] text-zinc-300 border border-white/10 hover:bg-white/[.08]";
  return <button className={`inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-35 ${styles} ${className}`} {...props}>{children}</button>;
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "purple" | "green" | "amber" }) {
  const styles = { neutral: "border-white/10 bg-white/5 text-zinc-400", purple: "border-electric/20 bg-electric/10 text-[#bea7ff]", green: "border-emerald-400/20 bg-emerald-400/10 text-emerald-300", amber: "border-amber-400/20 bg-amber-400/10 text-amber-300" }[tone];
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] font-medium ${styles}`}>{children}</span>;
}

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-white/[.08] bg-panel/90 ${className}`}>{children}</section>;
}
