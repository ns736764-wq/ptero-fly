"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  Archive,
  ArrowDownToLine,
  ArrowUpFromLine,
  CalendarClock,
  Clock,
  Cpu,
  Fingerprint,
  Folder,
  Gamepad2,
  Globe,
  HardDrive,
  Home,
  LogOut,
  MemoryStick,
  Network,
  Package,
  Pause,
  Play,
  Plus,
  PlusCircle,
  RefreshCw,
  RotateCw,
  Send,
  Server as ServerIcon,
  ServerCog,
  Settings,
  Sliders,
  Square,
  Terminal,
  Users,
  Wifi,
} from "lucide-react";
import { logout } from "@/app/actions";
import { rolePermissions } from "@/lib/permissions";
import { CopyButton } from "./copy-button";
import { type NavTabId } from "./panel-shell";
import {
  InteractiveActivityTab,
  InteractiveBackupsTab,
  InteractiveFilesTab,
  InteractiveNetworkTab,
  InteractiveSchedulesTab,
  InteractiveSettingsTab,
  InteractiveStartupTab,
  type SafeServer,
} from "./ptero-tabs";
import { TelemetryCharts, type TelemetrySample } from "./telemetry-charts";
import { Badge, Button, Panel } from "./ui";
import {
  AddServerPanel,
  formatGiB,
  formatLimitGiB,
  formatUptime,
  PluginsTab,
  stateBadge,
  SystemStatusPanel,
  UsersTab,
  type ActivityItem,
  type AllocationItem,
  type ProviderItem,
  type ScheduleItem,
  type ServerMeta,
  type ServerUsage,
  type StartupData,
} from "./workspace-views";

function stripAnsi(input: string) {
  return input.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "").replace(/\r/g, "");
}

