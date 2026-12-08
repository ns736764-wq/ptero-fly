"use client";

import dynamic from "next/dynamic";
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
  Database,
  Fingerprint,
  Folder,
  Globe,
  HardDrive,
  Home,
  Image as ImageIcon,
  KeyRound,
  Layers,
  LogOut,
  MemoryStick,
  Network,
  Package,
  Palette,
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
  UserCheck,
  Users,
  Wifi,
} from "lucide-react";
import { logout } from "@/app/actions";
import { rolePermissions } from "@/lib/permissions";
import { type AccountSnapshot } from "./account-tab";
import { CopyButton } from "./copy-button";
import { type PlayersSnapshot, type WorldSettingsData } from "./minecraft-tools-tabs";
import { WorkspaceAuthenticatorButton } from "./mfa-security";
import { type NavTabId } from "./panel-shell";
import { SkyPanelLogo } from "./sky-panel-logo";
import type { SafeServer } from "./ptero-tabs";
import type { TelemetrySample } from "./telemetry-charts";
import { Badge, Button, Panel } from "./ui";
import {
  formatGiB,
  formatLimitGiB,
  formatUptime,
  stateBadge,
  SystemStatusPanel,
  type ActivityItem,
  type AllocationItem,
  type DatabaseItem,
  type ProviderItem,
  type ScheduleItem,
  type ServerMeta,
  type ServerUsage,
  type StartupData,
  type SubuserItem,
} from "./workspace-views";

const PluginsManager = dynamic(() => import("./plugins-manager").then((m) => m.PluginsManager));
const TelemetryCharts = dynamic(() => import("./telemetry-charts").then((m) => m.TelemetryCharts), { ssr: false });
const AddServerPanel = dynamic(() => import("./workspace-views").then((m) => m.AddServerPanel));
const InteractiveFilesTab = dynamic(() => import("./ptero-tabs").then((m) => m.InteractiveFilesTab));
const InteractiveBackupsTab = dynamic(() => import("./ptero-tabs").then((m) => m.InteractiveBackupsTab));
const InteractiveSchedulesTab = dynamic(() => import("./ptero-tabs").then((m) => m.InteractiveSchedulesTab));
const InteractiveNetworkTab = dynamic(() => import("./ptero-tabs").then((m) => m.InteractiveNetworkTab));
const InteractiveStartupTab = dynamic(() => import("./ptero-tabs").then((m) => m.InteractiveStartupTab));
const InteractiveSettingsTab = dynamic(() => import("./ptero-tabs").then((m) => m.InteractiveSettingsTab));
const InteractiveActivityTab = dynamic(() => import("./ptero-tabs").then((m) => m.InteractiveActivityTab));
const InteractiveSubusersTab = dynamic(() => import("./ptero-tabs").then((m) => m.InteractiveSubusersTab));
const InteractiveDatabasesTab = dynamic(() => import("./ptero-tabs").then((m) => m.InteractiveDatabasesTab));
const InteractiveAccountTab = dynamic(() => import("./account-tab").then((m) => m.InteractiveAccountTab));
const InteractivePlayersTab = dynamic(() =>
  import("./minecraft-tools-tabs").then((m) => m.InteractivePlayersTab)
);
const InteractiveMotdTab = dynamic(() =>
  import("./minecraft-tools-tabs").then((m) => m.InteractiveMotdTab)
);
const InteractiveWorldSettingsTab = dynamic(() =>
  import("./minecraft-tools-tabs").then((m) => m.InteractiveWorldSettingsTab)
);
const InteractiveIconTab = dynamic(() =>
  import("./minecraft-tools-tabs").then((m) => m.InteractiveIconTab)
);
const InteractiveVersionsTab = dynamic(() =>
  import("./minecraft-tools-tabs").then((m) => m.InteractiveVersionsTab)
);

function stripAnsi(input: string) {
  return input.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "").replace(/\r/g, "");
}

