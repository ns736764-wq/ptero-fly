import type { ProviderItem, ScheduleItem } from "./workspace-views";

export type ProgressRingTone = "green" | "orange" | "amber" | "red" | "neutral";

const toneStroke: Record<ProgressRingTone, { stroke: string; text: string; glow: string }> = {
  green: { stroke: "#34d399", text: "text-emerald-300", glow: "drop-shadow-[0_0_6px_rgba(52,211,153,0.35)]" },
  orange: { stroke: "#fb923c", text: "text-orange-300", glow: "drop-shadow-[0_0_8px_rgba(251,146,60,0.45)]" },
  amber: { stroke: "#fbbf24", text: "text-amber-300", glow: "drop-shadow-[0_0_6px_rgba(251,191,36,0.35)]" },
  red: { stroke: "#fb7185", text: "text-rose-300", glow: "drop-shadow-[0_0_6px_rgba(251,113,133,0.35)]" },
  neutral: { stroke: "#64748b", text: "text-slate-300", glow: "" },
};

/**
 * Accessible circular SVG progress ring displaying completion percentage.
 */
export function BackupProgressCircle({
  percent,
  size = 46,
  strokeWidth = 4,
  tone = "orange",
  label,
  pulse = false,
}: {
  percent: number;
  size?: number;
  strokeWidth?: number;
  tone?: ProgressRingTone;
  label: string;
  pulse?: boolean;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  const palette = toneStroke[tone];
  const centerFontClass = size >= 64 ? "text-sm" : size >= 48 ? "text-[11px]" : "text-[10px]";

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped}
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#1f2436"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={palette.stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={`transition-[stroke-dashoffset] duration-500 ease-out ${palette.glow} ${pulse ? "animate-pulse" : ""}`}
        />
      </svg>
      <span className={`absolute font-mono font-semibold tabular-nums ${centerFontClass} ${palette.text}`}>
        {clamped}%
      </span>
    </div>
  );
}

export type BackupOrigin = {
  isScheduled: boolean;
  scheduleName?: string;
};

/**
 * Determine whether a backup was triggered automatically by a server schedule.
 */
export function detectScheduledBackup(
  item: ProviderItem,
  schedules: ScheduleItem[] | null | undefined
): BackupOrigin {
  const name = (item.attributes.name || "").trim();
  const createdMs = Date.parse(String(item.attributes.created_at || item.attributes.completed_at || ""));

  const backupSchedules = (schedules || []).filter((s) =>
    s.attributes.relationships?.tasks?.data?.some((t) => t.attributes.action === "backup")
  );

  for (const sched of backupSchedules) {
    const schedName = sched.attributes.name.trim();
    if (schedName && name.toLowerCase().includes(schedName.toLowerCase())) {
      return { isScheduled: true, scheduleName: schedName };
    }
    const lastRunMs = Date.parse(String(sched.attributes.last_run_at || ""));
    if (!Number.isNaN(createdMs) && !Number.isNaN(lastRunMs) && Math.abs(createdMs - lastRunMs) <= 5 * 60 * 1000) {
      return { isScheduled: true, scheduleName: schedName || "Schedule" };
    }
  }

  // Pterodactyl's scheduled backup task defaults to `Backup at YYYY-MM-DD HH:MM:SS` when payload is empty.
  if (
    /^backup at \d{4}-\d{2}-\d{2}/i.test(name) ||
    /\b(auto|automatic|scheduled|schedule|daily|weekly|hourly)\b/i.test(name)
  ) {
    return { isScheduled: true, scheduleName: backupSchedules[0]?.attributes.name };
  }

  return { isScheduled: false };
}

/**
 * Compute completion percentage (0..100) and ring tone for an individual backup.
 */
export function computeBackupProgress(
  item: ProviderItem,
  nowMs: number,
  referenceBytes: number
): { percent: number; tone: ProgressRingTone; status: "done" | "running" | "failed"; elapsedSec: number } {
  const a = item.attributes;
  if (a.completed_at) {
    return a.is_successful
      ? { percent: 100, tone: "green", status: "done", elapsedSec: 0 }
      : { percent: 0, tone: "red", status: "failed", elapsedSec: 0 };
  }

  const createdMs = Date.parse(String(a.created_at || "")) || nowMs;
  const elapsedSec = Math.max(1, Math.round((nowMs - createdMs) / 1000));
  const safeRefBytes = Math.max(referenceBytes, 64 * 1024 * 1024);

  if (typeof a.bytes === "number" && a.bytes > 0) {
    const ratioPct = Math.round((a.bytes / safeRefBytes) * 100);
    return {
      percent: Math.max(5, Math.min(99, ratioPct)),
      tone: "orange",
      status: "running",
      elapsedSec,
    };
  }

  // Estimate progress smoothly from elapsed seconds vs expected archive duration (~20 MiB/s) capped at 95% until Wings finalizes.
  const estSeconds = Math.max(18, Math.min(180, safeRefBytes / (20 * 1024 * 1024)));
  const curvePct = Math.round(5 + 90 * (1 - Math.exp(-elapsedSec / estSeconds)));
  return {
    percent: Math.max(5, Math.min(95, curvePct)),
    tone: "orange",
    status: "running",
    elapsedSec,
  };
}

export function summarizeBackups(
  items: ProviderItem[] | null,
  schedules: ScheduleItem[] | null | undefined,
  nowMs: number,
  diskBytes: number | null | undefined,
  backupLimit: number | null | undefined
) {
  const list = items || [];
  const successfulBytes = list
    .filter((b) => Boolean(b.attributes.completed_at && b.attributes.is_successful && (b.attributes.bytes || 0) > 0))
    .map((b) => b.attributes.bytes || 0);
  const referenceBytes =
    successfulBytes[0] ?? (typeof diskBytes === "number" && diskBytes > 0 ? Math.round(diskBytes * 0.65) : 256 * 1024 * 1024);

  let successfulCount = 0;
  let failedCount = 0;
  let inProgressCount = 0;
  let scheduledCount = 0;
  let manualCount = 0;
  let totalBytes = 0;
  let activePercent = 0;
  let activeName: string | null = null;

  for (const item of list) {
    const a = item.attributes;
    if (typeof a.bytes === "number" && a.bytes > 0) totalBytes += a.bytes;
    const origin = detectScheduledBackup(item, schedules);
    if (origin.isScheduled) scheduledCount += 1;
    else manualCount += 1;

    if (!a.completed_at) {
      inProgressCount += 1;
      const prog = computeBackupProgress(item, nowMs, referenceBytes);
      if (activeName === null) {
        activeName = a.name;
        activePercent = prog.percent;
      }
    } else if (a.is_successful) {
      successfulCount += 1;
    } else {
      failedCount += 1;
    }
  }

  const totalCount = list.length;
  const overallPercent =
    inProgressCount > 0
      ? activePercent
      : totalCount > 0
        ? Math.round((successfulCount / totalCount) * 100)
        : 0;
  const quotaPercent =
    typeof backupLimit === "number" && backupLimit > 0
      ? Math.min(100, Math.round((totalCount / backupLimit) * 100))
      : null;

  return {
    referenceBytes,
    totalCount,
    successfulCount,
    failedCount,
    inProgressCount,
    scheduledCount,
    manualCount,
    totalBytes,
    overallPercent,
    activeName,
    quotaPercent,
  };
}
