"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Clock,
  Cpu,
  ExternalLink,
  Fingerprint,
  Globe,
  HardDrive,
  MemoryStick,
  Pause,
  Play,
  RefreshCw,
  Send,
} from "lucide-react";
import dynamic from "next/dynamic";
import { operate } from "@/app/actions";
import { CopyButton } from "./copy-button";
import { PowerControls, type PowerSignal } from "./power-controls";
import type { TelemetrySample } from "./telemetry-charts";
import { Badge, Button, Panel, type BadgeTone } from "./ui";

const TelemetryCharts = dynamic(() => import("./telemetry-charts").then((m) => m.TelemetryCharts), {
  ssr: false,
});

type LiveApiResponse = {
  state: string;
  cpu: number;
  memoryBytes: number;
  diskBytes: number;
  rxBytes: number;
  txBytes: number;
  uptime: number;
  logs: string[] | null;
  timestamp: string;
};

function fmtGiB(bytes: number) {
  return `${(bytes / 1073741824).toFixed(2)} GiB`;
}

function fmtNet(bytes: number) {
  if (bytes >= 1073741824) return `${(bytes / 1073741824).toFixed(2)} GiB`;
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MiB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(2)} KiB`;
  return `${bytes} Bytes`;
}

function fmtUptime(ms: number) {
  if (ms <= 0) return "Offline";
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  return `${minutes}m ${seconds}s`;
}

function mapStateBadge(state: string): { label: string; tone: BadgeTone } {
  const s = state.toLowerCase();
  if (s === "running") return { label: "Online", tone: "green" };
  if (s === "starting") return { label: "Starting", tone: "amber" };
  if (s === "stopping") return { label: "Stopping", tone: "amber" };
  if (s === "offline") return { label: "Offline", tone: "red" };
  return { label: "Unknown", tone: "neutral" };
}

function SideStatTile({
  icon,
  label,
  value,
  subvalue,
  percent,
  action,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  subvalue?: string;
  percent?: number | null;
  action?: React.ReactNode;
}) {
  const clamped = typeof percent === "number" && Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : null;

  return (
    <div className="rounded-xl border border-[#23283b] bg-[#0e111a]/90 p-3.5 shadow-md shadow-black/25 backdrop-blur-md">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#272d40] bg-[#141926] text-slate-300">
            {icon}
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">{label}</p>
            <p className="truncate font-mono text-sm font-semibold text-white tabular-nums">
              {value}
              {subvalue && <span className="ml-1 text-xs font-normal text-slate-400">/ {subvalue}</span>}
            </p>
          </div>
        </div>
        {action}
      </div>
      {clamped !== null && (
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90" aria-hidden="true">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              clamped > 85 ? "bg-rose-500" : clamped > 65 ? "bg-amber-400" : "bg-orange-400"
            }`}
            style={{ width: `${clamped}%` }}
          />
        </div>
      )}
    </div>
  );
}

