import Link from "next/link";
import { PanelShell, type NavItem, type NavTabId } from "@/components/panel-shell";
import { PluginsManager } from "@/components/plugins-manager";
import { TerminalConsole } from "@/components/terminal-console";
import { type TelemetrySample } from "@/components/telemetry-charts";
import {
  AccountPreviewTab,
  ActivityTab,
  AddServerPanel,
  BackupsTab,
  DatabasesPreviewTab,
  FilesTab,
  HomeServersView,
  NetworkTab,
  SchedulesTab,
  SettingsTab,
  StartupTab,
  SystemStatusPanel,
  UsersTab,
  type ActivityItem,
  type AllocationItem,
  type ProviderItem,
  type ScheduleItem,
  type ServerMeta,
  type ServerSummaryRow,
  type ServerUsage,
  type StartupData,
} from "@/components/workspace-views";
import type { Server } from "@/lib/hosting";

const sampleServer: Server = {
  name: "CloudSMP Survival",
  panel: "https://panel.example.org",
  identifier: "d8ece067",
  token: "preview",
  address: "play.sky-panel.net:25513",
  plan: "Gold 8 GB NVMe",
  renewal: "Monthly · Auto-renew",
  version: "Paper 1.21.4",
  sftp: "sftp.sky-panel.net:2022",
};

const sampleMeta: ServerMeta = {
  attributes: {
    identifier: "d8ece067",
    uuid: "d8ece067-f504-4ed8-98ec-0c85dda7e82b",
    name: "CloudSMP Survival",
    node: "LALA NODE",
    invocation: "java -Xms128M -XX:MaxRAMPercentage=95.0 -Dterminal.jline=false -Dterminal.ansi=true -jar server.jar",
    is_suspended: false,
    is_installing: false,
    sftp_details: { ip: "sftp.sky-panel.net", port: 2022 },
    limits: { memory: 8192, swap: 0, disk: 30720, io: 500, cpu: 200, threads: "0-3", oom_disabled: true },
    feature_limits: { databases: 2, allocations: 2, backups: 5 },
  },
};

const sampleUsage: ServerUsage = {
  attributes: {
    current_state: "running",
    resources: {
      cpu_absolute: 1.41,
      memory_bytes: 3081641984,
      disk_bytes: 5325759447,
      network_rx_bytes: 494274,
      network_tx_bytes: 240650,
      uptime: 12150000,
    },
  },
};

const sampleTelemetry: TelemetrySample[] = [
  { time: "06:48", cpu: 1.8, memoryMiB: 2810, rxKiB: 310, txKiB: 180 },
  { time: "06:49", cpu: 2.1, memoryMiB: 2845, rxKiB: 356, txKiB: 195 },
  { time: "06:50", cpu: 1.6, memoryMiB: 2890, rxKiB: 412, txKiB: 210 },
  { time: "06:51", cpu: 1.9, memoryMiB: 2912, rxKiB: 448, txKiB: 224 },
  { time: "06:52", cpu: 1.5, memoryMiB: 2925, rxKiB: 465, txKiB: 230 },
  { time: "06:53", cpu: 1.4, memoryMiB: 2938, rxKiB: 482.7, txKiB: 235 },
];

const sampleLogs = [
  "[06:53:50 INFO]: [Chunky] Task running for minecraft:overworld. Processed: 392449 chunks (99.83%), ETA: 0:00:14",
  "[06:53:53 INFO]: [Chunky] Task running for minecraft:overworld. Processed: 392590 chunks (99.86%), ETA: 0:00:11",
  "[06:53:57 INFO]: [Chunky] Task running for minecraft:overworld. Processed: 392727 chunks (99.90%), ETA: 0:00:08",
  "[06:54:01 INFO]: [Chunky] Task running for minecraft:overworld. Processed: 392936 chunks (99.95%), ETA: 0:00:04",
  "[06:54:04 INFO]: [Chunky] Task finished for minecraft:overworld. Processed: 393129 chunks (100.00%), Total time: 2:00:51",
  "[06:54:08 INFO]: Done (4.218s)! For help, type \"help\"",
];

