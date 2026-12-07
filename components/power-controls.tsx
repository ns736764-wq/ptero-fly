"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { Play, RotateCw, Square } from "lucide-react";
import { operate } from "@/app/actions";
import { Button } from "./ui";

export type PowerSignal = "start" | "restart" | "stop";

function PowerButtons({
  serverId,
  allowed,
  currentState,
  isPreview = false,
}: {
  serverId: string;
  allowed: PowerSignal[];
  currentState?: string;
  isPreview?: boolean;
}) {
  const { pending } = useFormStatus();
  const [confirmStop, setConfirmStop] = useState(false);

  const normalized = (currentState || "").toLowerCase();
  const isRunning = normalized === "running";
  const isOffline = normalized === "offline";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={serverId} />

      {allowed.includes("start") && (
        <Button
          type={isPreview ? "button" : "submit"}
          name="action"
          value="start"
          variant="emerald"
          size="sm"
          className="h-9 rounded-full px-4"
          disabled={pending || isRunning || isPreview}
          title={isPreview ? "Preview only" : isRunning ? "Server is already online" : "Start server"}
          aria-label="Start server"
        >
          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
          <span className="hidden sm:inline">Start</span>
        </Button>
      )}

      {allowed.includes("restart") && (
        <Button
          type={isPreview ? "button" : "submit"}
          name="action"
          value="restart"
          variant="amber"
          size="sm"
          className="h-9 rounded-full px-4"
          disabled={pending || isPreview}
          title={isPreview ? "Preview only" : "Restart server"}
          aria-label="Restart server"
        >
          <RotateCw className={`h-3.5 w-3.5 ${pending ? "motion-safe:animate-spin" : ""}`} aria-hidden="true" />
          <span className="hidden sm:inline">Restart</span>
        </Button>
      )}

      {allowed.includes("stop") && !confirmStop && (
        <Button
          type="button"
          variant="danger"
          size="sm"
          className="h-9 rounded-full px-4"
          disabled={pending || isOffline || isPreview}
          onClick={() => setConfirmStop(true)}
          title={isPreview ? "Preview only" : isOffline ? "Server is already offline" : "Stop server"}
          aria-label="Stop server"
        >
          <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
          <span className="hidden sm:inline">Stop</span>
        </Button>
      )}

      {allowed.includes("stop") && confirmStop && (
        <div className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/45 bg-rose-950/60 px-2.5 py-1">
          <span className="text-xs font-medium text-rose-200">Stop server?</span>
          <Button type="submit" name="action" value="stop" variant="danger" size="sm" className="h-7 rounded-full px-3" disabled={pending}>
            Confirm
          </Button>
          <Button type="button" variant="ghost" size="sm" className="h-7 rounded-full px-2.5" disabled={pending} onClick={() => setConfirmStop(false)}>
            Cancel
          </Button>
        </div>
      )}
    </div>
  );
}

export function PowerControls({
  serverId,
  allowed,
  currentState,
  isPreview = false,
}: {
  serverId: string;
  allowed: PowerSignal[];
  currentState?: string;
  isPreview?: boolean;
}) {
  if (allowed.length === 0) return null;

  if (isPreview) {
    return <PowerButtons serverId={serverId} allowed={allowed} currentState={currentState} isPreview />;
  }

  return (
    <form action={operate}>
      <PowerButtons serverId={serverId} allowed={allowed} currentState={currentState} />
    </form>
  );
}
