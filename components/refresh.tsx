"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Pause, Play, RefreshCw } from "lucide-react";
import { Button } from "./ui";

export function Refresh() {
  const router = useRouter();
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      if (!document.hidden) {
        startTransition(() => router.refresh());
      }
    }, 20000);
    return () => clearInterval(timer);
  }, [autoRefresh, router]);

  function handleManualRefresh() {
    startTransition(() => router.refresh());
  }

  return (
    <div className="inline-flex items-center gap-1.5">
      <Button
        type="button"
        variant="default"
        size="sm"
        onClick={() => setAutoRefresh((prev) => !prev)}
        aria-pressed={autoRefresh}
        aria-label={autoRefresh ? "Pause 20 second auto-refresh" : "Resume 20 second auto-refresh"}
        title={autoRefresh ? "Auto-refreshing every 20s (click to pause)" : "Auto-refresh paused (click to resume)"}
      >
        {autoRefresh ? (
          <>
            <span className="h-2 w-2 rounded-full bg-emerald-400 motion-safe:animate-pulse" aria-hidden="true" />
            <span>Live · 20s</span>
            <Pause className="h-3 w-3 text-slate-400" aria-hidden="true" />
          </>
        ) : (
          <>
            <span className="h-2 w-2 rounded-full bg-slate-500" aria-hidden="true" />
            <span>Paused</span>
            <Play className="h-3 w-3 text-slate-400" aria-hidden="true" />
          </>
        )}
      </Button>
      <Button
        type="button"
        variant="default"
        size="sm"
        onClick={handleManualRefresh}
        disabled={isPending}
        aria-label="Refresh server telemetry now"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${isPending ? "motion-safe:animate-spin text-violet-300" : "text-slate-300"}`} aria-hidden="true" />
        <span>{isPending ? "Syncing" : "Refresh"}</span>
      </Button>
    </div>
  );
}