function fmtNet(bytes: number) {
  if (bytes >= 1073741824) return `${(bytes / 1073741824).toFixed(2)} GiB`;
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MiB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(2)} KiB`;
  return `${bytes} Bytes`;
}

type CachedServerSnapshot = {
  meta?: ServerMeta | null;
  usage?: ServerUsage | null;
  latencyMs?: number | null;
  files?: ProviderItem[] | null;
  plugins?: ProviderItem[] | null;
  backups?: ProviderItem[] | null;
  schedules?: ScheduleItem[] | null;
  allocations?: AllocationItem[] | null;
  startup?: StartupData | null;
  activity?: ActivityItem[] | null;
  subusers?: SubuserItem[] | null;
  databases?: DatabaseItem[] | null;
  logs?: string[];
};

const navIconMap: Record<NavTabId, React.ReactNode> = {
  home: <Home className="h-4 w-4" aria-hidden="true" />,
  terminal: <Terminal className="h-4 w-4" aria-hidden="true" />,
  status: <ServerCog className="h-4 w-4" aria-hidden="true" />,
  players: <UserCheck className="h-4 w-4" aria-hidden="true" />,
  files: <Folder className="h-4 w-4" aria-hidden="true" />,
  plugins: <Package className="h-4 w-4" aria-hidden="true" />,
  motd: <Palette className="h-4 w-4" aria-hidden="true" />,
  world: <Globe className="h-4 w-4" aria-hidden="true" />,
  icon: <ImageIcon className="h-4 w-4" aria-hidden="true" />,
  versions: <Layers className="h-4 w-4" aria-hidden="true" />,
  schedules: <CalendarClock className="h-4 w-4" aria-hidden="true" />,
  users: <Users className="h-4 w-4" aria-hidden="true" />,
  backups: <Archive className="h-4 w-4" aria-hidden="true" />,
  databases: <Database className="h-4 w-4" aria-hidden="true" />,
  network: <Network className="h-4 w-4" aria-hidden="true" />,
  startup: <Sliders className="h-4 w-4" aria-hidden="true" />,
  settings: <Settings className="h-4 w-4" aria-hidden="true" />,
  account: <KeyRound className="h-4 w-4" aria-hidden="true" />,
  activity: <Activity className="h-4 w-4" aria-hidden="true" />,
  add: <PlusCircle className="h-4 w-4" aria-hidden="true" />,
};

const navLabels: Record<NavTabId, string> = {
  home: "Home",
  terminal: "Terminal",
  status: "System Status",
  players: "Players",
  files: "Files",
  plugins: "Plugins",
  motd: "MOTD Maker",
  world: "World Settings",
  icon: "Server Icon",
  versions: "Versions",
  schedules: "Schedules",
  users: "Subusers",
  backups: "Backups",
  databases: "Databases",
  network: "Network",
  startup: "Startup",
  settings: "Settings",
  account: "Account & SSH",
  activity: "Audit Log",
  add: "Add Server",
};

export function PteroWorkspace({
  servers,
  selectedId,
  initialTab,
  userId,
  userEmail,
}: {
  servers: SafeServer[];
  selectedId: string;
  initialTab: NavTabId;
  userId: string;
  userEmail?: string;
}) {
  const router = useRouter();
  const activeServer = servers.find((s) => s.id === selectedId) || servers[0];
  const cacheKey = `ptero_cache_v1_${userId}:${activeServer.id}:${activeServer.role}`;

  const [serverName, setServerName] = useState(activeServer.name);
  const [activeTab, setActiveTab] = useState<NavTabId>(initialTab);
  const [sidebarSession, setSidebarSession] = useState(0);

  const [meta, setMeta] = useState<ServerMeta | null>(null);
  const [usage, setUsage] = useState<ServerUsage | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [samples, setSamples] = useState<TelemetrySample[]>([]);

  const [streamMode, setStreamMode] = useState<"connecting" | "websocket" | "poll" | "paused">("connecting");
  const [autoLive, setAutoLive] = useState(true);
  const [logs, setLogs] = useState<string[]>([
    `[Sky-Panel]: Streaming console & live telemetry for ${activeServer.name} (#${activeServer.identifier})…`,
  ]);
  const [commandInput, setCommandInput] = useState("");
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [autoScroll, setAutoScroll] = useState(true);
  const [confirmStop, setConfirmStop] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: "green" | "red" } | null>(null);

  const [dir, setDir] = useState("/");
  const [files, setFiles] = useState<ProviderItem[] | null>(null);
  const [plugins, setPlugins] = useState<ProviderItem[] | null>(null);
  const [backups, setBackups] = useState<ProviderItem[] | null>(null);
  const [schedules, setSchedules] = useState<ScheduleItem[] | null>(null);
  const [allocations, setAllocations] = useState<AllocationItem[] | null>(null);
  const [startup, setStartup] = useState<StartupData | null>(null);
  const [activity, setActivity] = useState<ActivityItem[] | null>(null);
  const [subusers, setSubusers] = useState<SubuserItem[] | null>(null);
  const [databases, setDatabases] = useState<DatabaseItem[] | null>(null);
  const [accountData, setAccountData] = useState<AccountSnapshot | null>(null);
  const [playersData, setPlayersData] = useState<PlayersSnapshot | null>(null);
  const [motdData, setMotdData] = useState<{ motd: string; serverName?: string; maxPlayers?: number } | null>(null);
  const [worldData, setWorldData] = useState<WorldSettingsData | null>(null);
  const [iconMeta, setIconMeta] = useState<{ exists: boolean; size: number | null } | null>(null);
  const [accountActivityPage, setAccountActivityPage] = useState(1);
  const [activityPage, setActivityPage] = useState(1);
  const [activityTotalPages, setActivityTotalPages] = useState(1);
  const [tabLoading, setTabLoading] = useState(false);

  const logBoxRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const dirReqIdRef = useRef(0);
  const refreshBackupsRef = useRef<() => void>(() => {});
  const perms = rolePermissions[activeServer.role];
  const canEditFiles = perms.includes("files.edit");
  const canManage = perms.includes("users.manage");

  const saveSnapshot = useCallback(
    (patch: Partial<CachedServerSnapshot>) => {
      try {
        const raw = window.localStorage.getItem(cacheKey);
        if (raw === null) return; // Logout may have removed it while a tab request was pending.
        const existing = JSON.parse(raw) as CachedServerSnapshot & { databases?: unknown };
        delete existing.databases;
        const { databases: _omitDb, ...safePatch } = patch;
        void _omitDb;
        window.localStorage.setItem(cacheKey, JSON.stringify({ ...existing, ...safePatch }));
      } catch {
        // Ignore storage quota issues
      }
    },
    [cacheKey]
  );

  const allowedTabs: NavTabId[] = [
    "home",
    "terminal",
    "status",
    ...(activeServer.hasToken
      ? (["players", "files", "plugins", "motd", "world", "icon", "schedules", "backups", "network"] as NavTabId[])
      : []),
    ...(activeServer.hasToken && canManage
      ? ([
          "versions",
          "databases",
          "startup",
          "users",
          ...(activeServer.source === "connected" ? (["account"] as NavTabId[]) : []),
        ] as NavTabId[])
      : []),
    "settings",
    ...(activeServer.hasToken ? (["activity"] as NavTabId[]) : []),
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

  const switchTab = useCallback(
    (next: NavTabId) => {
      if ((activeTab === "home" || activeTab === "add") && next !== "home" && next !== "add") {
        setSidebarSession((s) => s + 1);
      }
      setActiveTab(next);
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", `/?server=${encodeURIComponent(activeServer.id)}&tab=${next}`);
      }
      if (!activeServer.hasToken) return;
      if (next === "files" && files === null) {
        void fetchTabView("files", `&dir=${encodeURIComponent(dir)}`).then((d) => {
          if (d?.items) {
            setFiles(d.items);
            if (dir === "/") saveSnapshot({ files: d.items });
          }
        });
      } else if (next === "plugins" && plugins === null) {
        void fetchTabView("plugins").then((d) => {
          if (d?.items) {
            setPlugins(d.items);
            saveSnapshot({ plugins: d.items });
          }
        });
      } else if (next === "backups") {
        void fetchTabView("backups").then((d) => {
          if (d?.items) {
            setBackups(d.items);
            saveSnapshot({ backups: d.items });
          }
        });
        if (schedules === null) {
          void fetchTabView("schedules").then((d) => {
            if (d?.schedules) {
              setSchedules(d.schedules);
              saveSnapshot({ schedules: d.schedules });
            }
          });
        }
      } else if (next === "schedules" && schedules === null) {
        void fetchTabView("schedules").then((d) => {
          if (d?.schedules) {
            setSchedules(d.schedules);
            saveSnapshot({ schedules: d.schedules });
          }
        });
      } else if (next === "network" && allocations === null) {
        void fetchTabView("network").then((d) => {
          if (d?.allocations) {
            setAllocations(d.allocations);
            saveSnapshot({ allocations: d.allocations });
          }
        });
      } else if (canManage && (next === "startup" || next === "status") && startup === null) {
        void fetchTabView("startup").then((d) => {
          if (d?.startup) {
            setStartup(d.startup);
            saveSnapshot({ startup: d.startup });
          }
        });
      } else if (next === "activity" && activity === null) {
        void fetchTabView("activity", `&page=${activityPage}`).then((d) => {
          if (d?.items) {
            setActivity(d.items);
            if (d.pagination?.total_pages) setActivityTotalPages(d.pagination.total_pages);
            saveSnapshot({ activity: d.items });
          }
        });
      } else if (next === "users" && subusers === null) {
        void fetchTabView("subusers").then((d) => {
          if (d?.subusers) {
            setSubusers(d.subusers);
            saveSnapshot({ subusers: d.subusers });
          }
        });
      } else if (next === "databases" && databases === null) {
        void fetchTabView("databases").then((d) => {
          if (d?.databases) {
            setDatabases(d.databases);
          }
        });
      } else if (next === "account" && canManage && accountData === null) {
        void fetchTabView("account", `&page=${accountActivityPage}`).then((d) => {
          if (d) {
            setAccountData({
              account: d.account ?? null,
              sshKeys: d.sshKeys ?? null,
              accountActivity: d.accountActivity ?? null,
              activityPagination: d.activityPagination ?? null,
              errors: d.errors,
            });
          }
        });
      } else if (next === "players" && playersData === null) {
        void fetchTabView("players").then((d) => {
          if (d) setPlayersData(d as PlayersSnapshot);
        });
      } else if (next === "motd" && motdData === null) {
        void fetchTabView("motd").then((d) => {
          if (d && typeof d.motd === "string") {
            setMotdData({ motd: d.motd, serverName: d.serverName, maxPlayers: d.maxPlayers });
          }
        });
      } else if (next === "world" && worldData === null) {
        void fetchTabView("worldSettings").then((d) => {
          if (d?.settings) {
            setWorldData(d.settings as WorldSettingsData);
          }
        });
      } else if (next === "icon" && iconMeta === null) {
        void fetchTabView("serverIcon").then((d) => {
          if (d) setIconMeta({ exists: Boolean(d.exists), size: typeof d.size === "number" ? d.size : null });
        });
      } else if (next === "versions" && canManage) {
        if (startup === null) {
          void fetchTabView("startup").then((d) => {
            if (d?.startup) {
              setStartup(d.startup);
              saveSnapshot({ startup: d.startup });
            }
          });
        }
        if (files === null) {
          void fetchTabView("files", "&dir=%2F").then((d) => {
            if (d?.items) setFiles(d.items);
          });
        }
      }
    },
    [
      accountActivityPage,
      accountData,
      activeServer.hasToken,
      activeServer.id,
      activeTab,
      activity,
      activityPage,
      allocations,
      canManage,
      databases,
      dir,
      fetchTabView,
      files,
      worldData,
      iconMeta,
      motdData,
      playersData,
      plugins,
      saveSnapshot,
      schedules,
      startup,
      subusers,
    ]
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

  // Instant 0ms hydrate from localStorage + parallel background prefetch of all tabs
  useEffect(() => {
    let cancelled = false;
    try {
      const raw = window.localStorage.getItem(cacheKey);
      if (raw === null) window.localStorage.setItem(cacheKey, "{}");
      if (raw) {
        const snap = JSON.parse(raw) as CachedServerSnapshot & { databases?: unknown };
        if ("databases" in snap) {
          delete snap.databases;
          window.localStorage.setItem(cacheKey, JSON.stringify(snap));
        }
        queueMicrotask(() => {
          if (cancelled) return;
          if (snap.meta) {
            setMeta(snap.meta);
            if (snap.meta.attributes?.name) setServerName(snap.meta.attributes.name);
          }
          if (snap.usage) setUsage(snap.usage);
          if (typeof snap.latencyMs === "number") setLatencyMs(snap.latencyMs);
          if (snap.files) setFiles(snap.files);
          if (snap.plugins) setPlugins(snap.plugins);
          if (snap.backups) setBackups(snap.backups);
          if (snap.schedules) setSchedules(snap.schedules);
          if (snap.allocations) setAllocations(snap.allocations);
          if (snap.startup) setStartup(snap.startup);
          if (snap.activity) setActivity(snap.activity);
          if (snap.subusers) setSubusers(snap.subusers);
          if (snap.logs && snap.logs.length > 0) setLogs(snap.logs);
        });
      }
    } catch {
      // Ignore invalid cache
    }

    if (!activeServer.hasToken) return;

    const base = `/api/servers/${encodeURIComponent(activeServer.id)}/panel`;

    // Single batched bootstrap request (1 auth check instead of 9)
    void fetch(`${base}?view=bootstrap`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          d: {
            meta?: ServerMeta | null;
            usage?: ServerUsage | null;
            latencyMs?: number | null;
            logs?: string[];
            files?: ProviderItem[] | null;
            plugins?: ProviderItem[] | null;
            backups?: ProviderItem[] | null;
            startup?: StartupData | null;
            schedules?: ScheduleItem[] | null;
            activity?: ActivityItem[] | null;
            subusers?: SubuserItem[] | null;
            databases?: DatabaseItem[] | null;
          } | null
        ) => {
          if (cancelled || !d) return;
          const patch: CachedServerSnapshot = {};

          if (d.meta) {
            setMeta(d.meta);
            patch.meta = d.meta;
            if (d.meta.attributes?.name) setServerName(d.meta.attributes.name);
            if (d.meta.attributes?.relationships?.allocations?.data) {
              setAllocations(d.meta.attributes.relationships.allocations.data);
              patch.allocations = d.meta.attributes.relationships.allocations.data;
            }
          }
          if (d.usage) {
            setUsage(d.usage);
            patch.usage = d.usage;
          }
          if (typeof d.latencyMs === "number") {
            setLatencyMs(d.latencyMs);
            patch.latencyMs = d.latencyMs;
          }
          if (d.logs && d.logs.length > 0) {
            setLogs(d.logs);
            patch.logs = d.logs;
          }
          if (d.files) {
            setFiles((prev) => prev ?? d.files!);
            patch.files = d.files;
          }
          if (d.plugins) {
            setPlugins(d.plugins);
            patch.plugins = d.plugins;
          }
          if (d.backups) {
            setBackups(d.backups);
            patch.backups = d.backups;
          }
          if (d.startup) {
            setStartup(d.startup);
            patch.startup = d.startup;
          }
          if (d.schedules) {
            setSchedules(d.schedules);
            patch.schedules = d.schedules;
          }
          if (d.activity) {
            setActivity(d.activity);
            patch.activity = d.activity;
          }
          if (d.subusers) {
            setSubusers(d.subusers);
            patch.subusers = d.subusers;
          }
          if (d.databases) {
            setDatabases(d.databases);
          }
          saveSnapshot(patch);
        }
      )
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [activeServer.hasToken, activeServer.id, cacheKey, saveSnapshot]);

  useEffect(() => {
    if (!activeServer.hasToken || activeTab !== "world" || worldData !== null) return;
    let cancelled = false;
    void fetch(`/api/servers/${encodeURIComponent(activeServer.id)}/panel?view=worldSettings`, {
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { settings?: WorldSettingsData } | null) => {
        if (!cancelled && d?.settings) {
          setWorldData(d.settings);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeServer.hasToken, activeServer.id, activeTab, worldData]);

  // Direct browser -> Wings WebSocket (1-hop lowest latency), with automatic SSE fallback
  useEffect(() => {
    if (!activeServer.hasToken || !autoLive) {
      return;
    }

    let disposed = false;
    let es: EventSource | null = null;
    let ws: WebSocket | null = null;
    let wsConnectTimer: ReturnType<typeof setTimeout> | null = null;

    const pushStatsSample = (msg: {
      state?: string;
      cpu?: number;
      memoryBytes?: number;
      diskBytes?: number;
      rxBytes?: number;
      txBytes?: number;
      uptime?: number;
      latencyMs?: number | null;
    }) => {
      const nextUsage: ServerUsage = {
        attributes: {
          current_state: msg.state || "running",
          resources: {
            cpu_absolute: msg.cpu ?? 0,
            memory_bytes: msg.memoryBytes ?? 0,
            disk_bytes: msg.diskBytes ?? 0,
            network_rx_bytes: msg.rxBytes ?? 0,
            network_tx_bytes: msg.txBytes ?? 0,
            uptime: msg.uptime ?? 0,
          },
        },
      };
      setUsage(nextUsage);
      if (typeof msg.latencyMs === "number") setLatencyMs(msg.latencyMs);

      const time = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      setSamples((prev) => [
        ...prev.slice(-29),
        {
          time,
          cpu: Number((msg.cpu ?? 0).toFixed(2)),
          memoryMiB: Number(((msg.memoryBytes ?? 0) / 1048576).toFixed(1)),
          rxKiB: Number(((msg.rxBytes ?? 0) / 1024).toFixed(1)),
          txKiB: Number(((msg.txBytes ?? 0) / 1024).toFixed(1)),
        },
      ]);
    };

    const startSseFallback = () => {
      if (disposed || es) return;
      setStreamMode("connecting");
      es = new EventSource(`/api/servers/${encodeURIComponent(activeServer.id)}/stream`);
      es.onmessage = (evt) => {
        if (disposed) return;
        try {
          const msg = JSON.parse(evt.data) as {
            type?: string;
            mode?: "websocket" | "poll";
            line?: string;
            state?: string;
            cpu?: number;
            memoryBytes?: number;
            diskBytes?: number;
            rxBytes?: number;
            txBytes?: number;
            uptime?: number;
            latencyMs?: number | null;
          };
          if (msg.type === "mode" && msg.mode) setStreamMode(msg.mode);
          else if (msg.type === "console" && msg.line) setLogs((prev) => [...prev.slice(-240), msg.line!]);
          else if (msg.type === "status" && msg.state) {
            setUsage((prev) => ({
              attributes: { current_state: msg.state, resources: prev?.attributes?.resources },
            }));
          } else if (msg.type === "stats") {
            pushStatsSample(msg);
          }
        } catch {}
      };
      es.onerror = () => setStreamMode("connecting");
    };

    if (!rolePermissions[activeServer.role].includes("console.send")) {
      startSseFallback();
      return () => {
        disposed = true;
        es?.close();
      };
    }

    void fetch(`/api/servers/${encodeURIComponent(activeServer.id)}/websocket`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((creds: { socket?: string; token?: string } | null) => {
        if (disposed) return;
        if (!creds?.socket || !creds?.token) {
          startSseFallback();
          return;
        }

        let opened = false;
        try {
          ws = new WebSocket(creds.socket);
          wsRef.current = ws;
        } catch {
          startSseFallback();
          return;
        }

        wsConnectTimer = setTimeout(() => {
          if (!opened && !disposed) {
            try {
              ws?.close();
            } catch {}
            wsRef.current = null;
            startSseFallback();
          }
        }, 2500);

        ws.onopen = () => {
          if (disposed) return;
          ws?.send(JSON.stringify({ event: "auth", args: [creds.token] }));
        };

        ws.onmessage = (evt) => {
          if (disposed || es) return;
          try {
            const payload = JSON.parse(String(evt.data || "{}")) as { event?: string; args?: unknown[] };
            const ev = payload.event;
            const args = Array.isArray(payload.args) ? payload.args : [];

            if (ev === "auth success") {
              opened = true;
              if (wsConnectTimer) clearTimeout(wsConnectTimer);
              setStreamMode("websocket");
              ws?.send(JSON.stringify({ event: "send logs", args: [null] }));
              ws?.send(JSON.stringify({ event: "send stats", args: [null] }));
            } else if (ev === "token expiring") {
              void fetch(`/api/servers/${encodeURIComponent(activeServer.id)}/websocket`, { cache: "no-store" })
                .then((r) => (r.ok ? r.json() : null))
                .then((next: { token?: string } | null) => {
                  if (next?.token && ws?.readyState === WebSocket.OPEN) {
                    ws.send(JSON.stringify({ event: "auth", args: [next.token] }));
                  }
                })
                .catch(() => {});
            } else if (ev === "console output" && typeof args[0] === "string") {
              const clean = stripAnsi(args[0]).trimEnd();
              if (clean) setLogs((prev) => [...prev.slice(-240), clean]);
            } else if ((ev === "install output" || ev === "daemon message" || ev === "transfer logs") && typeof args[0] === "string") {
              const clean = stripAnsi(args[0]).trimEnd();
              if (clean) {
                const prefix = ev === "install output" ? "[Install]" : ev === "transfer logs" ? "[Transfer]" : "[Daemon]";
                setLogs((prev) => [...prev.slice(-240), `${prefix} ${clean}`]);
              }
            } else if (ev === "install completed") {
              setToast({ text: "Server installation / reinstall completed.", tone: "green" });
              setLogs((prev) => [...prev.slice(-240), "[Install] Installation completed."]);
            } else if (ev === "transfer status" && typeof args[0] === "string") {
              setToast({ text: `Server transfer status: ${args[0]}`, tone: "green" });
            } else if (ev === "status" && typeof args[0] === "string") {
              setUsage((prev) => ({
                attributes: { current_state: String(args[0]), resources: prev?.attributes?.resources },
              }));
            } else if (ev && (ev.startsWith("backup completed") || ev === "backup restore completed")) {
              refreshBackupsRef.current();
            } else if (ev === "stats" && typeof args[0] === "string") {
              const parsed = JSON.parse(args[0]) as {
                state?: string;
                cpu_absolute?: number;
                memory_bytes?: number;
                disk_bytes?: number;
                network?: { rx_bytes?: number; tx_bytes?: number };
                uptime?: number;
              };
              pushStatsSample({
                state: parsed.state,
                cpu: parsed.cpu_absolute ?? 0,
                memoryBytes: parsed.memory_bytes ?? 0,
                diskBytes: parsed.disk_bytes ?? 0,
                rxBytes: parsed.network?.rx_bytes ?? 0,
                txBytes: parsed.network?.tx_bytes ?? 0,
                uptime: parsed.uptime ?? 0,
              });
            }
          } catch {}
        };

        ws.onerror = () => {
          if (!opened && !disposed) {
            if (wsConnectTimer) clearTimeout(wsConnectTimer);
            wsRef.current = null;
            startSseFallback();
          }
        };

        ws.onclose = () => {
          if (disposed) return;
          wsRef.current = null;
          if (wsConnectTimer) clearTimeout(wsConnectTimer);
          startSseFallback();
        };
      })
      .catch(() => {
        if (!disposed) startSseFallback();
      });

    return () => {
      disposed = true;
      if (wsConnectTimer) clearTimeout(wsConnectTimer);
      wsRef.current = null;
      if (ws && ws.readyState <= WebSocket.OPEN) {
        try {
          ws.close();
        } catch {}
      }
      es?.close();
    };
  }, [activeServer.hasToken, activeServer.id, activeServer.role, autoLive]);

  useEffect(() => {
    refreshBackupsRef.current = () => {
      void fetchTabView("backups").then((d) => {
        if (d?.items) {
          setBackups(d.items);
          saveSnapshot({ backups: d.items });
        }
      });
    };
  }, [fetchTabView, saveSnapshot]);

  useEffect(() => {
    if (autoScroll && logBoxRef.current) {
      logBoxRef.current.scrollTop = logBoxRef.current.scrollHeight;
    }
  }, [autoScroll, logs]);

  async function sendPower(signal: "start" | "restart" | "stop" | "kill") {
    setConfirmStop(false);
    setToast(null);
    setActionBusy(true);
    const res = await postPanelOp({ op: "power", signal });
    setActionBusy(false);
    setToast(
      res.ok
        ? { text: `Power "${signal}" dispatched.`, tone: "green" }
        : { text: res.error || "Power action failed.", tone: "red" }
    );
  }

  async function sendCommand(e: React.FormEvent) {
    e.preventDefault();
    const cmd = commandInput.trim();
    if (!cmd) return;
    setCommandInput("");
    setCmdHistory((prev) => [cmd, ...prev.filter((c) => c !== cmd)].slice(0, 50));
    setHistoryIndex(-1);
    setLogs((prev) => [...prev.slice(-240), `> ${cmd}`]);

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ event: "send command", args: [cmd] }));
      return;
    }

    const res = await postPanelOp({ op: "command", command: cmd });
    if (!res.ok) {
      setToast({ text: res.error || "Command failed.", tone: "red" });
    }
  }

  const limits = meta?.attributes?.limits;
  const stats = usage?.attributes?.resources;
  const rawState = usage?.attributes?.current_state;
  const status = stateBadge(rawState, activeServer.hasToken);

  const defaultAlloc = allocations?.find((a) => a.attributes.is_default) || allocations?.[0];
  const resolvedAddress =
    activeServer.address ||
    (defaultAlloc ? `${defaultAlloc.attributes.ip_alias || defaultAlloc.attributes.ip}:${defaultAlloc.attributes.port}` : undefined);

  const cpuVal = typeof stats?.cpu_absolute === "number" ? `${stats.cpu_absolute.toFixed(2)}%` : "0.00%";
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

  const displayedMode = !autoLive ? "paused" : streamMode;
  const sidebarOpen = activeTab !== "home" && activeTab !== "add";

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      {/* Desktop Sidebar (slides open when a server is selected) */}
      <aside
        aria-hidden={!sidebarOpen}
        className={`hidden shrink-0 flex-col bg-[#06070b]/95 backdrop-blur-md transition-all duration-300 ease-out lg:flex ${
          sidebarOpen
            ? "w-60 translate-x-0 border-r border-[#1f2436] opacity-100"
            : "pointer-events-none w-0 -translate-x-6 overflow-hidden border-r-0 opacity-0"
        }`}
      >
        <div className="flex h-14 w-60 items-center gap-2.5 border-b border-[#1f2436] px-4">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/40 bg-orange-500/15 text-orange-300">
            <SkyPanelLogo className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <span className="block truncate text-sm font-bold tracking-wide text-white">SKY-PANEL</span>
            <span className="block text-[10px] font-medium uppercase tracking-widest text-slate-400">
              Minecraft Panel
            </span>
          </div>
        </div>

        <nav aria-label="Sidebar navigation" className="w-60 flex-1 space-y-1 overflow-y-auto px-3 py-4 scrollbar">
          {sidebarOpen &&
            allowedTabs.map((tabId, idx) => {
              const active = activeTab === tabId;
              return (
                <button
                  key={`${sidebarSession}-${tabId}`}
                  type="button"
                  onClick={() => switchTab(tabId)}
                  aria-current={active ? "page" : undefined}
                  style={{ animationDelay: `${idx * 35}ms` }}
                  className={`ptero-sidebar-item-enter group relative flex h-10 w-full cursor-pointer items-center gap-3 rounded-xl border px-3.5 text-left text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${
                    active
                      ? "border-orange-400/50 bg-gradient-to-r from-orange-700/85 to-orange-600/65 text-white shadow-md shadow-orange-950/50"
                      : "border-transparent text-slate-300 hover:-translate-y-0.5 hover:border-orange-500/35 hover:bg-[#121624]/95 hover:text-white hover:shadow-lg hover:shadow-black/50"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute bottom-2 left-0 top-2 w-[3px] rounded-full bg-orange-400 shadow-[0_0_10px_rgba(234,122,52,0.75)] transition-all duration-150 ${
                      active ? "scale-y-100 opacity-100" : "scale-y-50 opacity-0 group-hover:scale-y-100 group-hover:opacity-100"
                    }`}
                  />
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute bottom-2 right-0 top-2 w-[3px] rounded-full bg-orange-400 shadow-[0_0_10px_rgba(234,122,52,0.75)] transition-all duration-150 ${
                      active ? "scale-y-100 opacity-100" : "scale-y-50 opacity-0 group-hover:scale-y-100 group-hover:opacity-100"
                    }`}
                  />
                  <span className={active ? "text-white" : "text-slate-400 transition-colors group-hover:text-orange-300"}>
                    {navIconMap[tabId]}
                  </span>
                  <span>{navLabels[tabId]}</span>
                </button>
              );
            })}
        </nav>

        <div className="w-60 border-t border-[#1f2436] p-3">
          {userEmail && (
            <p className="mb-2 truncate px-1 text-xs text-slate-400" title={userEmail}>
              {userEmail}
            </p>
          )}
          <div className="flex items-center gap-2">
            <WorkspaceAuthenticatorButton />
            <form action={logout} className="flex-1">
              <Button type="submit" variant="default" size="sm" className="w-full justify-start">
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Logout</span>
              </Button>
            </form>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-[#1f2436] bg-[#07080d]/85 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border border-orange-500/40 bg-orange-500/15 text-orange-300 ${
                sidebarOpen ? "lg:hidden" : ""
              }`}
            >
              <SkyPanelLogo className="h-4 w-4" />
            </span>
            {sidebarOpen ? (
              <>
                <span className="truncate text-sm font-semibold text-white">{serverName}</span>
                <Badge tone={activeServer.role === "owner" ? "purple" : activeServer.role === "operator" ? "amber" : "neutral"}>
                  {activeServer.role.toUpperCase()}
                </Badge>
                {activeServer.hasToken && (
                  <Badge tone={displayedMode === "websocket" ? "green" : displayedMode === "poll" ? "teal" : "neutral"} className="hidden sm:inline-flex">
                    <Wifi className="h-3 w-3" aria-hidden="true" />
                    <span>
                      {displayedMode === "websocket"
                        ? "Stream · Live"
                        : displayedMode === "poll"
                        ? "Live · 1.2s"
                        : displayedMode === "paused"
                        ? "Paused"
                        : "Connecting…"}
                    </span>
                  </Badge>
                )}
              </>
            ) : (
              <span className="text-sm font-bold tracking-wide text-white">SKY-PANEL</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {sidebarOpen && servers.length > 1 && (
              <div className="hidden items-center gap-1.5 md:flex">
                {servers.map((srv) => (
                  <Link
                    key={srv.id}
                    href={`/?server=${encodeURIComponent(srv.id)}&tab=${activeTab}`}
                    className={`inline-flex h-8 cursor-pointer items-center rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                      srv.id === activeServer.id
                        ? "border-orange-500/50 bg-orange-600/15 text-orange-200"
                        : "border-[#272d40] bg-[#131722] text-slate-300 hover:text-white"
                    }`}
                  >
                    {srv.name}
                  </Link>
                ))}
              </div>
            )}
            <div className={sidebarOpen ? "flex items-center gap-2 lg:hidden" : "flex items-center gap-2"}>
              <WorkspaceAuthenticatorButton />
              <form action={logout}>
                <Button type="submit" variant="default" size="sm" aria-label="Sign out">
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  {!sidebarOpen && <span className="hidden sm:inline">Logout</span>}
                </Button>
              </form>
            </div>
          </div>
        </header>

        {/* Mobile Nav (only shown when a server is selected) */}
        {sidebarOpen && (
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
                    active ? "bg-orange-700 text-white" : "border border-[#23283b] bg-[#111520] text-slate-300"
                  }`}
                >
                  {navIconMap[tabId]}
                  <span>{navLabels[tabId]}</span>
                </button>
              );
            })}
          </nav>
        )}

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

          {sidebarOpen && (meta?.attributes?.is_suspended || meta?.attributes?.is_installing) && (
            <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
              {meta?.attributes?.is_suspended
                ? "This server is currently suspended by the host provider. Some power or file actions may be restricted."
                : "Server installation / reinstall is currently in progress. Watch the Console for live [Install] output."}
            </div>
          )}

          {activeTab === "home" && (
            <div key="home" className="ptero-page-enter space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-white">Your Minecraft Servers</h1>
                  <p className="text-sm text-slate-400">Select a server to open its console, files, plugins, and controls.</p>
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
                    <button
                      key={srv.id}
                      type="button"
                      onClick={() => {
                        if (isCurrent) switchTab("terminal");
                        else router.push(`/?server=${encodeURIComponent(srv.id)}&tab=terminal`);
                      }}
                      className="group relative flex w-full cursor-pointer items-center justify-between gap-4 overflow-hidden rounded-2xl border border-[#23283b] bg-[#0e111a]/90 p-4 pl-5 text-left shadow-lg shadow-black/25 backdrop-blur-md transition-all duration-150 hover:-translate-y-0.5 hover:border-orange-500/45 hover:bg-[#131724] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                    >
                      <span
                        className="absolute bottom-0 left-0 top-0 w-1 bg-orange-500 transition-opacity group-hover:opacity-100"
                        aria-hidden="true"
                      />
                      <div className="flex items-center gap-3.5">
                        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#272d40] bg-[#141926] text-orange-300">
                          <ServerIcon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-base font-semibold text-white">{isCurrent ? serverName : srv.name}</span>
                            <Badge tone={srv.role === "owner" ? "purple" : "amber"}>{srv.role}</Badge>
                          </div>
                          <p className="font-mono text-xs text-slate-400">#{srv.identifier}</p>
                        </div>
                      </div>

                      <span className="text-xs font-medium text-slate-400 transition-colors group-hover:text-orange-300">
                        Open Panel →
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab !== "home" && (
            <div key={activeTab} className="ptero-page-enter">
          {activeTab === "terminal" && (
            <div className="space-y-4">
              <Panel className="p-4 sm:p-5">
                <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="inline-flex items-center gap-2 rounded-xl border border-[#272d40] bg-[#0a0d14] px-3 py-2">
                      <Fingerprint className="h-4 w-4 text-orange-400" aria-hidden="true" />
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
                        <span>
                          {displayedMode === "websocket"
                            ? "Stream · Live"
                            : displayedMode === "poll"
                            ? "Live · 1.2s"
                            : displayedMode === "paused"
                            ? "Paused"
                            : "Connecting…"}
                        </span>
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
                      <div className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-rose-500/45 bg-rose-950/60 px-2.5 py-1">
                        <span className="text-xs text-rose-200">Stop?</span>
                        <Button type="button" variant="danger" size="sm" className="h-7 rounded-full px-3" onClick={() => void sendPower("stop")}>
                          Confirm
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          title="Force kill server process immediately"
                          className="h-7 rounded-full bg-rose-700 px-3 hover:bg-rose-600"
                          onClick={() => void sendPower("kill")}
                        >
                          Force Kill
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
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d2233] bg-[#0b0e17] px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" aria-hidden="true" />
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" aria-hidden="true" />
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" aria-hidden="true" />
                      <span className="ml-2 font-mono text-xs text-slate-400">
                        container@sky-panel ~ {displayedMode === "websocket" ? "live console stream" : "console"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setAutoScroll((v) => !v)}
                        aria-pressed={autoScroll}
                        className="cursor-pointer rounded-md border border-[#23283b] bg-[#121623] px-2 py-0.5 text-[11px] text-slate-300 hover:border-orange-500/45 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                      >
                        {autoScroll ? "Auto-scroll: On" : "Auto-scroll: Locked"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setLogs([])}
                        className="cursor-pointer rounded-md border border-[#23283b] bg-[#121623] px-2 py-0.5 text-[11px] text-slate-300 hover:border-orange-500/45 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                      >
                        Clear
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const blob = new Blob([logs.join("\n")], { type: "text/plain;charset=utf-8" });
                          const dl = URL.createObjectURL(blob);
                          const a = document.createElement("a");
                          a.href = dl;
                          a.download = `${activeServer.identifier}-console.txt`;
                          a.click();
                          URL.revokeObjectURL(dl);
                        }}
                        className="cursor-pointer rounded-md border border-[#23283b] bg-[#121623] px-2 py-0.5 text-[11px] text-slate-300 hover:border-orange-500/45 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                      >
                        Export Logs
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void fetch(`/api/servers/${encodeURIComponent(activeServer.id)}/panel?view=logs`, { cache: "no-store" })
                            .then((r) => (r.ok ? r.json() : null))
                            .then((d: { logs?: string[] } | null) => {
                              if (d?.logs) {
                                setLogs(d.logs);
                                saveSnapshot({ logs: d.logs });
                              }
                            });
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 text-xs text-orange-300 hover:text-orange-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        <span>Reload Logs</span>
                      </button>
                    </div>
                  </div>

                  <div ref={logBoxRef} className="min-h-[340px] max-h-[420px] flex-1 overflow-y-auto p-4 font-mono text-xs leading-6 text-slate-200 scrollbar sm:min-h-[380px] xl:max-h-[640px]">
                    {logs.map((line, idx) => (
                      <div
                        key={`${idx}-${line.slice(0, 12)}`}
                        className={
                          line.startsWith(">")
                            ? "text-orange-300"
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
                            className="cursor-pointer rounded-md border border-[#23283b] bg-[#121623] px-2 py-0.5 font-mono text-[11px] text-slate-300 hover:border-orange-500/45 hover:text-white"
                          >
                            {cmd}
                          </button>
                        ))}
                      </div>
                      <form onSubmit={sendCommand} className="flex flex-col gap-2 sm:flex-row">
                        <div className="flex flex-1 items-center rounded-xl border border-[#272d40] bg-[#06080d] px-3 focus-within:border-orange-500 focus-within:ring-2 focus-within:ring-orange-500/25">
                          <span className="mr-2 font-mono text-sm font-semibold text-orange-400">&raquo;</span>
                          <input
                            aria-label="Server console command"
                            value={commandInput}
                            onChange={(e) => {
                              setCommandInput(e.target.value);
                              setHistoryIndex(-1);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "ArrowUp" && cmdHistory.length > 0) {
                                e.preventDefault();
                                const nextIdx = Math.min(cmdHistory.length - 1, historyIndex + 1);
                                setHistoryIndex(nextIdx);
                                setCommandInput(cmdHistory[nextIdx] || "");
                              } else if (e.key === "ArrowDown") {
                                e.preventDefault();
                                const nextIdx = historyIndex - 1;
                                if (nextIdx < 0) {
                                  setHistoryIndex(-1);
                                  setCommandInput("");
                                } else {
                                  setHistoryIndex(nextIdx);
                                  setCommandInput(cmdHistory[nextIdx] || "");
                                }
                              }
                            }}
                            placeholder="Type a command (↑/↓ history)..."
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
                    { icon: <Globe className="h-4 w-4 text-orange-300" />, label: "Address", val: resolvedAddress || "Unavailable", copy: resolvedAddress },
                    { icon: <Clock className="h-4 w-4 text-violet-300" />, label: "Uptime", val: stats?.uptime ? formatUptime(stats.uptime) : "Offline" },
                    { icon: <Cpu className="h-4 w-4 text-orange-300" />, label: "CPU Load", val: cpuVal, sub: typeof limits?.cpu === "number" ? `${limits.cpu}%` : undefined, pct: cpuPct },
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
                          <div className="h-full rounded-full bg-orange-400 transition-all duration-300" style={{ width: `${Math.min(100, Math.max(0, tile.pct))}%` }} />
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
                const reqId = ++dirReqIdRef.current;
                setDir(nextDir);
                setFiles(null);
                void fetchTabView("files", `&dir=${encodeURIComponent(nextDir)}`).then((d) => {
                  if (reqId !== dirReqIdRef.current) return;
                  const nextItems = Array.isArray(d?.items) ? d.items : [];
                  setFiles(nextItems);
                  if (nextDir === "/" && nextItems.length > 0) saveSnapshot({ files: nextItems });
                });
              }}
              onRefresh={() => {
                const reqId = ++dirReqIdRef.current;
                void fetchTabView("files", `&dir=${encodeURIComponent(dir)}`).then((d) => {
                  if (reqId !== dirReqIdRef.current) return;
                  const nextItems = Array.isArray(d?.items) ? d.items : [];
                  setFiles(nextItems);
                  if (dir === "/" && nextItems.length > 0) saveSnapshot({ files: nextItems });
                });
              }}
              onPost={postPanelOp}
            />
          )}

          {activeTab === "plugins" && (
            <PluginsManager
              installedItems={plugins}
              loadingInstalled={tabLoading}
              canEdit={canEditFiles}
              onRefreshInstalled={() => {
                void fetchTabView("plugins").then((d) => {
                  if (d?.items) {
                    setPlugins(d.items);
                    saveSnapshot({ plugins: d.items });
                  }
                });
              }}
              onPost={postPanelOp}
            />
          )}

          {activeTab === "schedules" && (
            <InteractiveSchedulesTab
              schedules={schedules}
              loading={tabLoading}
              canEdit={canManage}
              onRefresh={() => {
                void fetchTabView("schedules").then((d) => {
                  if (d?.schedules) {
                    setSchedules(d.schedules);
                    saveSnapshot({ schedules: d.schedules });
                  }
                });
              }}
              onPost={postPanelOp}
            />
          )}

          {activeTab === "users" && (
            <InteractiveSubusersTab
              serverId={activeServer.id}
              subusers={subusers}
              loading={tabLoading}
              canManage={canManage}
              onRefresh={() => {
                void fetchTabView("subusers").then((d) => {
                  if (d?.subusers) {
                    setSubusers(d.subusers);
                    saveSnapshot({ subusers: d.subusers });
                  }
                });
              }}
              onPost={postPanelOp}
            />
          )}

          {activeTab === "databases" && (
            <InteractiveDatabasesTab
              databases={databases}
              databaseLimit={meta?.attributes?.feature_limits?.databases ?? null}
              loading={tabLoading}
              canManage={canManage}
              onRefresh={() => {
                void fetchTabView("databases").then((d) => {
                  if (d?.databases) {
                    setDatabases(d.databases);
                  }
                });
              }}
              onRevealPassword={async (databaseId) => {
                const res = await fetch(
                  `/api/servers/${encodeURIComponent(activeServer.id)}/panel?view=databasePassword&databaseId=${encodeURIComponent(databaseId)}`,
                  { cache: "no-store" }
                );
                if (!res.ok) return null;
                const data = (await res.json()) as { password?: string | null };
                return data.password || null;
              }}
              onPost={postPanelOp}
            />
          )}

          {activeTab === "backups" && (
            <InteractiveBackupsTab
              serverId={activeServer.id}
              items={backups}
              schedules={schedules}
              backupLimit={meta?.attributes?.feature_limits?.backups ?? null}
              diskBytes={stats?.disk_bytes ?? null}
              loading={tabLoading}
              canCreate={perms.includes("backups.create")}
              canDelete={perms.includes("backups.delete")}
              canRestore={perms.includes("backups.restore")}
              canLock={perms.includes("backups.lock")}
              onOpenSchedules={() => switchTab("schedules")}
              onRefresh={() => {
                void fetchTabView("backups").then((d) => {
                  if (d?.items) {
                    setBackups(d.items);
                    saveSnapshot({ backups: d.items });
                  }
                });
              }}
              onPost={postPanelOp}
            />
          )}

          {activeTab === "network" && (
            <InteractiveNetworkTab
              allocations={allocations}
              allocationLimit={meta?.attributes?.feature_limits?.allocations ?? null}
              address={resolvedAddress}
              loading={tabLoading}
              canEdit={canManage}
              onRefresh={() => {
                void fetchTabView("network").then((d) => {
                  if (d?.allocations) {
                    setAllocations(d.allocations);
                    saveSnapshot({ allocations: d.allocations });
                  }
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
                  if (d?.startup) {
                    setStartup(d.startup);
                    saveSnapshot({ startup: d.startup });
                  }
                });
              }}
              onPost={postPanelOp}
            />
          )}

          {activeTab === "settings" && (
            <InteractiveSettingsTab
              server={{ ...activeServer, name: serverName }}
              meta={meta}
              startup={startup}
              canEdit={canManage}
              onPost={postPanelOp}
              onRenamed={(newName) => setServerName(newName)}
              onRefresh={() => {
                void fetchTabView("startup").then((d) => {
                  if (d?.startup) {
                    setStartup(d.startup);
                    saveSnapshot({ startup: d.startup });
                  }
                });
              }}
            />
          )}

          {activeTab === "account" && (
            <InteractiveAccountTab
              serverId={activeServer.id}
              data={accountData}
              loading={tabLoading}
              canManage={canManage}
              activityPage={accountActivityPage}
              onActivityPageChange={(nextPage) => {
                setAccountActivityPage(nextPage);
                void fetchTabView("account", `&page=${nextPage}`).then((d) => {
                  if (d) {
                    setAccountData({
                      account: d.account ?? null,
                      sshKeys: d.sshKeys ?? null,
                      accountActivity: d.accountActivity ?? null,
                      activityPagination: d.activityPagination ?? null,
                      errors: d.errors,
                    });
                  }
                });
              }}
              onRefresh={() => {
                void fetchTabView("account", `&page=${accountActivityPage}`).then((d) => {
                  if (d) {
                    setAccountData({
                      account: d.account ?? null,
                      sshKeys: d.sshKeys ?? null,
                      accountActivity: d.accountActivity ?? null,
                      activityPagination: d.activityPagination ?? null,
                      errors: d.errors,
                    });
                  }
                });
              }}
              onPost={postPanelOp}
            />
          )}

          {activeTab === "players" && (
            <InteractivePlayersTab
              data={playersData}
              loading={tabLoading}
              canCommand={perms.includes("console.send")}
              onRefresh={(scan = false) => {
                void fetchTabView("players", scan ? "&scan=1" : "").then((d) => {
                  if (d) setPlayersData(d as PlayersSnapshot);
                });
              }}
              onPost={postPanelOp}
            />
          )}

          {activeTab === "motd" && (
            <InteractiveMotdTab
              serverId={activeServer.id}
              serverName={motdData?.serverName ?? activeServer.name}
              initialMotd={motdData?.motd ?? ""}
              maxPlayers={motdData?.maxPlayers ?? 20}
              loading={tabLoading}
              canEdit={canEditFiles}
              onRefresh={() => {
                void fetchTabView("motd").then((d) => {
                  if (d && typeof d.motd === "string") {
                    setMotdData({ motd: d.motd, serverName: d.serverName, maxPlayers: d.maxPlayers });
                  }
                });
              }}
              onPost={postPanelOp}
            />
          )}

          {activeTab === "world" && (
            <InteractiveWorldSettingsTab
              data={worldData}
              loading={tabLoading}
              canEdit={canEditFiles}
              onRefresh={() => {
                void fetchTabView("worldSettings").then((d) => {
                  if (d?.settings) {
                    setWorldData(d.settings as WorldSettingsData);
                  }
                });
              }}
              onPost={postPanelOp}
            />
          )}

          {activeTab === "icon" && (
            <InteractiveIconTab
              serverId={activeServer.id}
              exists={iconMeta?.exists ?? false}
              iconSize={iconMeta?.size ?? null}
              loading={tabLoading}
              canEdit={canEditFiles}
              onRefresh={() => {
                void fetchTabView("serverIcon").then((d) => {
                  if (d) setIconMeta({ exists: Boolean(d.exists), size: typeof d.size === "number" ? d.size : null });
                });
              }}
              onPost={postPanelOp}
            />
          )}

          {activeTab === "versions" && (
            <InteractiveVersionsTab
              serverId={activeServer.id}
              startup={startup}
              rootFiles={files}
              loading={tabLoading}
              canManage={canManage}
              onRefresh={() => {
                void fetchTabView("startup").then((d) => {
                  if (d?.startup) {
                    setStartup(d.startup);
                    saveSnapshot({ startup: d.startup });
                  }
                });
                void fetchTabView("files", "&dir=%2F").then((d) => {
                  if (d?.items) setFiles(d.items);
                });
              }}
              onPost={postPanelOp}
            />
          )}

          {activeTab === "activity" && (
            <InteractiveActivityTab
              items={activity}
              loading={tabLoading}
              page={activityPage}
              totalPages={activityTotalPages}
              onPageChange={(nextPage) => {
                setActivityPage(nextPage);
                void fetchTabView("activity", `&page=${nextPage}`).then((d) => {
                  if (d?.items) {
                    setActivity(d.items);
                    if (d.pagination?.total_pages) setActivityTotalPages(d.pagination.total_pages);
                  }
                });
              }}
              onRefresh={() => {
                void fetchTabView("activity", `&page=${activityPage}`).then((d) => {
                  if (d?.items) {
                    setActivity(d.items);
                    if (d.pagination?.total_pages) setActivityTotalPages(d.pagination.total_pages);
                    saveSnapshot({ activity: d.items });
                  }
                });
              }}
            />
          )}

          {activeTab === "add" && (
            <div className="space-y-4">
              <Button type="button" variant="default" size="sm" onClick={() => switchTab("home")}>
                ← Back to Servers
              </Button>
              <AddServerPanel />
            </div>
          )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