export function TerminalConsole({
  serverId,
  identifier,
  serverName,
  address,
  stateLabel: initialStateLabel,
  stateTone: initialStateTone,
  rawState: initialRawState,
  uptimeLabel: initialUptimeLabel,
  cpuValue: initialCpuValue,
  cpuLimitNum,
  cpuLimitLabel,
  cpuPercent: initialCpuPercent,
  memoryValue: initialMemoryValue,
  memoryLimitMiB,
  memoryLimitLabel,
  memoryPercent: initialMemoryPercent,
  diskValue: initialDiskValue,
  diskLimitMiB,
  diskLimitLabel,
  diskPercent: initialDiskPercent,
  networkRx: initialNetworkRx,
  networkTx: initialNetworkTx,
  samples: initialSamples,
  powerAllowed,
  canSendCommand,
  hasToken = true,
  providerUrl,
  logLines: initialLogLines,
  isPreview = false,
}: {
  serverId: string;
  identifier: string;
  serverName: string;
  address?: string;
  stateLabel: string;
  stateTone: BadgeTone;
  rawState?: string;
  uptimeLabel: string;
  cpuValue: string;
  cpuLimitNum?: number;
  cpuLimitLabel?: string;
  cpuPercent?: number | null;
  memoryValue: string;
  memoryLimitMiB?: number;
  memoryLimitLabel?: string;
  memoryPercent?: number | null;
  diskValue: string;
  diskLimitMiB?: number;
  diskLimitLabel?: string;
  diskPercent?: number | null;
  networkRx: string;
  networkTx: string;
  samples: TelemetrySample[];
  powerAllowed: PowerSignal[];
  canSendCommand: boolean;
  hasToken?: boolean;
  providerUrl: string;
  logLines: string[];
  isPreview?: boolean;
}) {
  const [commandInput, setCommandInput] = useState("");
  const [autoPoll, setAutoPoll] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [stateLabel, setStateLabel] = useState(initialStateLabel);
  const [stateTone, setStateTone] = useState<BadgeTone>(initialStateTone);
  const [rawState, setRawState] = useState(initialRawState);
  const [uptimeLabel, setUptimeLabel] = useState(initialUptimeLabel);
  const [cpuValue, setCpuValue] = useState(initialCpuValue);
  const [cpuPercent, setCpuPercent] = useState(initialCpuPercent);
  const [memoryValue, setMemoryValue] = useState(initialMemoryValue);
  const [memoryPercent, setMemoryPercent] = useState(initialMemoryPercent);
  const [diskValue, setDiskValue] = useState(initialDiskValue);
  const [diskPercent, setDiskPercent] = useState(initialDiskPercent);
  const [networkRx, setNetworkRx] = useState(initialNetworkRx);
  const [networkTx, setNetworkTx] = useState(initialNetworkTx);
  const [samples, setSamples] = useState<TelemetrySample[]>(initialSamples);
  const [logs, setLogs] = useState<string[]>(initialLogLines);

  const logScrollRef = useRef<HTMLDivElement | null>(null);

  const fetchLive = useCallback(async () => {
    if (isPreview || !hasToken) return;
    setSyncing(true);
    try {
      const res = await fetch(`/api/servers/${encodeURIComponent(serverId)}/resources?logs=1`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as LiveApiResponse;
      const badge = mapStateBadge(data.state);
      setStateLabel(badge.label);
      setStateTone(badge.tone);
      setRawState(data.state);
      setUptimeLabel(fmtUptime(data.uptime));
      setCpuValue(`${data.cpu.toFixed(2)}%`);
      setCpuPercent(cpuLimitNum && cpuLimitNum > 0 ? (data.cpu / cpuLimitNum) * 100 : data.cpu);
      setMemoryValue(fmtGiB(data.memoryBytes));
      setMemoryPercent(
        memoryLimitMiB && memoryLimitMiB > 0 ? (data.memoryBytes / (memoryLimitMiB * 1048576)) * 100 : null
      );
      setDiskValue(fmtGiB(data.diskBytes));
      setDiskPercent(
        diskLimitMiB && diskLimitMiB > 0 ? (data.diskBytes / (diskLimitMiB * 1048576)) * 100 : null
      );
      setNetworkRx(fmtNet(data.rxBytes));
      setNetworkTx(fmtNet(data.txBytes));

      setSamples((prev) => [
        ...prev.slice(-23),
        {
          time: data.timestamp,
          cpu: Number(data.cpu.toFixed(2)),
          memoryMiB: Number((data.memoryBytes / 1048576).toFixed(1)),
          rxKiB: Number((data.rxBytes / 1024).toFixed(1)),
          txKiB: Number((data.txBytes / 1024).toFixed(1)),
        },
      ]);

      if (Array.isArray(data.logs) && data.logs.length > 0) {
        setLogs(data.logs);
      }
    } catch {
      // Ignore transient polling errors
    } finally {
      setSyncing(false);
    }
  }, [cpuLimitNum, diskLimitMiB, hasToken, isPreview, memoryLimitMiB, serverId]);

  useEffect(() => {
    if (isPreview || !hasToken || !autoPoll) return;
    const id = window.setInterval(() => {
      if (!document.hidden) void fetchLive();
    }, 5000);
    return () => window.clearInterval(id);
  }, [autoPoll, fetchLive, hasToken, isPreview]);

  useEffect(() => {
    if (logScrollRef.current) {
      logScrollRef.current.scrollTop = logScrollRef.current.scrollHeight;
    }
  }, [logs]);

  function handlePreviewSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = commandInput.trim();
    if (!trimmed) return;
    setLogs((prev) => [
      ...prev,
      `> ${trimmed}`,
      `[Sky-Panel Preview]: Dispatched "${trimmed}" (connect a live Pterodactyl key to run on your server).`,
    ]);
    setCommandInput("");
  }

  const quickCommands = ["list", "tps", "save-all", "whitelist list"];

  return (
    <div className="space-y-4">
      {/* Top Server ID & Power Strip */}
      <Panel className="p-4 sm:p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-2 rounded-xl border border-[#272d40] bg-[#0a0d14] px-3 py-2">
              <Fingerprint className="h-4 w-4 text-orange-400" aria-hidden="true" />
              <div>
                <span className="block text-[10px] uppercase tracking-wider text-slate-400">Server ID</span>
                <span className="font-mono text-xs font-semibold text-white">{identifier}</span>
              </div>
            </div>

            <div>
              <div className="flex items-center gap-2">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    stateTone === "green"
                      ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
                      : stateTone === "amber"
                      ? "bg-amber-400"
                      : stateTone === "red"
                      ? "bg-rose-500"
                      : "bg-slate-500"
                  }`}
                  aria-hidden="true"
                />
                <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">{serverName}</h1>
                <Badge tone={stateTone}>{stateLabel}</Badge>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!isPreview && hasToken && (
              <div className="inline-flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  onClick={() => setAutoPoll((p) => !p)}
                  aria-pressed={autoPoll}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      autoPoll ? "bg-emerald-400 motion-safe:animate-pulse" : "bg-slate-500"
                    }`}
                    aria-hidden="true"
                  />
                  <span>{autoPoll ? "Live · 5s" : "Paused"}</span>
                  {autoPoll ? <Pause className="h-3 w-3" aria-hidden="true" /> : <Play className="h-3 w-3" aria-hidden="true" />}
                </Button>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  disabled={syncing}
                  onClick={() => void fetchLive()}
                  aria-label="Sync server telemetry now"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "motion-safe:animate-spin text-orange-300" : ""}`} aria-hidden="true" />
                  <span>{syncing ? "Syncing" : "Sync"}</span>
                </Button>
              </div>
            )}
            <PowerControls
              serverId={serverId}
              allowed={powerAllowed}
              currentState={rawState}
              isPreview={isPreview}
            />
          </div>
        </div>
      </Panel>

      {/* Main Split: Terminal + Side Telemetry Tiles */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="flex flex-col overflow-hidden rounded-2xl border border-[#23283b] bg-[#07090f]/95 shadow-xl shadow-black/40 backdrop-blur-md xl:col-span-9">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d2233] bg-[#0b0e17] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" aria-hidden="true" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" aria-hidden="true" />
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" aria-hidden="true" />
              <span className="ml-2 font-mono text-xs text-slate-400">container@pterodactyl ~ /logs/latest.log</span>
            </div>

            <a
              href={providerUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-orange-300 hover:text-orange-200"
            >
              <span>Live WebSocket Stream</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>

          <div
            ref={logScrollRef}
            className="min-h-[340px] max-h-[420px] flex-1 overflow-y-auto p-4 font-mono text-xs leading-6 text-slate-200 scrollbar sm:min-h-[380px] xl:max-h-[640px]"
          >
            {logs.map((line, i) => {
              const isPrompt = line.startsWith(">");
              const isWarn = /warn|error|exception/i.test(line);
              const isInfo = /\[.*INFO\]:|\[Sky-Panel/i.test(line);
              return (
                <div
                  key={`${i}-${line.slice(0, 12)}`}
                  className={
                    isPrompt
                      ? "text-orange-300"
                      : isWarn
                      ? "text-amber-300"
                      : isInfo
                      ? "text-slate-200"
                      : "text-slate-400"
                  }
                >
                  {line}
                </div>
              );
            })}
          </div>

          {canSendCommand ? (
            <div className="border-t border-[#1d2233] bg-[#0b0e17] p-3">
              <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-500">Quick fill:</span>
                {quickCommands.map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    onClick={() => setCommandInput(cmd)}
                    className="cursor-pointer rounded-md border border-[#23283b] bg-[#121623] px-2 py-0.5 font-mono text-[11px] text-slate-300 transition-colors hover:border-orange-500/45 hover:text-white"
                  >
                    {cmd}
                  </button>
                ))}
              </div>

              <form
                action={isPreview ? undefined : operate}
                onSubmit={isPreview ? handlePreviewSubmit : undefined}
                className="flex flex-col gap-2 sm:flex-row"
              >
                <input type="hidden" name="id" value={serverId} />
                <input type="hidden" name="returnTab" value="terminal" />
                <div className="flex flex-1 items-center rounded-xl border border-[#272d40] bg-[#06080d] px-3 focus-within:border-orange-500 focus-within:ring-2 focus-within:ring-orange-500/25">
                  <span className="mr-2 font-mono text-sm font-semibold text-orange-400" aria-hidden="true">
                    &raquo;
                  </span>
                  <input
                    name="command"
                    required
                    maxLength={512}
                    value={commandInput}
                    onChange={(e) => setCommandInput(e.target.value)}
                    placeholder="Type a command..."
                    aria-label="Minecraft console command"
                    className="h-10 w-full bg-transparent font-mono text-sm text-white placeholder:text-slate-500 focus:outline-none"
                  />
                </div>
                <Button type="submit" name="action" value="command" variant="teal" className="h-10 px-4">
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Send</span>
                </Button>
              </form>
            </div>
          ) : (
            <div className="border-t border-[#1d2233] bg-[#0b0e17] px-4 py-3 text-xs text-slate-400">
              Read-only viewer mode — ask a server owner for Operator access to send console commands.
            </div>
          )}
        </div>

        {/* Right Telemetry Stack */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:col-span-3 xl:grid-cols-1">
          <SideStatTile
            icon={<Globe className="h-4 w-4 text-orange-300" aria-hidden="true" />}
            label="Address"
            value={address || "Unavailable"}
            action={address ? <CopyButton value={address} label="server join address" compact /> : null}
          />
          <SideStatTile
            icon={<Clock className="h-4 w-4 text-violet-300" aria-hidden="true" />}
            label="Uptime"
            value={uptimeLabel}
          />
          <SideStatTile
            icon={<Cpu className="h-4 w-4 text-orange-300" aria-hidden="true" />}
            label="CPU Load"
            value={cpuValue}
            subvalue={cpuLimitLabel}
            percent={cpuPercent}
          />
          <SideStatTile
            icon={<MemoryStick className="h-4 w-4 text-violet-300" aria-hidden="true" />}
            label="Memory"
            value={memoryValue}
            subvalue={memoryLimitLabel}
            percent={memoryPercent}
          />
          <SideStatTile
            icon={<HardDrive className="h-4 w-4 text-sky-300" aria-hidden="true" />}
            label="Disk"
            value={diskValue}
            subvalue={diskLimitLabel}
            percent={diskPercent}
          />
          <div className="grid grid-cols-2 gap-2.5 sm:col-span-2 xl:col-span-1">
            <SideStatTile
              icon={<ArrowDownToLine className="h-4 w-4 text-emerald-300" aria-hidden="true" />}
              label="Inbound"
              value={networkRx}
            />
            <SideStatTile
              icon={<ArrowUpFromLine className="h-4 w-4 text-amber-300" aria-hidden="true" />}
              label="Outbound"
              value={networkTx}
            />
          </div>
        </div>
      </div>

      {/* Bottom 3-Column Live Charts */}
      <TelemetryCharts
        samples={samples}
        cpuLimit={cpuLimitNum}
        memoryLimitMiB={memoryLimitMiB}
        currentCpu={cpuValue}
        currentMemoryLabel={memoryValue}
        currentNetworkLabel={networkRx}
      />
    </div>
  );
}
