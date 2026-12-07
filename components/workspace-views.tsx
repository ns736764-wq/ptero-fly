import Link from "next/link";
import {
  Activity,
  Archive,
  ArrowUpLeft,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Cpu,
  Database,
  ExternalLink,
  FileCode2,
  FileText,
  Folder,
  Globe,
  HardDrive,
  KeyRound,
  MemoryStick,
  Network,
  Package,
  Plus,
  PlusCircle,
  Server as ServerIcon,
  ServerCog,
  Settings,
  Shield,
  Sliders,
  Terminal,
  Trash2,
  Users,
} from "lucide-react";
import { disconnectServer, operate } from "@/app/actions";
import type { Server } from "@/lib/hosting";
import type { Role } from "@/lib/permissions";
import dynamic from "next/dynamic";
import { ConnectPanelForm } from "./connect-panel-form";
import { CopyButton } from "./copy-button";
import {
  BackupProgressCircle,
  computeBackupProgress,
  detectScheduledBackup,
  summarizeBackups,
} from "./backup-progress";
import type { TelemetrySample } from "./telemetry-charts";
import { Badge, Button, Panel, type BadgeTone } from "./ui";

const TelemetryCharts = dynamic(() => import("./telemetry-charts").then((m) => m.TelemetryCharts));

export type ProviderItem = {
  attributes: {
    uuid?: string;
    name: string;
    is_file?: boolean;
    created_at?: string | null;
    completed_at?: string | null;
    is_successful?: boolean;
    is_locked?: boolean;
    checksum?: string | null;
    ignored_files?: string[];
    bytes?: number;
    size?: number;
    modified_at?: string;
  };
};

export type DatabaseItem = {
  attributes: {
    id: string;
    host: {
      address: string;
      port: number;
    };
    name: string;
    username: string;
    connections_from: string;
    max_connections: number;
    relationships?: {
      password?: {
        attributes?: {
          password?: string;
        };
      };
    };
  };
};

export type ScheduleTaskItem = {
  attributes: {
    id: number;
    sequence_id: number;
    action: "command" | "power" | "backup" | string;
    payload: string;
    time_offset: number;
    is_queued?: boolean;
    continue_on_failure: boolean;
  };
};

export type AllocationItem = {
  attributes: {
    id: number;
    ip: string;
    ip_alias?: string | null;
    port: number;
    notes?: string | null;
    is_default: boolean;
  };
};

export type ScheduleItem = {
  attributes: {
    id: number;
    name: string;
    is_active: boolean;
    only_when_online?: boolean;
    last_run_at?: string | null;
    next_run_at?: string | null;
    cron: {
      minute: string;
      hour: string;
      day_of_month: string;
      month: string;
      day_of_week: string;
    };
    relationships?: {
      tasks?: {
        data?: ScheduleTaskItem[];
      };
    };
  };
};

export type StartupData = {
  meta?: {
    startup_command?: string;
    docker_image?: string;
    docker_images?: Record<string, string>;
  };
  data?: Array<{
    attributes: {
      name: string;
      description?: string;
      env_variable: string;
      server_value?: string;
      default_value?: string;
    };
  }>;
};

export type ActivityItem = {
  attributes: {
    event: string;
    ip?: string;
    timestamp: string;
    properties?: Record<string, unknown>;
    relationships?: {
      actor?: {
        attributes?: {
          username?: string;
          email?: string;
        };
      };
    };
  };
};

export type PteroAccountInfo = {
  id?: number;
  admin?: boolean;
  username: string;
  email: string;
  first_name?: string;
  last_name?: string;
  language?: string;
};

export type PteroSshKey = {
  attributes: {
    name: string;
    fingerprint: string;
    public_key: string;
    created_at?: string;
  };
};

export type PteroApiKey = {
  attributes: {
    identifier: string;
    description: string;
    allowed_ips?: string[];
    last_used_at?: string | null;
    created_at?: string;
  };
};

export type PteroPermissionGroup = {
  description?: string;
  keys: Record<string, string>;
};

export type SubuserItem = {
  attributes: {
    uuid: string;
    username: string;
    email: string;
    image?: string;
    "2fa_enabled"?: boolean;
    created_at?: string;
    permissions: string[];
  };
};

export type ServerMeta = {
  attributes?: {
    identifier?: string;
    uuid?: string;
    name?: string;
    description?: string;
    node?: string;
    invocation?: string;
    is_suspended?: boolean;
    is_installing?: boolean;
    sftp_details?: {
      ip?: string;
      port?: number;
    };
    limits?: {
      memory?: number;
      swap?: number;
      disk?: number;
      io?: number;
      cpu?: number;
      threads?: string | null;
      oom_disabled?: boolean;
    };
    feature_limits?: {
      databases?: number;
      allocations?: number;
      backups?: number;
    };
    relationships?: {
      allocations?: {
        data?: AllocationItem[];
      };
    };
  };
};

export type ServerUsage = {
  attributes?: {
    current_state?: string;
    resources?: {
      cpu_absolute?: number;
      memory_bytes?: number;
      disk_bytes?: number;
      network_rx_bytes?: number;
      network_tx_bytes?: number;
      uptime?: number;
    };
  };
};

export function formatGiB(bytes?: number) {
  return typeof bytes === "number" ? `${(bytes / 1073741824).toFixed(2)} GiB` : "Unavailable";
}