function fmtNet(bytes: number) {
  if (bytes >= 1073741824) return `${(bytes / 1073741824).toFixed(2)} GiB`;
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MiB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(2)} KiB`;
  return `${bytes} Bytes`;
}

const navIconMap: Record<NavTabId, React.ReactNode> = {
  home: <Home className="h-4 w-4" aria-hidden="true" />,
  terminal: <Terminal className="h-4 w-4" aria-hidden="true" />,
  status: <ServerCog className="h-4 w-4" aria-hidden="true" />,
  files: <Folder className="h-4 w-4" aria-hidden="true" />,
  plugins: <Package className="h-4 w-4" aria-hidden="true" />,
  schedules: <CalendarClock className="h-4 w-4" aria-hidden="true" />,
  users: <Users className="h-4 w-4" aria-hidden="true" />,
  backups: <Archive className="h-4 w-4" aria-hidden="true" />,
  network: <Network className="h-4 w-4" aria-hidden="true" />,
  startup: <Sliders className="h-4 w-4" aria-hidden="true" />,
  settings: <Settings className="h-4 w-4" aria-hidden="true" />,
  activity: <Activity className="h-4 w-4" aria-hidden="true" />,
  add: <PlusCircle className="h-4 w-4" aria-hidden="true" />,
};

const navLabels: Record<NavTabId, string> = {
  home: "Home",
  terminal: "Terminal",
  status: "System Status",
  files: "Files",
  plugins: "Plugins",
  schedules: "Schedules",
  users: "Users",
  backups: "Backups",
  network: "Network",
  startup: "Startup",
  settings: "Settings",
  activity: "Activity",
  add: "Add Server",
};

export function PteroWorkspace({
  servers,
  selectedId,
  initialTab,
  userEmail,
  initialMeta,
  initialUsage,
  initialLatencyMs,
}: {
  servers: SafeServer[];
  selectedId: string;
  initialTab: NavTabId;
  userEmail?: string;
  initialMeta?: ServerMeta | null;
  initialUsage?: ServerUsage | null;
  initialLatencyMs?: number | null;
}) {
  const router = useRouter();
  const activeServer = servers.find((s) => s.id === selectedId) || servers[0];
  const [serverName, setServerName] = useState(activeServer.name);
  const [activeTab, setActiveTab] = useState<NavTabId>(initialTab);

  const [meta, setMeta] = useState<ServerMeta | null>(initialMeta || null);
  const [usage, setUsage] = useState<ServerUsage | null>(initialUsage || null);
  const [latencyMs, setLatencyMs] = useState<number | null>(initialLatencyMs ?? null);
  const [samples, setSamples] = useState<TelemetrySample[]>(() => {
    const st = initialUsage?.attributes?.resources;
    const t = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    return [
      {
        time: t,
        cpu: Number((st?.cpu_absolute ?? 0).toFixed(2)),
        memoryMiB: Number(((st?.memory_bytes ?? 0) / 1048576).toFixed(1)),
        rxKiB: Number(((st?.network_rx_bytes ?? 0) / 1024).toFixed(1)),
        txKiB: Number(((st?.network_tx_bytes ?? 0) / 1024).toFixed(1)),
      },
    ];
  });

  const [wsConnected, setWsConnected] = useState(false);
  const [autoLive, setAutoLive] = useState(true);
  const [logs, setLogs] = useState<string[]>([
    `[Ptero-fly]: Connecting live telemetry & console stream for ${activeServer.name} (#${activeServer.identifier})…`,
  ]);
  const [commandInput, setCommandInput] = useState("");
  const [confirmStop, setConfirmStop] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: "green" | "red" } | null>(null);

  // Lazy-loaded tab caches
  const [dir, setDir] = useState("/");
  const [files, setFiles] = useState<ProviderItem[] | null>(null);
  const [plugins, setPlugins] = useState<ProviderItem[] | null>(null);
  const [backups, setBackups] = useState<ProviderItem[] | null>(null);
  const [schedules, setSchedules] = useState<ScheduleItem[] | null>(null);
  const [allocations, setAllocations] = useState<AllocationItem[] | null>(
    initialMeta?.attributes?.relationships?.allocations?.data || null
  );
  const [startup, setStartup] = useState<StartupData | null>(null);
  const [activity, setActivity] = useState<ActivityItem[] | null>(null);
  const [tabLoading, setTabLoading] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const logBoxRef = useRef<HTMLDivElement | null>(null);
  const perms = rolePermissions[activeServer.role];
  const canEditFiles = perms.includes("files.edit");
  const canManage = perms.includes("users.manage");

  const allowedTabs: NavTabId[] = [
    "home",
    "terminal",
    "status",
    ...(activeServer.hasToken
      ? (["files", "plugins", "schedules", "backups", "network", "startup"] as NavTabId[])
      : []),
    ...(activeServer.role === "owner" ? (["users"] as NavTabId[]) : []),
    "settings",
    ...(activeServer.hasToken ? (["activity"] as NavTabId[]) : []),
    "add",
  ];

  const fetchTabView = useCallback(
    async (view: string, extra = "") => {
      if (!activeServer.hasToken) return null;
      setTabLoading(true);
      try {
        const res = await fetch(
          `/api/servers/${encodeURIComponent(activeServer.id)}/panel?view=${encodeURIComponent(view)}${extra}`,
          { cache: "no-store" }
        );
        if (!res.ok) return null;
        return await res.json();
      } catch {
        return null;
      } finally {
        setTabLoading(false);
      }
    },
    [activeServer.hasToken, activeServer.id]
  );

  const loadTabIfNeeded = useCallback(
    (target: NavTabId) => {
      if (!activeServer.hasToken) return;
      if (target === "files" && files === null) {
        void fetchTabView("files", `&dir=${encodeURIComponent(dir)}`).then((d) => {
          if (d?.items) setFiles(d.items);
        });
      } else if (target === "plugins" && plugins === null) {
        void fetchTabView("plugins").then((d) => {
          if (d?.items) setPlugins(d.items);
        });
      } else if (target === "backups" && backups === null) {
        void fetchTabView("backups").then((d) => {
          if (d?.items) setBackups(d.items);
        });
      } else if (target === "schedules" && schedules === null) {
        void fetchTabView("schedules").then((d) => {
          if (d?.schedules) setSchedules(d.schedules);
        });
      } else if (target === "network" && allocations === null) {
        void fetchTabView("network").then((d) => {
          if (d?.allocations) setAllocations(d.allocations);
        });
      } else if ((target === "startup" || target === "status") && startup === null) {
        void fetchTabView("startup").then((d) => {
          if (d?.startup) setStartup(d.startup);
        });
      } else if (target === "activity" && activity === null) {
        void fetchTabView("activity").then((d) => {
          if (d?.items) setActivity(d.items);
        });
      }
    },
    [
      activeServer.hasToken,
      activity,
      allocations,
      backups,
      dir,
      fetchTabView,
      files,
      plugins,
      schedules,
      startup,
    ]
  );

  const switchTab = useCallback(
    (next: NavTabId) => {
      setActiveTab(next);
      loadTabIfNeeded(next);
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", `/?server=${encodeURIComponent(activeServer.id)}&tab=${next}`);
      }
    },
    [activeServer.id, loadTabIfNeeded]
  );

  const postPanelOp = useCallback(
    async (body: Record<string, unknown>) => {
      try {
        const res = await fetch(`/api/servers/${encodeURIComponent(activeServer.id)}/panel`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
        return { ok: Boolean(res.ok && data.ok), ...data };
      } catch {
        return { ok: false, error: "Network request failed" };
      }
    },
    [activeServer.id]
  );

  // Load initial overview + log tail once on mount if not preloaded
  useEffect(() => {
    if (!activeServer.hasToken) return;
    let cancelled = false;

    if (!meta) {
      void fetch(`/api/servers/${encodeURIComponent(activeServer.id)}/panel?view=overview`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { meta?: ServerMeta; usage?: ServerUsage; latencyMs?: number } | null) => {
          if (cancelled || !d) return;
          if (d.meta) {
            setMeta(d.meta);
            if (d.meta.attributes?.name) setServerName(d.meta.attributes.name);
            if (d.meta.attributes?.relationships?.allocations?.data) {
              setAllocations(d.meta.attributes.relationships.allocations.data);
            }
          }
          if (d.usage) setUsage(d.usage);
          if (typeof d.latencyMs === "number") setLatencyMs(d.latencyMs);
        });
    }

    void fetch(`/api/servers/${encodeURIComponent(activeServer.id)}/panel?view=logs`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { logs?: string[] } | null) => {
        if (cancelled || !d?.logs || d.logs.length === 0) return;
        setLogs((prev) => (prev.length <= 1 ? d.logs! : prev));
      });

    return () => {
      cancelled = true;
    };
  }, [activeServer.hasToken, activeServer.id, meta]);

  // Direct Wings WebSocket connection for instant real-time console + 1s telemetry
  useEffect(() => {
    if (!activeServer.hasToken || !autoLive) return;
    let closedByUs = false;
    let socket: WebSocket | null = null;

    async function connectWs() {
      try {
        const res = await fetch(`/api/servers/${encodeURIComponent(activeServer.id)}/websocket`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const creds = (await res.json()) as { token?: string; socket?: string };
        if (!creds.token || !creds.socket || closedByUs) return;

        socket = new WebSocket(creds.socket);
        wsRef.current = socket;

        socket.onopen = () => {
          socket?.send(JSON.stringify({ event: "auth", args: [creds.token] }));
        };

        socket.onmessage = (evt) => {
          try {
            const msg = JSON.parse(String(evt.data)) as { event?: string; args?: string[] };
            if (msg.event === "auth success") {
              setWsConnected(true);
              socket?.send(JSON.stringify({ event: "send logs", args: [null] }));
              socket?.send(JSON.stringify({ event: "send stats", args: [null] }));
            } else if (msg.event === "console output" && msg.args?.[0]) {
              const clean = stripAnsi(msg.args[0]);
              if (clean.trim()) {
                setLogs((prev) => [...prev.slice(-240), clean]);
              }
            } else if (msg.event === "status" && msg.args?.[0]) {
              const nextState = msg.args[0];
              setUsage((prev) => ({
                attributes: {
                  current_state: nextState,
                  resources: prev?.attributes?.resources,
                },
              }));
            } else if (msg.event === "stats" && msg.args?.[0]) {
              const st = JSON.parse(msg.args[0]) as {
                state?: string;
                cpu_absolute?: number;
                memory_bytes?: number;
                disk_bytes?: number;
                uptime?: number;
                network?: { rx_bytes?: number; tx_bytes?: number };
              };
              setUsage((prev) => ({
                attributes: {
                  current_state: st.state || prev?.attributes?.current_state || "running",
                  resources: {
                    cpu_absolute: st.cpu_absolute ?? 0,
                    memory_bytes: st.memory_bytes ?? 0,
                    disk_bytes: st.disk_bytes ?? 0,
                    network_rx_bytes: st.network?.rx_bytes ?? 0,
                    network_tx_bytes: st.network?.tx_bytes ?? 0,
                    uptime: st.uptime ?? prev?.attributes?.resources?.uptime ?? 0,
                  },
                },
              }));
              const time = new Date().toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              });
              setSamples((prev) => [
                ...prev.slice(-29),
                {
                  time,
                  cpu: Number((st.cpu_absolute ?? 0).toFixed(2)),
                  memoryMiB: Number(((st.memory_bytes ?? 0) / 1048576).toFixed(1)),
                  rxKiB: Number(((st.network?.rx_bytes ?? 0) / 1024).toFixed(1)),
                  txKiB: Number(((st.network?.tx_bytes ?? 0) / 1024).toFixed(1)),
                },
              ]);
            } else if (msg.event === "token expiring") {
              void fetch(`/api/servers/${encodeURIComponent(activeServer.id)}/websocket`, { cache: "no-store" })
                .then((r) => (r.ok ? r.json() : null))
                .then((d: { token?: string } | null) => {
                  if (d?.token) socket?.send(JSON.stringify({ event: "auth", args: [d.token] }));
                });
            }
          } catch {
            // Ignore malformed socket frames
          }
        };

        socket.onclose = () => {
          setWsConnected(false);
          if (wsRef.current === socket) wsRef.current = null;
        };
      } catch {
        setWsConnected(false);
      }
    }

    void connectWs();

    return () => {
      closedByUs = true;
      setWsConnected(false);
      if (socket && socket.readyState <= WebSocket.OPEN) socket.close();
      wsRef.current = null;
    };
  }, [activeServer.hasToken, activeServer.id, autoLive]);

  // Fast 1.5s non-overlapping HTTP resources fallback when WebSocket isn't open
  useEffect(() => {
    if (!activeServer.hasToken || !autoLive || wsConnected) return;
    let stopped = false;
    let timerId: number | undefined;

    async function pollResources() {
      if (stopped) return;
      if (!document.hidden) {
        try {
          const res = await fetch(`/api/servers/${encodeURIComponent(activeServer.id)}/resources`, {
            cache: "no-store",
          });
          if (res.ok && !stopped) {
            const d = (await res.json()) as {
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
            setUsage({
              attributes: {
                current_state: d.state,
                resources: {
                  cpu_absolute: d.cpu,
                  memory_bytes: d.memoryBytes,
                  disk_bytes: d.diskBytes,
                  network_rx_bytes: d.rxBytes,
                  network_tx_bytes: d.txBytes,
                  uptime: d.uptime,
                },
              },
            });
            if (typeof d.latencyMs === "number") setLatencyMs(d.latencyMs);
            setSamples((prev) => [
              ...prev.slice(-29),
              {
                time: d.timestamp,
                cpu: Number(d.cpu.toFixed(2)),
                memoryMiB: Number((d.memoryBytes / 1048576).toFixed(1)),
                rxKiB: Number((d.rxBytes / 1024).toFixed(1)),
                txKiB: Number((d.txBytes / 1024).toFixed(1)),
              },
            ]);
          }
        } catch {
          // Ignore transient polling error
        }
      }
      if (!stopped) {
        timerId = window.setTimeout(() => void pollResources(), 1500);
      }
    }

    timerId = window.setTimeout(() => void pollResources(), 1500);
    return () => {
      stopped = true;
      if (timerId) window.clearTimeout(timerId);
    };
  }, [activeServer.hasToken, activeServer.id, autoLive, wsConnected]);

  // Load initial tab data if deep-linked to a secondary tab
  useEffect(() => {
    if (!activeServer.hasToken) return;
    let cancelled = false;
    const viewMap: Partial<Record<NavTabId, string>> = {
      files: "files",
      plugins: "plugins",
      backups: "backups",
      schedules: "schedules",
      network: "network",
      startup: "startup",
      status: "startup",
      activity: "activity",
    };
    const view = viewMap[initialTab];
    if (!view) return;
    void fetch(`/api/servers/${encodeURIComponent(activeServer.id)}/panel?view=${view}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d) return;
        if (view === "files" && d.items) setFiles(d.items);
        if (view === "plugins" && d.items) setPlugins(d.items);
        if (view === "backups" && d.items) setBackups(d.items);
        if (view === "schedules" && d.schedules) setSchedules(d.schedules);
        if (view === "network" && d.allocations) setAllocations(d.allocations);
        if (view === "startup" && d.startup) setStartup(d.startup);
        if (view === "activity" && d.items) setActivity(d.items);
      });
    return () => {
      cancelled = true;
    };
  }, [activeServer.hasToken, activeServer.id, initialTab]);

  useEffect(() => {
    if (logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
    }
  }, [logs]);

  async function sendPower(signal: "start" | "restart" | "stop") {
    setConfirmStop(false);
    setToast(null);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ event: "set state", args: [signal] }));
      setToast({ text: `Power "${signal}" sent via live socket.`, tone: "green" });
      return;
    }
    setActionBusy(true);
    const res = await postPanelOp({ op: "power", signal });
    setActionBusy(false);
    setToast(res.ok ? { text: `Power "${signal}" accepted.`, tone: "green" } : { text: res.error || "Power action failed.", tone: "red" });
  }

  async function sendCommand(e: React.FormEvent) {
    e.preventDefault();
    const cmd = commandInput.trim();
    if (!cmd) return;
    setCommandInput("");
    setLogs((prev) => [...prev.slice(-240), `> ${cmd}`]);

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ event: "command", args: [cmd] }));
      return;
    }

    const res = await postPanelOp({ op: "command", command: cmd });
    if (!res.ok) {
      setToast({ text: res.error || "Command failed.", tone: "red" });
      return;
    }
    window.setTimeout(() => {
      void fetch(`/api/servers/${encodeURIComponent(activeServer.id)}/panel?view=logs`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { logs?: string[] } | null) => {
          if (d?.logs && d.logs.length > 0) setLogs(d.logs);
        });
    }, 600);
  }

  const limits = meta?.attributes?.limits;
  const stats = usage?.attributes?.resources;
  const rawState = usage?.attributes?.current_state;
  const status = stateBadge(rawState, activeServer.hasToken);

  const defaultAlloc = allocations?.find((a) => a.attributes.is_default) || allocations?.[0];
  const resolvedAddress =
    activeServer.address ||
    (defaultAlloc ? `${defaultAlloc.attributes.ip_alias || defaultAlloc.attributes.ip}:${defaultAlloc.attributes.port}` : undefined);

  const cpuVal = typeof stats?.cpu_absolute === "number" ? `${stats.cpu_absolute.toFixed(2)}%` : "Unavailable";
  const cpuPct =
    typeof stats?.cpu_absolute === "number"
      ? limits?.cpu && limits.cpu > 0
        ? (stats.cpu_absolute / limits.cpu) * 100
        : stats.cpu_absolute
      : null;
  const memPct =
    typeof stats?.memory_bytes === "number" && limits?.memory && limits.memory > 0
      ? (stats.memory_bytes / (limits.memory * 1048576)) * 100
      : null;
  const diskPct =
    typeof stats?.disk_bytes === "number" && limits?.disk && limits.disk > 0
      ? (stats.disk_bytes / (limits.disk * 1048576)) * 100
      : null;

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-[#1f2436] bg-[#06070b]/95 backdrop-blur-md lg:flex">
        <div className="flex h-14 items-center gap-2.5 border-b border-[#1f2436] px-4">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-teal-500/40 bg-teal-500/15 text-teal-300">
            <Gamepad2 className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <span className="block truncate text-sm font-bold tracking-wide text-white">PTERO-FLY</span>
            <span className="block text-[10px] font-medium uppercase tracking-widest text-slate-400">
              Minecraft Panel
            </span>
          </div>
        </div>

        <nav aria-label="Sidebar navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-4 scrollbar">
          {allowedTabs.map((tabId) => {
            const active = activeTab === tabId;
            return (
              <button
                key={tabId}
                type="button"
                onClick={() => switchTab(tabId)}
                aria-current={active ? "page" : undefined}
                className={`flex h-10 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-left text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 ${
                  active
                    ? "bg-gradient-to-r from-teal-600/90 to-teal-500/75 text-white shadow-md shadow-teal-950/50"
                    : "text-slate-300 hover:bg-white/[0.05] hover:text-white"
                }`}
              >
                <span className={active ? "text-white" : "text-slate-400"}>{navIconMap[tabId]}</span>
                <span>{navLabels[tabId]}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#1f2436] p-3">
          {userEmail && (
            <p className="mb-2 truncate px-1 text-xs text-slate-400" title={userEmail}>
              {userEmail}
            </p>
          )}
          <form action={logout}>
            <Button type="submit" variant="default" size="sm" className="w-full justify-start">
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Logout</span>
            </Button>
          </form>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-[#1f2436] bg-[#07080d]/85 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-teal-500/40 bg-teal-500/15 text-teal-300 lg:hidden">
              <Gamepad2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="truncate text-sm font-semibold text-white">{serverName}</span>
            <Badge tone={activeServer.role === "owner" ? "purple" : activeServer.role === "operator" ? "amber" : "neutral"}>
              {activeServer.role.toUpperCase()}
            </Badge>
            {activeServer.hasToken && (
              <Badge tone={wsConnected ? "green" : autoLive ? "teal" : "neutral"} className="hidden sm:inline-flex">
                <Wifi className="h-3 w-3" aria-hidden="true" />
                <span>{wsConnected ? "Socket · Live" : autoLive ? "Live · 1.5s" : "Paused"}</span>
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2">
            {servers.length > 1 && (
              <div className="hidden items-center gap-1.5 md:flex">
                {servers.map((srv) => (
                  <Link
                    key={srv.id}
                    href={`/?server=${encodeURIComponent(srv.id)}&tab=${activeTab}`}
                    className={`inline-flex h-8 cursor-pointer items-center rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                      srv.id === activeServer.id
                        ? "border-teal-500/50 bg-teal-600/20 text-teal-200"
                        : "border-[#272d40] bg-[#131722] text-slate-300 hover:text-white"
                    }`}
                  >
                    {srv.name}
                  </Link>
                ))}
              </div>
            )}
            <form action={logout} className="lg:hidden">
              <Button type="submit" variant="default" size="sm" aria-label="Sign out">
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </form>
          </div>
        </header>

        {/* Mobile Nav */}
        <nav
          aria-label="Mobile navigation"
          className="flex items-center gap-1.5 overflow-x-auto border-b border-[#1f2436] bg-[#080a10]/90 px-4 py-2 scrollbar lg:hidden"
        >
          {allowedTabs.map((tabId) => {
            const active = activeTab === tabId;
            return (
              <button
                key={tabId}
                type="button"
                onClick={() => switchTab(tabId)}
                className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                  active ? "bg-teal-600 text-white" : "border border-[#23283b] bg-[#111520] text-slate-300"
                }`}
              >
                {navIconMap[tabId]}
                <span>{navLabels[tabId]}</span>
              </button>
            );
          })}
        </nav>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          {toast && (
            <div
              role="status"
              className={`mb-4 flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs ${
                toast.tone === "green"
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
                  : "border-rose-500/35 bg-rose-500/10 text-rose-200"
              }`}
            >
              <span>{toast.text}</span>
              <button type="button" onClick={() => setToast(null)} className="cursor-pointer underline">
                Dismiss
              </button>
            </div>
          )}

          {activeTab === "home" && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-white">Your Minecraft Servers</h1>
                  <p className="text-sm text-slate-400">Select a server to open live console, files, plugins, and controls.</p>
                </div>
                <Button type="button" variant="teal" size="sm" className="rounded-full px-4" onClick={() => switchTab("add")}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Server</span>
                </Button>
              </div>

              <div className="space-y-3">
                {servers.map((srv) => {
                  const isCurrent = srv.id === activeServer.id;
                  return (
                    <div
                      key={srv.id}
                      onClick={() => {
                        if (isCurrent) switchTab("terminal");
                        else router.push(`/?server=${encodeURIComponent(srv.id)}&tab=terminal`);
                      }}
                      className="group relative flex cursor-pointer flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-[#23283b] bg-[#0e111a]/90 p-4 pl-5 shadow-lg shadow-black/25 backdrop-blur-md transition-colors hover:border-teal-500/45 hover:bg-[#131724] md:flex-row md:items-center"
                    >
                      <span
                        className={`absolute bottom-0 left-0 top-0 w-1 ${
                          isCurrent && status.tone === "green"
                            ? "bg-emerald-500"
                            : isCurrent && status.tone === "red"
                            ? "bg-rose-500"
                            : "bg-teal-500"
                        }`}
                        aria-hidden="true"
                      />
                      <div className="flex items-center gap-3.5">
                        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#272d40] bg-[#141926] text-teal-300">
                          <ServerIcon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-base font-semibold text-white">{isCurrent ? serverName : srv.name}</span>
                            <Badge tone={srv.role === "owner" ? "purple" : "amber"}>{srv.role}</Badge>
                          </div>
                          <p className="font-mono text-xs text-slate-400">{srv.address || srv.identifier}</p>
                        </div>
                      </div>

                      {isCurrent && (
                        <div className="grid grid-cols-3 gap-5 text-right font-mono text-xs tabular-nums">
                          <div>
                            <p className="text-slate-400">CPU</p>
                            <p className="text-sm font-semibold text-white">{cpuVal}</p>
                          </div>
                          <div>
                            <p className="text-slate-400">Memory</p>
                            <p className="text-sm font-semibold text-white">{formatGiB(stats?.memory_bytes)}</p>
                          </div>
                          <div>
                            <p className="text-slate-400">Disk</p>
                            <p className="text-sm font-semibold text-white">{formatGiB(stats?.disk_bytes)}</p>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <SystemStatusPanel
                server={{ ...activeServer, name: serverName, address: resolvedAddress }}
                hasToken={activeServer.hasToken}
                meta={meta}
                usage={usage}
                apiLatencyMs={latencyMs}
                startup={startup}
                allocations={allocations}
                samples={samples}
              />
            </div>
          )}

          {activeTab === "terminal" && (
            <div className="space-y-4">
              <Panel className="p-4 sm:p-5">
                <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="inline-flex items-center gap-2 rounded-xl border border-[#272d40] bg-[#0a0d14] px-3 py-2">
                      <Fingerprint className="h-4 w-4 text-teal-400" aria-hidden="true" />
                      <div>
                        <span className="block text-[10px] uppercase tracking-wider text-slate-400">Server ID</span>
                        <span className="font-mono text-xs font-semibold text-white">{activeServer.identifier}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          status.tone === "green"
                            ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
                            : status.tone === "amber"
                            ? "bg-amber-400"
                            : status.tone === "red"
                            ? "bg-rose-500"
                            : "bg-slate-500"
                        }`}
                        aria-hidden="true"
                      />
                      <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">{serverName}</h1>
                      <Badge tone={status.tone}>{status.label}</Badge>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeServer.hasToken && (
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        onClick={() => setAutoLive((v) => !v)}
                        aria-pressed={autoLive}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${autoLive ? "bg-emerald-400 motion-safe:animate-pulse" : "bg-slate-500"}`}
                          aria-hidden="true"
                        />
                        <span>{wsConnected ? "Socket Live" : autoLive ? "Live · 1.5s" : "Paused"}</span>
                        {autoLive ? <Pause className="h-3 w-3" aria-hidden="true" /> : <Play className="h-3 w-3" aria-hidden="true" />}
                      </Button>
                    )}

                    {perms.includes("power.start") && (
                      <Button
                        type="button"
                        variant="emerald"
                        size="sm"
                        className="h-9 rounded-full px-4"
                        disabled={actionBusy || rawState === "running"}
                        onClick={() => void sendPower("start")}
                      >
                        <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        <span className="hidden sm:inline">Start</span>
                      </Button>
                    )}
                    {perms.includes("power.restart") && (
                      <Button
                        type="button"
                        variant="amber"
                        size="sm"
                        className="h-9 rounded-full px-4"
                        disabled={actionBusy}
                        onClick={() => void sendPower("restart")}
                      >
                        <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="hidden sm:inline">Restart</span>
                      </Button>
                    )}
                    {perms.includes("power.stop") && !confirmStop && (
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        className="h-9 rounded-full px-4"
                        disabled={actionBusy || rawState === "offline"}
                        onClick={() => setConfirmStop(true)}
                      >
                        <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                        <span className="hidden sm:inline">Stop</span>
                      </Button>
                    )}
                    {confirmStop && (
                      <div className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/45 bg-rose-950/60 px-2.5 py-1">
                        <span className="text-xs text-rose-200">Stop?</span>
                        <Button type="button" variant="danger" size="sm" className="h-7 rounded-full px-3" onClick={() => void sendPower("stop")}>
                          Confirm
                        </Button>
                        <Button type="button" variant="ghost" size="sm" className="h-7 rounded-full px-2" onClick={() => setConfirmStop(false)}>
                          Cancel
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </Panel>

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
                <div className="flex flex-col overflow-hidden rounded-2xl border border-[#23283b] bg-[#07090f]/95 shadow-xl shadow-black/40 backdrop-blur-md xl:col-span-9">
                  <div className="flex items-center justify-between gap-2 border-b border-[#1d2233] bg-[#0b0e17] px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" aria-hidden="true" />
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" aria-hidden="true" />
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" aria-hidden="true" />
                      <span className="ml-2 font-mono text-xs text-slate-400">
                        container@ptero-fly ~ {wsConnected ? "live console stream" : "console"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void fetch(`/api/servers/${encodeURIComponent(activeServer.id)}/panel?view=logs`, { cache: "no-store" })
                          .then((r) => (r.ok ? r.json() : null))
                          .then((d: { logs?: string[] } | null) => {
                            if (d?.logs) setLogs(d.logs);
                          });
                      }}
                      className="inline-flex cursor-pointer items-center gap-1 text-xs text-teal-300 hover:text-teal-200"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      <span>Reload Logs</span>
                    </button>
                  </div>

                  <div ref={logBoxRef} className="h-[340px] overflow-y-auto p-4 font-mono text-xs leading-6 text-slate-200 scrollbar sm:h-[380px]">
                    {logs.map((line, idx) => (
                      <div
                        key={`${idx}-${line.slice(0, 12)}`}
                        className={
                          line.startsWith(">")
                            ? "text-teal-300"
                            : /warn|error|exception/i.test(line)
                            ? "text-amber-300"
                            : "text-slate-200"
                        }
                      >
                        {line}
                      </div>
                    ))}
                  </div>

                  {perms.includes("console.send") && activeServer.hasToken && (
                    <div className="border-t border-[#1d2233] bg-[#0b0e17] p-3">
                      <div className="mb-2 flex flex-wrap items-center gap-1.5">
                        {["list", "tps", "save-all", "whitelist list"].map((cmd) => (
                          <button
                            key={cmd}
                            type="button"
                            onClick={() => setCommandInput(cmd)}
                            className="cursor-pointer rounded-md border border-[#23283b] bg-[#121623] px-2 py-0.5 font-mono text-[11px] text-slate-300 hover:border-teal-500/45 hover:text-white"
                          >
                            {cmd}
                          </button>
                        ))}
                      </div>
                      <form onSubmit={sendCommand} className="flex flex-col gap-2 sm:flex-row">
                        <div className="flex flex-1 items-center rounded-xl border border-[#272d40] bg-[#06080d] px-3 focus-within:border-teal-500 focus-within:ring-2 focus-within:ring-teal-500/25">
                          <span className="mr-2 font-mono text-sm font-semibold text-teal-400">&raquo;</span>
                          <input
                            value={commandInput}
                            onChange={(e) => setCommandInput(e.target.value)}
                            placeholder="Type a command..."
                            maxLength={512}
                            required
                            className="h-10 w-full bg-transparent font-mono text-sm text-white placeholder:text-slate-500 focus:outline-none"
                          />
                        </div>
                        <Button type="submit" variant="teal" className="h-10 px-4">
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Send</span>
                        </Button>
                      </form>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:col-span-3 xl:grid-cols-1">
                  {[
                    { icon: <Globe className="h-4 w-4 text-teal-300" />, label: "Address", val: resolvedAddress || "Unavailable", copy: resolvedAddress },
                    { icon: <Clock className="h-4 w-4 text-violet-300" />, label: "Uptime", val: stats?.uptime ? formatUptime(stats.uptime) : "Offline" },
                    { icon: <Cpu className="h-4 w-4 text-teal-300" />, label: "CPU Load", val: cpuVal, sub: typeof limits?.cpu === "number" ? `${limits.cpu}%` : undefined, pct: cpuPct },
                    { icon: <MemoryStick className="h-4 w-4 text-violet-300" />, label: "Memory", val: formatGiB(stats?.memory_bytes), sub: typeof limits?.memory === "number" ? formatLimitGiB(limits.memory) : undefined, pct: memPct },
                    { icon: <HardDrive className="h-4 w-4 text-sky-300" />, label: "Disk", val: formatGiB(stats?.disk_bytes), sub: typeof limits?.disk === "number" ? formatLimitGiB(limits.disk) : undefined, pct: diskPct },
                    { icon: <ArrowDownToLine className="h-4 w-4 text-emerald-300" />, label: "Inbound", val: typeof stats?.network_rx_bytes === "number" ? fmtNet(stats.network_rx_bytes) : "0 B" },
                    { icon: <ArrowUpFromLine className="h-4 w-4 text-amber-300" />, label: "Outbound", val: typeof stats?.network_tx_bytes === "number" ? fmtNet(stats.network_tx_bytes) : "0 B" },
                  ].map((tile) => (
                    <div key={tile.label} className="rounded-xl border border-[#23283b] bg-[#0e111a]/90 p-3.5 backdrop-blur-md">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#272d40] bg-[#141926]">
                            {tile.icon}
                          </span>
                          <div className="min-w-0">
                            <p className="text-[11px] uppercase tracking-wider text-slate-400">{tile.label}</p>
                            <p className="truncate font-mono text-sm font-semibold text-white tabular-nums">
                              {tile.val}
                              {tile.sub && <span className="ml-1 text-xs font-normal text-slate-400">/ {tile.sub}</span>}
                            </p>
                          </div>
                        </div>
                        {tile.copy && <CopyButton value={tile.copy} label={tile.label} compact />}
                      </div>
                      {typeof tile.pct === "number" && (
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                          <div className="h-full rounded-full bg-teal-400 transition-all duration-300" style={{ width: `${Math.min(100, Math.max(0, tile.pct))}%` }} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <TelemetryCharts
                samples={samples}
                cpuLimit={limits?.cpu}
                memoryLimitMiB={limits?.memory}
                currentCpu={cpuVal}
                currentMemoryLabel={formatGiB(stats?.memory_bytes)}
                currentNetworkLabel={typeof stats?.network_rx_bytes === "number" ? fmtNet(stats.network_rx_bytes) : "0 KiB"}
              />
            </div>
          )}

          {activeTab === "status" && (
            <SystemStatusPanel
              server={{ ...activeServer, name: serverName, address: resolvedAddress }}
              hasToken={activeServer.hasToken}
              meta={meta}
              usage={usage}
              apiLatencyMs={latencyMs}
              startup={startup}
              allocations={allocations}
              samples={samples}
            />
          )}

          {activeTab === "files" && (
            <InteractiveFilesTab
              serverId={activeServer.id}
              dir={dir}
              items={files}
              loading={tabLoading}
              canEdit={canEditFiles}
              onNavigate={(nextDir) => {
                setDir(nextDir);
                setFiles(null);
                void fetchTabView("files", `&dir=${encodeURIComponent(nextDir)}`).then((d) => {
                  if (d?.items) setFiles(d.items);
                });
              }}
              onRefresh={() => {
                void fetchTabView("files", `&dir=${encodeURIComponent(dir)}`).then((d) => {
                  if (d?.items) setFiles(d.items);
                });
              }}
              onPost={postPanelOp}
            />
          )}

          {activeTab === "plugins" && <PluginsTab items={plugins || undefined} />}

          {activeTab === "schedules" && (
            <InteractiveSchedulesTab
              schedules={schedules}
              loading={tabLoading}
              canEdit={canManage}
              onRefresh={() => {
                void fetchTabView("schedules").then((d) => {
                  if (d?.schedules) setSchedules(d.schedules);
                });
              }}
              onPost={postPanelOp}
            />
          )}

          {activeTab === "users" && <UsersTab serverId={activeServer.id} />}

          {activeTab === "backups" && (
            <InteractiveBackupsTab
              serverId={activeServer.id}
              items={backups}
              loading={tabLoading}
              canCreate={perms.includes("backups.create")}
              onRefresh={() => {
                void fetchTabView("backups").then((d) => {
                  if (d?.items) setBackups(d.items);
                });
              }}
              onPost={postPanelOp}
            />
          )}

          {activeTab === "network" && (
            <InteractiveNetworkTab
              allocations={allocations}
              address={resolvedAddress}
              loading={tabLoading}
              canEdit={canManage}
              onRefresh={() => {
                void fetchTabView("network").then((d) => {
                  if (d?.allocations) setAllocations(d.allocations);
                });
              }}
              onPost={postPanelOp}
            />
          )}

          {activeTab === "startup" && (
            <InteractiveStartupTab
              startup={startup}
              fallbackInvocation={meta?.attributes?.invocation}
              fallbackVersion={activeServer.version}
              loading={tabLoading}
              canEdit={canManage}
              onRefresh={() => {
                void fetchTabView("startup").then((d) => {
                  if (d?.startup) setStartup(d.startup);
                });
              }}
              onPost={postPanelOp}
            />
          )}

          {activeTab === "settings" && (
            <InteractiveSettingsTab
              server={{ ...activeServer, name: serverName }}
              meta={meta}
              canEdit={canManage}
              onPost={postPanelOp}
              onRenamed={(newName) => setServerName(newName)}
            />
          )}

          {activeTab === "activity" && (
            <InteractiveActivityTab
              items={activity}
              loading={tabLoading}
              onRefresh={() => {
                void fetchTabView("activity").then((d) => {
                  if (d?.items) setActivity(d.items);
                });
              }}
            />
          )}

          {activeTab === "add" && <AddServerPanel />}
        </main>
      </div>
    </div>
  );
}