const sampleFiles: ProviderItem[] = [
  { attributes: { name: "config", is_file: false, modified_at: "2026-12-07T04:00:00Z" } },
  { attributes: { name: "libraries", is_file: false, modified_at: "2026-12-06T22:00:00Z" } },
  { attributes: { name: "logs", is_file: false, modified_at: "2026-12-07T04:10:00Z" } },
  { attributes: { name: "plugins", is_file: false, modified_at: "2026-12-07T04:12:00Z" } },
  { attributes: { name: "world", is_file: false, modified_at: "2026-12-07T07:45:00Z" } },
  { attributes: { name: "archive-2026-12-03T120613+0530.tar.gz", is_file: true, size: 1170378588, modified_at: "2026-12-06T12:00:00Z" } },
  { attributes: { name: "bukkit.yml", is_file: true, size: 1147, modified_at: "2026-12-07T04:00:00Z" } },
  { attributes: { name: "server.properties", is_file: true, size: 1420, modified_at: "2026-12-07T04:00:00Z" } },
  { attributes: { name: "server.jar", is_file: true, size: 51200000, modified_at: "2026-12-06T18:00:00Z" } },
];

const samplePlugins: ProviderItem[] = [
  { attributes: { name: "Chunky-1.4.28.jar", is_file: true, size: 684200 } },
  { attributes: { name: "LuckPerms-Bukkit-5.4.145.jar", is_file: true, size: 1420100 } },
  { attributes: { name: "EssentialsX-2.21.0.jar", is_file: true, size: 1984000 } },
  { attributes: { name: "Spark-1.10.119-bukkit.jar", is_file: true, size: 3254100 } },
];

const sampleSchedules: ScheduleItem[] = [
  {
    attributes: {
      id: 1,
      name: "Weekly Backup",
      is_active: true,
      last_run_at: "2026-12-06T12:00:00Z",
      cron: { minute: "0", hour: "12", day_of_month: "*", month: "*", day_of_week: "MON" },
      relationships: {
        tasks: {
          data: [{ attributes: { id: 1, sequence_id: 1, action: "backup", payload: "", time_offset: 0, continue_on_failure: false } }],
        },
      },
    },
  },
];

const sampleBackups: ProviderItem[] = [
  { attributes: { name: "Backup at 2026-12-07 04:40", created_at: "2026-12-07T04:40:20Z", completed_at: null, bytes: 1580000000 } },
  { attributes: { name: "Pre-Chunky World Snapshot", created_at: "2026-12-07T04:10:00Z", completed_at: "2026-12-07T04:40:00Z", is_successful: true, bytes: 2458210304 } },
  { attributes: { name: "Automatic Daily Backup", created_at: "2026-12-06T12:00:00Z", completed_at: "2026-12-06T12:00:00Z", is_successful: true, bytes: 2114977792 } },
];

const sampleAllocations: AllocationItem[] = [
  { attributes: { id: 1, ip: "play.sky-panel.net", port: 25513, notes: "Primary Java Edition endpoint", is_default: true } },
  { attributes: { id: 2, ip: "play.sky-panel.net", port: 25514, notes: "Voice Chat / Geyser UDP", is_default: false } },
];

const sampleStartup: StartupData = {
  meta: {
    startup_command: sampleMeta.attributes?.invocation,
    docker_image: "Java 21 (ghcr.io/pterodactyl/yolks:java_21)",
  },
  data: [
    { attributes: { name: "MINECRAFT VERSION", env_variable: "MINECRAFT_VERSION", server_value: "latest", description: "The version of Minecraft to download." } },
    { attributes: { name: "SERVER JAR FILE", env_variable: "SERVER_JARFILE", server_value: "server.jar", description: "The name of the server jarfile to run the server with." } },
    { attributes: { name: "BUILD NUMBER", env_variable: "BUILD_NUMBER", server_value: "latest", description: "The build number for the Paper release." } },
  ],
};

const sampleActivity: ActivityItem[] = [
  { attributes: { event: "server:backup.complete", ip: "104.22.224.68", timestamp: "2026-12-07T05:10:00Z", relationships: { actor: { attributes: { username: "scheduler" } } } } },
  { attributes: { event: "server:console.command", ip: "27.107.94.38", timestamp: "2026-12-07T04:50:00Z", relationships: { actor: { attributes: { username: "griffin" } } } } },
  { attributes: { event: "server:power.start", ip: "27.107.94.38", timestamp: "2026-12-07T04:15:00Z", relationships: { actor: { attributes: { username: "griffin" } } } } },
  { attributes: { event: "server:file.chmod", ip: "172.70.208.23", timestamp: "2026-12-07T04:12:00Z", relationships: { actor: { attributes: { username: "griffin" } } } } },
];

