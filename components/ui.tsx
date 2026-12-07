import type { ButtonHTMLAttributes, ReactNode } from "react";

type ButtonVariant = "default" | "primary" | "teal" | "emerald" | "amber" | "danger" | "ghost";
type ButtonSize = "sm" | "md";

export function Button({
  children,
  className = "",
  variant = "default",
  size = "md",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  const sizes: Record<ButtonSize, string> = {
    sm: "h-8 px-3 text-xs",
    md: "h-9 px-3.5 text-sm",
  };
  const styles: Record<ButtonVariant, string> = {
    default: "border border-[#272d40] bg-[#131722]/90 text-slate-200 hover:border-slate-500/70 hover:bg-[#1a2030] hover:text-white",
    primary: "border border-violet-500/45 bg-violet-600 text-white shadow-sm shadow-violet-950/50 hover:bg-violet-500",
    teal: "border border-[#c26327]/55 bg-[#b4531a] text-white shadow-sm shadow-orange-950/40 hover:bg-[#c86224]",
    emerald: "border border-emerald-500/40 bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400",
    amber: "border border-amber-500/40 bg-amber-500 text-slate-950 font-semibold hover:bg-amber-400",
    danger: "border border-rose-500/40 bg-rose-500 text-white font-semibold hover:bg-rose-400",
    ghost: "border border-transparent bg-transparent text-slate-300 hover:border-[#272d40] hover:bg-white/[0.04] hover:text-white",
  };

  return (
    <button
      className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07080d] disabled:cursor-not-allowed disabled:opacity-40 ${sizes[size]} ${styles[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export type BadgeTone = "neutral" | "purple" | "teal" | "green" | "amber" | "red";

export function Badge({
  children,
  tone = "neutral",
  className = "",
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  const styles: Record<BadgeTone, string> = {
    neutral: "border-[#2a3044] bg-[#161b28]/90 text-slate-300",
    purple: "border-violet-500/35 bg-violet-500/15 text-violet-200",
    teal: "border-orange-500/30 bg-orange-500/12 text-orange-200",
    green: "border-emerald-500/35 bg-emerald-500/15 text-emerald-300",
    amber: "border-amber-500/35 bg-amber-500/15 text-amber-300",
    red: "border-rose-500/35 bg-rose-500/15 text-rose-300",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-tight ${styles[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function Panel({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-[#23283b] bg-[#0e111a]/88 p-5 shadow-xl shadow-black/30 backdrop-blur-md ${className}`}
    >
      {children}
    </section>
  );
}

export function MetricCard({
  label,
  value,
  sublabel,
  percent,
  tone = "teal",
  icon,
}: {
  label: string;
  value: string;
  sublabel?: string;
  percent?: number | null;
  tone?: "purple" | "teal" | "green" | "amber" | "red" | "neutral";
  icon: ReactNode;
}) {
  const barColors = {
    purple: "bg-violet-500",
    teal: "bg-teal-400",
    green: "bg-emerald-400",
    amber: "bg-amber-400",
    red: "bg-rose-500",
    neutral: "bg-slate-500",
  };
  const iconBg = {
    purple: "bg-violet-500/15 text-violet-300 border-violet-500/25",
    teal: "bg-teal-500/15 text-teal-300 border-teal-500/25",
    green: "bg-emerald-500/15 text-emerald-300 border-emerald-500/25",
    amber: "bg-amber-500/15 text-amber-300 border-amber-500/25",
    red: "bg-rose-500/15 text-rose-300 border-rose-500/25",
    neutral: "bg-slate-800 text-slate-300 border-slate-700",
  };
  const clamped = typeof percent === "number" && Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : null;

  return (
    <div className="flex flex-col justify-between rounded-xl border border-[#23283b] bg-[#0e111a]/90 p-3.5 shadow-md shadow-black/25 backdrop-blur-md">
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">{label}</p>
          <p className="mt-1 truncate text-lg font-semibold tracking-tight text-white tabular-nums">{value}</p>
        </div>
        <span className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${iconBg[tone]}`}>
          {icon}
        </span>
      </div>

      <div className="mt-2.5">
        {clamped !== null && (
          <div className="mb-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90" aria-hidden="true">
            <div
              className={`h-full rounded-full transition-all duration-300 ${barColors[tone]}`}
              style={{ width: `${clamped}%` }}
            />
          </div>
        )}
        <p className="truncate text-[11px] text-slate-400 tabular-nums">{sublabel || "Provider telemetry"}</p>
      </div>
    </div>
  );
}
