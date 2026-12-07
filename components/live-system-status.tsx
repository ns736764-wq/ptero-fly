"use client";

import { useEffect, useState } from "react";
import type { Server } from "@/lib/hosting";
import { type TelemetrySample } from "./telemetry-charts";
import {
  SystemStatusPanel,
  type AllocationItem,
  type ServerMeta,
  type ServerUsage,
  type StartupData,
} from "./workspace-views";

type LiveApiResponse = {
  state: string;
  cpu: number;
  memoryBytes: number;
  diskBytes: number;
  rxBytes: number;
  txBytes: number;
  uptime: number;
  latencyMs: number | null;
  timestamp: string;
};

export function LiveSystemStatus({
  serverId,
  server,
  meta,
  usage: initialUsage,
  apiLatencyMs: initialLatency,
  startup,
  allocations,
  samples: initialSamples,
  isPreview = false,
}: {
  serverId?: string;
  server?: Server;
  meta?: ServerMeta | null;
  usage?: ServerUsage | null;
  apiLatencyMs?: number | null;
  startup?: StartupData | null;
  allocations?: AllocationItem[] | null;
  samples?: TelemetrySample[];
  isPreview?: boolean;
}) {
  const [usage, setUsage] = useState<ServerUsage | null | undefined>(initialUsage);
  const [latencyMs, setLatencyMs] = useState<number | null | undefined>(initialLatency);
  const [samples, setSamples] = useState<TelemetrySample[] | undefined>(initialSamples);

  const hasToken = Boolean(server?.token);

  useEffect(() => {
    if (isPreview || !serverId || !hasToken) return;

    const timer = window.setInterval(async () => {
      if (document.hidden) return;
      try {
        const res = await fetch(`/api/servers/${encodeURIComponent(serverId)}/resources`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as LiveApiResponse;
        setUsage({
          attributes: {
            current_state: data.state,
            resources: {
              cpu_absolute: data.cpu,
              memory_bytes: data.memoryBytes,
              disk_bytes: data.diskBytes,
              network_rx_bytes: data.rxBytes,
              network_tx_bytes: data.txBytes,
              uptime: data.uptime,
            },
          },
        });
        if (typeof data.latencyMs === "number") {
          setLatencyMs(data.latencyMs);
        }
        setSamples((prev) => [
          ...(prev || []).slice(-23),
          {
            time: data.timestamp,
            cpu: Number(data.cpu.toFixed(2)),
            memoryMiB: Number((data.memoryBytes / 1048576).toFixed(1)),
            rxKiB: Number((data.rxBytes / 1024).toFixed(1)),
            txKiB: Number((data.txBytes / 1024).toFixed(1)),
          },
        ]);
      } catch {
        // Ignore transient polling failures
      }
    }, 5000);

    return () => window.clearInterval(timer);
  }, [hasToken, isPreview, serverId]);

  return (
    <SystemStatusPanel
      server={server}
      meta={meta}
      usage={usage}
      apiLatencyMs={latencyMs}
      startup={startup}
      allocations={allocations}
      samples={samples}
      isPreview={isPreview}
    />
  );
}