export default async function PreviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  const tabs: NavTabId[] = [
    "home",
    "terminal",
    "status",
    "files",
    "plugins",
    "schedules",
    "databases",
    "users",
    "backups",
    "network",
    "startup",
    "settings",
    "account",
    "activity",
    "add",
  ];
  const activeTab: NavTabId = tabs.includes(query.tab as NavTabId) ? (query.tab as NavTabId) : "terminal";

  const labels: Record<NavTabId, string> = {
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
    databases: "Databases",
    users: "Users",
    backups: "Backups",
    network: "Network",
    startup: "Startup",
    settings: "Settings",
    account: "Account & SSH",
    activity: "Activity",
    add: "Add Server",
  };

  const navItems: NavItem[] = tabs.map((id) => ({
    id,
    label: labels[id],
    href: `/preview?tab=${id}`,
  }));

  const url = (page: string) => `/preview?tab=${page}`;

  const homeRows: ServerSummaryRow[] = [
    {
      id: "cloudsmp",
      role: "owner",
      server: sampleServer,
      state: "running",
      cpuText: "1.41%",
      cpuLimitText: "200%",
      memText: "2.87 GiB",
      memLimitText: "8 GiB",
      diskText: "4.96 GiB",
      diskLimitText: "30 GiB",
      href: "/preview?tab=terminal",
    },
  ];

  return (
    <PanelShell
      serverName={sampleServer.name}
      role="owner"
      activeTab={activeTab}
      navItems={navItems}
      isPreview
      topRightExtra={
        <Link
          href="/"
          className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-violet-500/40 bg-violet-600/20 px-3 text-xs font-medium text-violet-200 hover:bg-violet-600/35"
        >
          Sign in to Live Panel
        </Link>
      }
    >
      <div className="mb-4 rounded-xl border border-orange-500/30 bg-orange-500/10 px-4 py-2.5 text-xs text-orange-200">
        <strong>UI Preview Mode:</strong> Showing sample Minecraft server data so you can explore every panel screen. Actions are disabled until you sign in with a connected server.
      </div>

      {activeTab === "home" && (
        <div className="space-y-6">
          <HomeServersView rows={homeRows} addHref="/preview?tab=add" />
          <SystemStatusPanel
            server={sampleServer}
            meta={sampleMeta}
            usage={sampleUsage}
            startup={sampleStartup}
            allocations={sampleAllocations}
            samples={sampleTelemetry}
            isPreview
          />
        </div>
      )}

      {activeTab === "terminal" && (
        <TerminalConsole
          serverId="cloudsmp"
          identifier={sampleServer.identifier}
          serverName={sampleServer.name}
          address={sampleServer.address}
          stateLabel="Online"
          stateTone="green"
          rawState="running"
          uptimeLabel="3h 22m 30s"
          cpuValue="1.41%"
          cpuLimitLabel="200%"
          cpuPercent={0.7}
          memoryValue="2.87 GiB"
          memoryLimitLabel="8 GiB"
          memoryPercent={35.8}
          diskValue="4.96 GiB"
          diskLimitLabel="30 GiB"
          diskPercent={16.5}
          networkRx="482.69 KiB"
          networkTx="235.01 KiB"
          samples={sampleTelemetry}
          powerAllowed={["start", "restart", "stop"]}
          canSendCommand
          providerUrl={sampleServer.panel}
          logLines={sampleLogs}
          isPreview
        />
      )}

      {activeTab === "status" && (
        <SystemStatusPanel
          server={sampleServer}
          meta={sampleMeta}
          usage={sampleUsage}
          startup={sampleStartup}
          allocations={sampleAllocations}
          samples={sampleTelemetry}
          isPreview
        />
      )}

      {activeTab === "files" && <FilesTab dir="/" items={sampleFiles} url={url} providerUrl={sampleServer.panel} />}
      {activeTab === "plugins" && (
        <PluginsManager
          installedItems={samplePlugins}
          canEdit
          isPreview
        />
      )}
      {activeTab === "schedules" && <SchedulesTab schedules={sampleSchedules} providerUrl={sampleServer.panel} />}
      {activeTab === "databases" && <DatabasesPreviewTab />}
      {activeTab === "users" && <UsersTab serverId="cloudsmp" isPreview />}
      {activeTab === "backups" && <BackupsTab serverId="cloudsmp" items={sampleBackups} schedules={sampleSchedules} canCreate isPreview />}
      {activeTab === "network" && (
        <NetworkTab allocations={sampleAllocations} address={sampleServer.address} providerUrl={sampleServer.panel} />
      )}
      {activeTab === "startup" && <StartupTab startup={sampleStartup} fallbackVersion={sampleServer.version} />}
      {activeTab === "settings" && (
        <SettingsTab server={sampleServer} meta={sampleMeta} providerUrl={sampleServer.panel} isPreview />
      )}
      {activeTab === "account" && <AccountPreviewTab />}
      {activeTab === "activity" && <ActivityTab items={sampleActivity} />}
      {activeTab === "add" && <AddServerPanel isPreview />}
    </PanelShell>
  );
}