export function formatFileSize(bytes?: number) {
  if (typeof bytes !== "number") return null;
  if (bytes >= 1073741824) return `${(bytes / 1073741824).toFixed(2)} GiB`;
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MiB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(2)} KiB`;
  return `${bytes} Bytes`;
}

export function formatLimitGiB(mib?: number) {
  if (typeof mib !== "number") return "Unavailable";
  if (mib === 0) return "Unlimited";
  return mib >= 1024 ? `${(mib / 1024).toFixed(mib % 1024 === 0 ? 0 : 1)} GiB` : `${mib} MiB`;
}

export function formatUptime(ms?: number) {
  if (typeof ms !== "number" || ms <= 0) return "Offline";
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  return `${minutes}m ${seconds}s`;
}

export function stateBadge(state?: string, hasToken?: boolean): { label: string; tone: BadgeTone } {
  if (!hasToken) return { label: "Provider-only", tone: "neutral" };
  const s = (state || "").toLowerCase();
  if (s === "running") return { label: "Online", tone: "green" };
  if (s === "starting") return { label: "Starting", tone: "amber" };
  if (s === "stopping") return { label: "Stopping", tone: "amber" };
  if (s === "offline") return { label: "Offline", tone: "red" };
  return { label: "Unknown", tone: "neutral" };
}

type UrlBuilder = (page: string, folder?: string) => string | { query: Record<string, string> };

export type ServerSummaryRow = {
  id: string;
  role: Role;
  server: Server;
  state?: string;
  cpuText: string;
  cpuLimitText?: string;
  memText: string;
  memLimitText?: string;
  diskText: string;
  diskLimitText?: string;
  href: string | { query: Record<string, string> };
};

export function AddServerPanel({
  isPreview = false,
}: {
  userId?: string;
  userEmail?: string;
  isPreview?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      <Panel className="lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23283b] pb-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-orange-500/40 bg-orange-500/15 text-orange-300">
              <PlusCircle className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white">Connect Pterodactyl Panel</h1>
              <p className="text-xs text-slate-400">
                Enter your Pterodactyl Panel URL and Client API Key to automatically import all your Minecraft servers.
              </p>
            </div>
          </div>
          <Badge tone="teal">Client API</Badge>
        </div>

        <ConnectPanelForm isPreview={isPreview} />
      </Panel>

      <div className="space-y-4 lg:col-span-4">
        <Panel>
          <div className="flex items-center gap-2 border-b border-[#23283b] pb-3">
            <KeyRound className="h-4 w-4 text-orange-300" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-white">How to get your API Key</h2>
          </div>
          <ol className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-300">
            <li>
              <strong className="text-white">1. Open your panel:</strong> Log into your Pterodactyl host (for example{" "}
              <code className="font-mono text-orange-300">https://panel.heavycore.in</code>).
            </li>
            <li>
              <strong className="text-white">2. API Credentials:</strong> Click your Account icon in the top-right and open{" "}
              <em>API Credentials</em>.
            </li>
            <li>
              <strong className="text-white">3. Create Key:</strong> Give it a description (e.g. <em>Sky-Panel</em>), leave Allowed IPs blank, click <em>Create</em>, and paste the{" "}
              <code className="font-mono text-orange-300">ptlc_...</code> key here.
            </li>
          </ol>
        </Panel>
      </div>
    </div>
  );
}

export function SystemStatusPanel({
  server,
  hasToken: hasTokenProp,
  meta,
  usage,
  apiLatencyMs,
  startup,
  allocations,
  samples,
  isPreview = false,
}: {
  server?: Server;
  hasToken?: boolean;
  meta?: ServerMeta | null;
  usage?: ServerUsage | null;
  apiLatencyMs?: number | null;
  startup?: StartupData | null;
  allocations?: AllocationItem[] | null;
  samples?: TelemetrySample[];
  isPreview?: boolean;
}) {
  const limits = meta?.attributes?.limits;
  const features = meta?.attributes?.feature_limits;
  const stats = usage?.attributes?.resources;
  const hasServer = Boolean(server);
  const hasToken = hasTokenProp ?? Boolean(server?.token);
  const status = hasServer ? stateBadge(usage?.attributes?.current_state, hasToken) : { label: "Standby", tone: "amber" as BadgeTone };

  const sftpIp = meta?.attributes?.sftp_details?.ip;
  const sftpPort = meta?.attributes?.sftp_details?.port;
  const sftpEndpoint = sftpIp && sftpPort ? `${sftpIp}:${sftpPort}` : server?.sftp;
  const allocList = allocations || meta?.attributes?.relationships?.allocations?.data;

  const cpuUsed = typeof stats?.cpu_absolute === "number" ? `${stats.cpu_absolute.toFixed(2)}%` : "0.00%";
  const cpuLimit = typeof limits?.cpu === "number" ? (limits.cpu === 0 ? "Unlimited" : `${limits.cpu}%`) : "—";
  const memUsed = typeof stats?.memory_bytes === "number" ? formatGiB(stats.memory_bytes) : "0.00 GiB";
  const memLimit = typeof limits?.memory === "number" ? formatLimitGiB(limits.memory) : "—";
  const diskUsed = typeof stats?.disk_bytes === "number" ? formatGiB(stats.disk_bytes) : "0.00 GiB";
  const diskLimit = typeof limits?.disk === "number" ? formatLimitGiB(limits.disk) : "—";

  const memPct =
    typeof stats?.memory_bytes === "number" && limits?.memory && limits.memory > 0
      ? Math.min(100, (stats.memory_bytes / (limits.memory * 1048576)) * 100)
      : null;
  const diskPct =
    typeof stats?.disk_bytes === "number" && limits?.disk && limits.disk > 0
      ? Math.min(100, (stats.disk_bytes / (limits.disk * 1048576)) * 100)
      : null;
  const cpuPct =
    typeof stats?.cpu_absolute === "number" && limits?.cpu && limits.cpu > 0
      ? Math.min(100, (stats.cpu_absolute / limits.cpu) * 100)
      : null;

  const freeDiskGiB =
    typeof stats?.disk_bytes === "number" && typeof limits?.disk === "number" && limits.disk > 0
      ? `${Math.max(0, limits.disk / 1024 - stats.disk_bytes / 1073741824).toFixed(2)} GiB free`
      : null;
  const freeMemGiB =
    typeof stats?.memory_bytes === "number" && typeof limits?.memory === "number" && limits.memory > 0
      ? `${Math.max(0, limits.memory / 1024 - stats.memory_bytes / 1073741824).toFixed(2)} GiB free`
      : null;

  const chartSamples: TelemetrySample[] =
    samples && samples.length > 0
      ? samples
      : [
          { time: "00:00", cpu: 0, memoryMiB: 0, rxKiB: 0, txKiB: 0 },
          { time: "00:01", cpu: 0, memoryMiB: 0, rxKiB: 0, txKiB: 0 },
        ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-orange-500/35 bg-orange-500/15 text-orange-300">
            <ServerCog className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-white">System Space &amp; Server Specifications</h2>
            <p className="text-xs text-slate-400">
              {server ? `Live hardware telemetry, space allocation, and Pterodactyl diagnostics for ${server.name}` : "Connect a Pterodactyl server above to populate live hardware graphs and space metrics"}
            </p>
          </div>
        </div>
        <Badge tone={status.tone}>
          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          <span>{status.label}</span>
        </Badge>
      </div>

      {/* Top System Space & Service Health Row */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#23283b] bg-[#0e111a]/90 p-3.5 backdrop-blur-md">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Minecraft Instance</span>
            <Badge tone={status.tone}>{status.label}</Badge>
          </div>
          <p className="mt-2 truncate font-mono text-sm font-semibold text-white">
            {server ? server.name : "No server connected"}
          </p>
          <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
            {hasToken && stats?.uptime ? `Uptime: ${formatUptime(stats.uptime)}` : server?.version || "Add a server to start"}
          </p>
        </div>

        <div className="rounded-xl border border-[#23283b] bg-[#0e111a]/90 p-3.5 backdrop-blur-md">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Pterodactyl API</span>
            <Badge tone={!hasServer ? "neutral" : !hasToken ? "amber" : meta ? "green" : "red"}>
              {!hasServer ? "Standby" : !hasToken ? "Provider-only" : meta ? "Connected" : "Unreachable"}
            </Badge>
          </div>
          <p className="mt-2 truncate font-mono text-sm font-semibold text-white">
            {typeof apiLatencyMs === "number" ? `${apiLatencyMs} ms RTT` : isPreview ? "28 ms RTT" : "Awaiting key"}
          </p>
          <p className="mt-0.5 truncate text-xs text-slate-400">{server?.panel || "Client API v1"}</p>
        </div>

        <div className="rounded-xl border border-[#23283b] bg-[#0e111a]/90 p-3.5 backdrop-blur-md">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Memory Space</span>
            <Badge tone={memPct !== null && memPct > 85 ? "amber" : "purple"}>
              {memPct !== null ? `${memPct.toFixed(0)}%` : "—"}
            </Badge>
          </div>
          <p className="mt-2 font-mono text-sm font-semibold text-white tabular-nums">
            {memUsed} / {memLimit}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div className="h-full rounded-full bg-violet-500" style={{ width: `${memPct ?? 0}%` }} />
          </div>
        </div>

        <div className="rounded-xl border border-[#23283b] bg-[#0e111a]/90 p-3.5 backdrop-blur-md">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Disk Space</span>
            <Badge tone={diskPct !== null && diskPct > 85 ? "red" : "teal"}>
              {diskPct !== null ? `${diskPct.toFixed(0)}%` : "—"}
            </Badge>
          </div>
          <p className="mt-2 font-mono text-sm font-semibold text-white tabular-nums">
            {diskUsed} / {diskLimit}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div className="h-full rounded-full bg-orange-400" style={{ width: `${diskPct ?? 0}%` }} />
          </div>
        </div>
      </div>

      {/* Live Telemetry Graphs */}
      <TelemetryCharts
        samples={chartSamples}
        cpuLimit={limits?.cpu}
        memoryLimitMiB={limits?.memory}
        currentCpu={`${cpuUsed} / ${cpuLimit}`}
        currentMemoryLabel={`${memUsed} / ${memLimit}`}
        currentNetworkLabel={formatFileSize(stats?.network_rx_bytes) || "0 KiB"}
      />

      {/* Detailed Hardware & Software Specifications */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel>
          <div className="flex items-center gap-2 border-b border-[#23283b] pb-3">
            <Cpu className="h-4 w-4 text-orange-300" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-white">Compute &amp; Space Bars</h3>
          </div>

          <div className="mt-4 space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">CPU Allocation</span>
                <span className="font-mono text-white tabular-nums">{cpuUsed} / {cpuLimit}</span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div className="h-full rounded-full bg-orange-400" style={{ width: `${cpuPct ?? 0}%` }} />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">RAM Space {freeMemGiB ? `(${freeMemGiB})` : ""}</span>
                <span className="font-mono text-white tabular-nums">{memUsed} / {memLimit}</span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div className="h-full rounded-full bg-violet-500" style={{ width: `${memPct ?? 0}%` }} />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Disk Space {freeDiskGiB ? `(${freeDiskGiB})` : ""}</span>
                <span className="font-mono text-white tabular-nums">{diskUsed} / {diskLimit}</span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div className="h-full rounded-full bg-sky-400" style={{ width: `${diskPct ?? 0}%` }} />
              </div>
            </div>

            <dl className="divide-y divide-[#1f2436] border-t border-[#1f2436] pt-2 text-xs">
              <div className="flex justify-between py-2">
                <dt className="text-slate-400">Swap Limit</dt>
                <dd className="font-mono text-slate-100">{typeof limits?.swap === "number" ? formatLimitGiB(limits.swap) : "—"}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-400">Block IO Weight</dt>
                <dd className="font-mono text-slate-100">{typeof limits?.io === "number" ? limits.io : "—"}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-400">CPU Pinning / Threads</dt>
                <dd className="font-mono text-slate-100">{limits?.threads || "Shared pool"}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-400">OOM Killer</dt>
                <dd className="font-mono text-slate-100">
                  {typeof limits?.oom_disabled === "boolean" ? (limits.oom_disabled ? "Disabled" : "Enabled") : "—"}
                </dd>
              </div>
            </dl>
          </div>
        </Panel>

        <Panel>
          <div className="flex items-center gap-2 border-b border-[#23283b] pb-3">
            <Globe className="h-4 w-4 text-emerald-300" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-white">Network, Endpoints &amp; Quotas</h3>
          </div>

          <dl className="mt-3 divide-y divide-[#1f2436] text-xs">
            <div className="flex items-center justify-between gap-2 py-2.5">
              <dt className="text-slate-400">Join Address</dt>
              <dd className="flex items-center gap-2 font-mono text-emerald-300">
                <span>{server?.address || "—"}</span>
                {server?.address && <CopyButton value={server.address} label="join address" compact />}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2 py-2.5">
              <dt className="text-slate-400">SFTP Endpoint</dt>
              <dd className="flex items-center gap-2 font-mono text-slate-100">
                <span>{sftpEndpoint || "—"}</span>
                {sftpEndpoint && <CopyButton value={sftpEndpoint} label="SFTP endpoint" compact />}
              </dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-slate-400">Network Inbound (RX)</dt>
              <dd className="font-mono text-slate-100 tabular-nums">{formatFileSize(stats?.network_rx_bytes) || "—"}</dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-slate-400">Network Outbound (TX)</dt>
              <dd className="font-mono text-slate-100 tabular-nums">{formatFileSize(stats?.network_tx_bytes) || "—"}</dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-slate-400">Allocation Slots</dt>
              <dd className="font-mono text-slate-100 tabular-nums">
                {allocList ? `${allocList.length} / ${features?.allocations ?? "—"}` : features?.allocations ?? "—"}
              </dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-slate-400">Database Limit</dt>
              <dd className="font-mono text-slate-100 tabular-nums">{features?.databases ?? "—"}</dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-slate-400">Backup Limit</dt>
              <dd className="font-mono text-slate-100 tabular-nums">{features?.backups ?? "—"}</dd>
            </div>
          </dl>
        </Panel>

        <Panel>
          <div className="flex items-center gap-2 border-b border-[#23283b] pb-3">
            <Database className="h-4 w-4 text-violet-300" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-white">Runtime &amp; Container Identity</h3>
          </div>

          <dl className="mt-3 divide-y divide-[#1f2436] text-xs">
            <div className="flex justify-between gap-2 py-2.5">
              <dt className="text-slate-400">Hosting Node</dt>
              <dd className="font-mono text-white">{meta?.attributes?.node || "—"}</dd>
            </div>
            <div className="flex justify-between gap-2 py-2.5">
              <dt className="text-slate-400">Plan Tier</dt>
              <dd className="font-medium text-white">{server?.plan || "Standard"}</dd>
            </div>
            <div className="flex justify-between gap-2 py-2.5">
              <dt className="text-slate-400">Minecraft Build</dt>
              <dd className="font-medium text-white">{server?.version || "Provider-managed"}</dd>
            </div>
            <div className="flex justify-between gap-2 py-2.5">
              <dt className="text-slate-400">Short Identifier</dt>
              <dd className="font-mono text-slate-100">{meta?.attributes?.identifier || server?.identifier || "—"}</dd>
            </div>
            <div className="flex flex-col gap-1 py-2.5">
              <dt className="text-slate-400">Server UUID</dt>
              <dd className="break-all font-mono text-[11px] text-slate-200">{meta?.attributes?.uuid || "—"}</dd>
            </div>
            <div className="flex flex-col gap-1 py-2.5">
              <dt className="text-slate-400">Docker Runtime</dt>
              <dd className="break-all font-mono text-[11px] text-orange-200">{startup?.meta?.docker_image || "Managed by Pterodactyl egg"}</dd>
            </div>
            <div className="flex flex-col gap-1 py-2.5">
              <dt className="text-slate-400">Startup Command</dt>
              <dd className="rounded-lg border border-[#23283b] bg-[#07090f] p-2 font-mono text-[11px] text-emerald-300">
                {startup?.meta?.startup_command || meta?.attributes?.invocation || "Connect API key to inspect"}
              </dd>
            </div>
          </dl>
        </Panel>
      </div>
    </div>
  );
}

export function HomeServersView({
  rows,
  addHref,
  title = "Your Minecraft Servers",
}: {
  rows: ServerSummaryRow[];
  addHref?: string | { query: Record<string, string> };
  title?: string;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">{title}</h1>
          <p className="text-sm text-slate-400">Select a server to open console, system specs, files, plugins, and controls.</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="teal">{rows.length} {rows.length === 1 ? "Server" : "Servers"}</Badge>
          {addHref && (
            <Link
              href={addHref}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-orange-500/45 bg-orange-700 px-3.5 text-xs font-medium text-white shadow-sm shadow-orange-950/50 hover:bg-orange-600"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Server</span>
            </Link>
          )}
        </div>
      </div>

      <div className="space-y-3">
        {rows.map((row) => {
          const status = stateBadge(row.state, Boolean(row.server.token));
          const stripe =
            status.tone === "green"
              ? "bg-emerald-500"
              : status.tone === "amber"
              ? "bg-amber-400"
              : status.tone === "red"
              ? "bg-rose-500"
              : "bg-slate-600";

          return (
            <Link
              key={row.id}
              href={row.href}
              className="group relative flex flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-[#23283b] bg-[#0e111a]/90 p-4 pl-5 shadow-lg shadow-black/25 backdrop-blur-md transition-colors duration-150 hover:border-orange-500/45 hover:bg-[#131724] md:flex-row md:items-center"
            >
              <span className={`absolute bottom-0 left-0 top-0 w-1 ${stripe}`} aria-hidden="true" />

              <div className="flex min-w-0 items-center gap-3.5">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#272d40] bg-[#141926] text-orange-300 group-hover:border-orange-500/40">
                  <ServerIcon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-base font-semibold text-white">{row.server.name}</span>
                    <Badge tone={row.role === "owner" ? "purple" : row.role === "operator" ? "amber" : "neutral"}>
                      {row.role}
                    </Badge>
                    {row.server.version && <Badge tone="neutral">{row.server.version}</Badge>}
                  </div>
                  <p className="mt-0.5 truncate font-mono text-xs text-slate-400">
                    {row.server.address || row.server.identifier}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4 border-t border-[#1e2436] pt-3 text-right md:border-t-0 md:pt-0">
                <div>
                  <p className="flex items-center justify-end gap-1 text-[11px] text-slate-400">
                    <Cpu className="h-3 w-3" aria-hidden="true" />
                    <span>CPU</span>
                  </p>
                  <p className="font-mono text-sm font-semibold text-white tabular-nums">{row.cpuText}</p>
                  {row.cpuLimitText && <p className="text-[11px] text-slate-500 tabular-nums">of {row.cpuLimitText}</p>}
                </div>
                <div>
                  <p className="flex items-center justify-end gap-1 text-[11px] text-slate-400">
                    <MemoryStick className="h-3 w-3" aria-hidden="true" />
                    <span>Memory</span>
                  </p>
                  <p className="font-mono text-sm font-semibold text-white tabular-nums">{row.memText}</p>
                  {row.memLimitText && <p className="text-[11px] text-slate-500 tabular-nums">of {row.memLimitText}</p>}
                </div>
                <div>
                  <p className="flex items-center justify-end gap-1 text-[11px] text-slate-400">
                    <HardDrive className="h-3 w-3" aria-hidden="true" />
                    <span>Disk</span>
                  </p>
                  <p className="font-mono text-sm font-semibold text-white tabular-nums">{row.diskText}</p>
                  {row.diskLimitText && <p className="text-[11px] text-slate-500 tabular-nums">of {row.diskLimitText}</p>}
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function FilesTab({
  dir,
  items,
  url,
  providerUrl,
}: {
  dir: string;
  items?: ProviderItem[];
  url: UrlBuilder;
  providerUrl: string;
}) {
  const segments = dir === "/" ? [] : dir.split("/").filter(Boolean);
  const parentDir = dir.split("/").slice(0, -1).join("/") || "/";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-sm text-slate-300">
          <Link href={url("files", "/")} className="cursor-pointer rounded-md px-1.5 py-0.5 text-slate-400 hover:bg-white/[0.05] hover:text-white">
            / home / container
          </Link>
          {segments.map((seg, idx) => {
            const target = "/" + segments.slice(0, idx + 1).join("/");
            return (
              <span key={target} className="inline-flex items-center gap-1">
                <ChevronRight className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                <Link href={url("files", target)} className="cursor-pointer rounded-md px-1.5 py-0.5 hover:bg-white/[0.05] hover:text-orange-300">
                  {seg}
                </Link>
              </span>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {dir !== "/" && (
            <Link
              href={url("files", parentDir)}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[#272d40] bg-[#131722] px-3 text-xs font-medium text-slate-200 hover:border-slate-500"
            >
              <ArrowUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Parent directory</span>
            </Link>
          )}
          <Link
            href={url("plugins")}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-[#272d40] bg-[#131722] px-3 text-xs font-medium text-slate-200 hover:border-orange-500/45"
          >
            <Package className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            <span>Plugins</span>
          </Link>
          <a
            href={`${providerUrl}/files`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-orange-500/40 bg-orange-600/15 px-3 text-xs font-medium text-orange-200 hover:bg-orange-600/25"
          >
            <span>Open File Manager</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>

      {!items ? (
        <Panel>
          <p className="text-center text-sm text-slate-400">File listing is unavailable from the provider.</p>
        </Panel>
      ) : items.length === 0 ? (
        <Panel>
          <p className="text-center text-sm text-slate-400">This directory is empty.</p>
        </Panel>
      ) : (
        <div className="space-y-1.5">
          {items.map(({ attributes: a }, index) => {
            const nextPath = dir.replace(/\/$/, "") + "/" + a.name;
            const size = formatFileSize(a.size ?? a.bytes);
            const isJar = a.is_file && /\.jar$/i.test(a.name);
            const isConfig = a.is_file && /\.(yml|yaml|json|properties|toml|txt|log)$/i.test(a.name);
            return (
              <div
                key={`${a.name}-${index}`}
                className="flex items-center justify-between gap-4 rounded-xl border border-[#23283b] bg-[#0e111a]/90 px-4 py-2.5 text-sm backdrop-blur-md transition-colors hover:border-[#323a54] hover:bg-[#131724]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {!a.is_file ? (
                    <Folder className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                  ) : isJar ? (
                    <Package className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                  ) : isConfig ? (
                    <FileCode2 className="h-4 w-4 shrink-0 text-violet-400" aria-hidden="true" />
                  ) : (
                    <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  )}

                  {!a.is_file ? (
                    <Link href={url("files", nextPath)} className="cursor-pointer truncate font-medium text-slate-100 hover:text-orange-300">
                      {a.name}
                    </Link>
                  ) : (
                    <span className="truncate font-mono text-xs text-slate-200 sm:text-sm">{a.name}</span>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-4 text-xs text-slate-400 tabular-nums">
                  {a.is_file && size && <span className="font-mono">{size}</span>}
                  {a.modified_at && (
                    <span className="hidden sm:inline">{new Date(a.modified_at).toLocaleDateString()}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function PluginsTab({ items }: { items?: ProviderItem[] }) {
  const jars = items?.filter(({ attributes: a }) => a.is_file && /\.jar$/i.test(a.name)) ?? null;

  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23283b] pb-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
            <Package className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg font-semibold text-white">Installed Plugins</h1>
            <p className="text-xs text-slate-400">JAR inventory discovered inside <code className="font-mono text-slate-300">/plugins</code></p>
          </div>
        </div>
        {jars && <Badge tone="teal">{jars.length} JAR {jars.length === 1 ? "file" : "files"}</Badge>}
      </div>

      {!items ? (
        <div className="mt-4 rounded-xl border border-[#23283b] bg-[#090b12] p-6 text-center text-sm text-slate-400">
          Plugin directory listing is unavailable from the provider.
        </div>
      ) : jars && jars.length === 0 ? (
        <div className="mt-4 rounded-xl border border-[#23283b] bg-[#090b12] p-6 text-center text-sm text-slate-400">
          No <code className="font-mono text-slate-300">.jar</code> plugin files found in <code className="font-mono text-slate-300">/plugins</code>.
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {jars?.map(({ attributes: a }, index) => {
            const size = formatFileSize(a.size ?? a.bytes);
            return (
              <div
                key={`${a.name}-${index}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#23283b] bg-[#090b12]/90 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Package className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                  <span className="truncate font-mono text-xs text-slate-100 sm:text-sm">{a.name}</span>
                </div>
                {size && <span className="shrink-0 font-mono text-xs text-slate-400 tabular-nums">{size}</span>}
              </div>
            );
          })}
        </div>
      )}

      <p className="mt-4 rounded-xl border border-[#23283b] bg-[#090b12]/70 px-3.5 py-2.5 text-xs text-slate-400">
        JAR filenames include versions when supplied by the publisher. Runtime plugin state is shown in the provider console.
      </p>
    </Panel>
  );
}

export function SchedulesTab({
  schedules,
  providerUrl,
}: {
  schedules?: ScheduleItem[] | null;
  providerUrl: string;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Automated Schedules</h1>
          <p className="text-xs text-slate-400">Cron tasks configured on your Pterodactyl server</p>
        </div>
        <a
          href={`${providerUrl}/schedules`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[#272d40] bg-[#131722] px-4 text-xs font-medium text-slate-200 hover:border-orange-500/45"
        >
          <CalendarClock className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
          <span>Manage in Provider</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      {!schedules ? (
        <Panel>
          <p className="text-center text-sm text-slate-400">
            Schedule list is unavailable for this token. Open your provider panel to view or edit cron tasks.
          </p>
        </Panel>
      ) : schedules.length === 0 ? (
        <Panel>
          <p className="text-center text-sm text-slate-400">No automated schedules configured yet.</p>
        </Panel>
      ) : (
        <div className="space-y-2.5">
          {schedules.map(({ attributes: s }) => (
            <div
              key={s.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-[#23283b] bg-[#0e111a]/90 p-4 backdrop-blur-md lg:flex-row lg:items-center"
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#272d40] bg-[#141926] text-orange-300">
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-semibold text-white">{s.name}</p>
                  <p className="text-xs text-slate-400">
                    Last run: {s.last_run_at ? new Date(s.last_run_at).toLocaleString() : "never"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 font-mono text-xs tabular-nums">
                {[
                  ["MINUTE", s.cron.minute],
                  ["HOUR", s.cron.hour],
                  ["DAY (MONTH)", s.cron.day_of_month],
                  ["MONTH", s.cron.month],
                  ["DAY (WEEK)", s.cron.day_of_week],
                ].map(([label, val]) => (
                  <div key={label} className="text-center">
                    <p className="text-sm font-semibold text-white">{val}</p>
                    <p className="text-[10px] text-slate-500">{label}</p>
                  </div>
                ))}
                <Badge tone={s.is_active ? "green" : "neutral"}>{s.is_active ? "ACTIVE" : "INACTIVE"}</Badge>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function BackupsTab({
  serverId,
  items,
  schedules,
  canCreate,
  isPreview = false,
}: {
  serverId: string;
  items?: ProviderItem[];
  schedules?: ScheduleItem[];
  canCreate: boolean;
  isPreview?: boolean;
}) {
  const summary = summarizeBackups(items ?? null, schedules, Date.parse("2026-12-07T04:41:30Z"), 4 * 1024 * 1024 * 1024, 5);

  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23283b] pb-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/30 bg-orange-500/15 text-orange-300">
            <Archive className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg font-semibold text-white">Server Backups</h1>
            <p className="text-xs text-slate-400">Manual and automated schedule snapshots with completion rings</p>
          </div>
        </div>

        {canCreate && (
          <form action={isPreview ? undefined : operate}>
            <input type="hidden" name="id" value={serverId} />
            <input type="hidden" name="returnTab" value="backups" />
            <Button
              type={isPreview ? "button" : "submit"}
              name="action"
              value="backup"
              variant="teal"
              size="sm"
              className="rounded-full px-4"
              disabled={isPreview}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create Backup</span>
            </Button>
          </form>
        )}
      </div>

      {items && items.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#23283b] bg-[#090b12]/90 p-4">
          <div className="flex items-center gap-4">
            <BackupProgressCircle
              percent={summary.overallPercent}
              size={64}
              strokeWidth={5}
              tone={summary.inProgressCount > 0 ? "orange" : "green"}
              pulse={summary.inProgressCount > 0}
              label={`Overall backup progress ${summary.overallPercent}%`}
            />
            <div>
              <p className="text-sm font-semibold text-white">
                {summary.inProgressCount > 0
                  ? `Backing up: ${summary.activeName || "Snapshot"} (${summary.overallPercent}%)`
                  : `${summary.successfulCount} of ${summary.totalCount} backups completed`}
              </p>
              <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                {summary.manualCount} manual · {summary.scheduledCount} automated schedule ·{" "}
                {formatFileSize(summary.totalBytes) || "0 B"}
              </p>
            </div>
          </div>
          {summary.quotaPercent !== null && (
            <div className="rounded-lg border border-[#23283b] bg-[#0b0e17] px-3 py-1.5 text-xs">
              <span className="text-slate-400">Slots: </span>
              <span className="font-mono font-semibold text-slate-100 tabular-nums">{summary.totalCount}/5</span>
              <span className="ml-1.5 text-orange-300 tabular-nums">({summary.quotaPercent}%)</span>
            </div>
          )}
        </div>
      )}

      {!items ? (
        <div className="mt-4 rounded-xl border border-[#23283b] bg-[#090b12] p-6 text-center text-sm text-slate-400">
          Backup listing is unavailable from the provider.
        </div>
      ) : items.length === 0 ? (
        <div className="mt-4 rounded-xl border border-[#23283b] bg-[#090b12] p-6 text-center text-sm text-slate-400">
          No backups are currently stored for this server.
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-[#1f2436] overflow-hidden rounded-xl border border-[#23283b] bg-[#090b12]/90">
          {items.map((item, index) => {
            const a = item.attributes;
            const prog = computeBackupProgress(item, Date.parse("2026-12-07T04:41:30Z"), summary.referenceBytes);
            const origin = detectScheduledBackup(item, schedules);
            const tone: BadgeTone = !a.completed_at ? "amber" : a.is_successful ? "green" : "red";
            const statusText = !a.completed_at ? `In progress · ${prog.percent}%` : a.is_successful ? "Completed" : "Failed";
            const size = formatFileSize(a.bytes);
            return (
              <li key={`${a.name}-${index}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="flex min-w-0 items-center gap-3">
                  <BackupProgressCircle
                    percent={prog.percent}
                    size={44}
                    strokeWidth={4}
                    tone={prog.tone}
                    pulse={prog.status === "running"}
                    label={`${a.name} backup progress ${prog.percent}%`}
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate font-medium text-slate-100">{a.name}</p>
                      <Badge tone={origin.isScheduled ? "purple" : "neutral"}>
                        {origin.isScheduled ? "Scheduled" : "Manual"}
                      </Badge>
                    </div>
                    {(a.completed_at || a.created_at) && (
                      <p className="text-xs text-slate-400 tabular-nums">
                        {new Date(String(a.completed_at || a.created_at)).toLocaleString()}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  {size && <span className="font-mono text-xs text-slate-400 tabular-nums">{size}</span>}
                  <Badge tone={tone}>{statusText}</Badge>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

export function NetworkTab({
  allocations,
  address,
  providerUrl,
}: {
  allocations?: AllocationItem[] | null;
  address?: string;
  providerUrl: string;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Network Allocations</h1>
          <p className="text-xs text-slate-400">Hostnames and ports assigned to this Minecraft server</p>
        </div>
        <a
          href={`${providerUrl}/network`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-orange-500/40 bg-orange-600/15 px-4 text-xs font-medium text-orange-200 hover:bg-orange-600/25"
        >
          <span>Manage Allocations</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      {allocations && allocations.length > 0 ? (
        <div className="space-y-2.5">
          {allocations.map(({ attributes: alloc }) => {
            const host = alloc.ip_alias || alloc.ip;
            const full = `${host}:${alloc.port}`;
            return (
              <div
                key={alloc.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#23283b] bg-[#0e111a]/90 p-4 backdrop-blur-md"
              >
                <div className="flex flex-wrap items-center gap-5">
                  <Network className="h-5 w-5 text-orange-300" aria-hidden="true" />
                  <div>
                    <p className="font-mono text-sm font-semibold text-white">{host}</p>
                    <p className="text-[10px] uppercase tracking-wider text-slate-500">Hostname</p>
                  </div>
                  <div>
                    <p className="font-mono text-sm font-semibold text-white tabular-nums">{alloc.port}</p>
                    <p className="text-[10px] uppercase tracking-wider text-slate-500">Port</p>
                  </div>
                  {alloc.notes && (
                    <span className="rounded-lg border border-[#23283b] bg-[#090b12] px-2.5 py-1 text-xs text-slate-300">
                      {alloc.notes}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <CopyButton value={full} label={`allocation ${full}`} compact />
                  {alloc.is_default && <Badge tone="teal">Primary</Badge>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Panel>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wider text-slate-400">Configured Join Address</p>
              <p className="mt-1 font-mono text-base font-semibold text-white">{address || "Unavailable"}</p>
            </div>
            {address && <CopyButton value={address} label="join address" />}
          </div>
        </Panel>
      )}
    </div>
  );
}

export function StartupTab({
  startup,
  fallbackInvocation,
  fallbackVersion,
}: {
  startup?: StartupData | null;
  fallbackInvocation?: string;
  fallbackVersion?: string;
}) {
  const cmd = startup?.meta?.startup_command || fallbackInvocation;
  const dockerImage = startup?.meta?.docker_image;
  const vars = startup?.data;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Terminal className="h-4 w-4 text-orange-300" aria-hidden="true" />
            <span>Startup Command</span>
          </div>
          <div className="mt-3 rounded-xl border border-[#23283b] bg-[#07090f] p-4 font-mono text-xs leading-relaxed text-emerald-300">
            {cmd || "Startup command unavailable for this token."}
          </div>
        </Panel>

        <Panel>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Sliders className="h-4 w-4 text-violet-300" aria-hidden="true" />
            <span>Docker Image</span>
          </div>
          <div className="mt-3 rounded-xl border border-[#23283b] bg-[#07090f] px-3.5 py-2.5 font-mono text-xs text-slate-200">
            {dockerImage || "Managed by provider egg"}
          </div>
          {fallbackVersion && (
            <p className="mt-2.5 text-xs text-slate-400">
              Provider record: <span className="text-slate-200">{fallbackVersion}</span>
            </p>
          )}
        </Panel>
      </div>

      <div>
        <h2 className="mb-3 text-base font-semibold text-white">Startup Variables</h2>
        {vars && vars.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {vars.map(({ attributes: v }) => (
              <Panel key={v.env_variable} className="p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">{v.name}</p>
                <div className="mt-2 rounded-lg border border-[#23283b] bg-[#07090f] px-3 py-2 font-mono text-sm text-white">
                  {v.server_value ?? v.default_value ?? ""}
                </div>
                {v.description && <p className="mt-2 text-xs text-slate-400">{v.description}</p>}
              </Panel>
            ))}
          </div>
        ) : (
          <Panel>
            <p className="text-sm text-slate-400">
              Startup variables are restricted for this API token or not configured. Edit egg variables in the provider panel.
            </p>
          </Panel>
        )}
      </div>
    </div>
  );
}

export function SettingsTab({
  serverId,
  server,
  meta,
  providerUrl,
  isPreview = false,
}: {
  serverId?: string;
  server: Server;
  meta: ServerMeta | null;
  providerUrl: string;
  isPreview?: boolean;
}) {
  const sftpIp = meta?.attributes?.sftp_details?.ip;
  const sftpPort = meta?.attributes?.sftp_details?.port;
  const sftpUrl = sftpIp && sftpPort ? `sftp://${sftpIp}:${sftpPort}` : server.sftp ? `sftp://${server.sftp}` : undefined;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Panel>
        <div className="flex items-center gap-2 border-b border-[#23283b] pb-3">
          <Settings className="h-4 w-4 text-orange-300" aria-hidden="true" />
          <h2 className="text-base font-semibold text-white">SFTP Details</h2>
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Server Address</p>
            <div className="mt-1 flex items-center justify-between gap-2 rounded-xl border border-[#23283b] bg-[#090b12] px-3.5 py-2.5">
              <span className="truncate font-mono text-sm text-slate-100">{sftpUrl || "Unavailable"}</span>
              {sftpUrl && <CopyButton value={sftpUrl} label="SFTP address" compact />}
            </div>
          </div>

          <p className="text-xs text-slate-400">
            Your SFTP password matches the password you use to access your Pterodactyl provider panel.
          </p>
        </div>
      </Panel>

      <Panel>
        <div className="flex items-center gap-2 border-b border-[#23283b] pb-3">
          <ServerIcon className="h-4 w-4 text-violet-300" aria-hidden="true" />
          <h2 className="text-base font-semibold text-white">Hosting Plan &amp; Details</h2>
        </div>

        <dl className="mt-3 divide-y divide-[#1f2436] text-sm">
          {[
            ["Server Name", server.name],
            ["Plan", server.plan || "Unavailable"],
            ["Renewal", server.renewal || "Unavailable"],
            ["Minecraft Version", server.version || "Unavailable"],
          ].map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-slate-400">{k}</dt>
              <dd className="font-medium text-white">{v}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <Panel>
        <div className="flex items-center gap-2 border-b border-[#23283b] pb-3">
          <Shield className="h-4 w-4 text-emerald-300" aria-hidden="true" />
          <h2 className="text-base font-semibold text-white">Debug Information</h2>
        </div>
        <dl className="mt-3 divide-y divide-[#1f2436] text-sm">
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-slate-400">Node</dt>
            <dd className="font-mono text-white">{meta?.attributes?.node || "Unavailable"}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-slate-400">Server ID</dt>
            <dd className="font-mono text-xs text-white">{meta?.attributes?.uuid || server.identifier}</dd>
          </div>
        </dl>
      </Panel>

      <Panel>
        <h2 className="text-base font-semibold text-white">Provider &amp; Connection</h2>
        <p className="mt-2 text-xs leading-relaxed text-slate-400">
          Advanced container actions (reinstall, SFTP password reset, and WebSocket console logs) are handled directly inside the Pterodactyl provider panel.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <a
            href={`${providerUrl}/settings`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-orange-500/40 bg-orange-600/15 px-4 text-xs font-medium text-orange-200 hover:bg-orange-600/25"
          >
            <span>Open Provider Settings</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>

          {server.source === "connected" && serverId && !isPreview && (
            <form action={disconnectServer}>
              <input type="hidden" name="id" value={serverId} />
              <Button type="submit" variant="danger" size="sm" className="h-9">
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Disconnect Server</span>
              </Button>
            </form>
          )}
        </div>
      </Panel>
    </div>
  );
}

export function ActivityTab({ items }: { items?: ActivityItem[] | null }) {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold text-white">Server Activity</h1>
        <p className="text-xs text-slate-400">Recent power, console, file, and schedule audit events</p>
      </div>

      {!items ? (
        <Panel>
          <p className="text-center text-sm text-slate-400">
            Activity log is unavailable for this token (requires <code className="font-mono text-slate-300">activity.read</code>).
          </p>
        </Panel>
      ) : items.length === 0 ? (
        <Panel>
          <p className="text-center text-sm text-slate-400">No recent activity recorded.</p>
        </Panel>
      ) : (
        <div className="space-y-2">
          {items.map(({ attributes: a }, idx) => (
            <div
              key={`${a.timestamp}-${idx}`}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#23283b] bg-[#0e111a]/90 px-4 py-3 text-sm backdrop-blur-md"
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-orange-500/35 bg-orange-500/15 text-orange-300">
                  <Activity className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-mono text-xs font-semibold text-white">{a.event}</p>
                    {(a.relationships?.actor?.attributes?.username || a.relationships?.actor?.attributes?.email) && (
                      <Badge tone="neutral">
                        @{a.relationships.actor.attributes.username || a.relationships.actor.attributes.email}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-400">
                    {a.ip ? `${a.ip} · ` : ""}
                    {new Date(a.timestamp).toLocaleString()}
                  </p>
                </div>
              </div>
              <Badge tone="neutral">Audit</Badge>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function DatabasesPreviewTab() {
  const sample = [
    { name: "s4_luckperms", host: "db1.sky-panel.net:3306", user: "u4_k92mPx", remote: "%", max: 10 },
    { name: "s4_coreprotect", host: "db1.sky-panel.net:3306", user: "u4_q18zLt", remote: "127.0.0.1", max: 5 },
  ];
  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23283b] pb-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/30 bg-orange-500/15 text-orange-300">
            <Database className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg font-semibold text-white">MySQL Databases</h1>
            <p className="text-xs text-slate-400">Create databases, inspect JDBC/PDO credentials, rotate passwords, and restrict remote hosts</p>
          </div>
        </div>
        <Button type="button" variant="teal" size="sm" disabled>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>New Database</span>
        </Button>
      </div>

      <div className="mt-4 space-y-2.5">
        {sample.map((db) => (
          <div key={db.name} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#23283b] bg-[#090b12]/90 px-4 py-3 text-sm">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono font-semibold text-white">{db.name}</span>
                <Badge tone="neutral">{db.remote}</Badge>
              </div>
              <p className="mt-0.5 font-mono text-xs text-slate-400">
                {db.user} @ {db.host} · max {db.max} connections
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone="teal">Password Protected</Badge>
              <Button type="button" variant="default" size="sm" disabled>
                Rotate Password
              </Button>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

export function AccountPreviewTab() {
  return (
    <div className="space-y-4">
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23283b] pb-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/30 bg-orange-500/15 text-orange-300">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-lg font-semibold text-white">Account, 2FA &amp; SSH Keys</h1>
              <p className="text-xs text-slate-400">Manage Pterodactyl email, password, 2FA TOTP, SFTP SSH keys, and account activity</p>
            </div>
          </div>
          <Badge tone="green">2FA Enabled</Badge>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[#23283b] bg-[#090b12]/90 p-4 text-xs space-y-2">
            <p className="font-semibold text-white">SFTP SSH Public Keys</p>
            <div className="rounded-lg border border-[#1f2436] bg-[#07090f] px-3 py-2 font-mono text-slate-300">
              MacBook Pro · SHA256:xK9n2P...
            </div>
          </div>
          <div className="rounded-xl border border-[#23283b] bg-[#090b12]/90 p-4 text-xs space-y-2">
            <p className="font-semibold text-white">Account Activity Log</p>
            <div className="rounded-lg border border-[#1f2436] bg-[#07090f] px-3 py-2 font-mono text-slate-300">
              auth:success · Logged in · 172.69.178.55
            </div>
          </div>
        </div>
      </Panel>
    </div>
  );
}

export function UsersTab({ serverId, isPreview = false }: { serverId: string; isPreview?: boolean }) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
      <Panel className="lg:col-span-3">
        <div className="flex items-center gap-2.5 border-b border-[#23283b] pb-4">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/30 bg-orange-500/15 text-orange-300">
            <Users className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-base font-semibold text-white">Subusers &amp; Access</h1>
            <p className="text-xs text-slate-400">Grant or revoke shared access by Member Account ID</p>
          </div>
        </div>

        <form action={isPreview ? undefined : operate} className="mt-4 space-y-4">
          <input type="hidden" name="id" value={serverId} />
          <input type="hidden" name="returnTab" value="users" />
          <label className="block text-xs font-medium text-slate-300">
            Member Account ID
            <input
              name="target"
              required
              disabled={isPreview}
              placeholder="00000000-0000-0000-0000-000000000000"
              className="mt-1.5 h-10 w-full rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/25 disabled:opacity-50"
            />
          </label>

          <label className="block text-xs font-medium text-slate-300">
            Workspace Role
            <select
              name="role"
              defaultValue="viewer"
              disabled={isPreview}
              className="mt-1.5 h-10 w-full cursor-pointer rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-sm text-white focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/25 disabled:opacity-50"
            >
              <option value="viewer">Viewer — Read-only telemetry, files, plugins &amp; backups</option>
              <option value="operator">Operator — Start/restart, backups &amp; console commands</option>
              <option value="remove">Remove access — Revoke membership</option>
            </select>
          </label>

          <Button type={isPreview ? "button" : "submit"} name="action" value="member" variant="teal" disabled={isPreview}>
            Apply access change
          </Button>
        </form>
      </Panel>

      <Panel className="lg:col-span-2">
        <h2 className="text-sm font-semibold text-white">Role Permissions</h2>
        <div className="mt-3 space-y-3 text-xs">
          <div className="rounded-xl border border-[#23283b] bg-[#090b12] p-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-100">Viewer</span>
              <Badge tone="neutral">Read-only</Badge>
            </div>
            <p className="mt-1 text-slate-400">Inspect CPU/RAM/disk telemetry, file listings, plugin JARs, and backups.</p>
          </div>
          <div className="rounded-xl border border-[#23283b] bg-[#090b12] p-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-100">Operator</span>
              <Badge tone="amber">Controls</Badge>
            </div>
            <p className="mt-1 text-slate-400">Start/restart the server, trigger backups, and execute console commands.</p>
          </div>
          <div className="rounded-xl border border-[#23283b] bg-[#090b12] p-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-100">Owner</span>
              <Badge tone="purple">Full admin</Badge>
            </div>
            <p className="mt-1 text-slate-400">Everything above plus stopping the server and managing workspace members.</p>
          </div>
        </div>
      </Panel>
    </div>
  );
}
