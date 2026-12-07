import Link from "next/link";
import {
  Activity,
  CheckCircle2,
  Eye,
  Gamepad2,
  Lock,
  Package,
  ShieldAlert,
  Terminal,
} from "lucide-react";
import { LiveSystemStatus } from "@/components/live-system-status";
import { PanelShell, type NavItem, type NavTabId } from "@/components/panel-shell";
import { TerminalConsole } from "@/components/terminal-console";
import { type TelemetrySample } from "@/components/telemetry-charts";
import { Badge, Button } from "@/components/ui";
import {
  ActivityTab,
  AddServerPanel,
  BackupsTab,
  FilesTab,
  formatFileSize,
  formatGiB,
  formatLimitGiB,
  formatUptime,
  HomeServersView,
  NetworkTab,
  PluginsTab,
  SchedulesTab,
  SettingsTab,
  StartupTab,
  stateBadge,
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
import { clientApi, loadWorkspace, readLatestConsoleLogs, timedClientGet, type Server } from "@/lib/hosting";
import { rolePermissions, type Role } from "@/lib/permissions";
import { login } from "./actions";

export const dynamic = "force-dynamic";

const notices: Record<string, { text: string; tone: "green" | "red" }> = {
  accepted: { text: "Request accepted by provider.", tone: "green" },
  failed: { text: "Request failed. Check your access and provider connection.", tone: "red" },
  signin: { text: "Sign-in failed. Check your email and password.", tone: "red" },
  connected: { text: "Pterodactyl panel verified and servers imported.", tone: "green" },
  connect_failed: { text: "Could not connect panel. Check the HTTPS Panel URL and Client API Key (ptlc_...).", tone: "red" },
  disconnected: { text: "Server disconnected from your workspace.", tone: "green" },
};

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const workspace = configured ? await loadWorkspace().catch(() => undefined) : null;
  const user = workspace?.user ?? null;
  const servers = workspace?.servers ?? {};
  const available = workspace?.rows.filter((row) => Object.hasOwn(servers, row.server_id)) || [];
  const selected = query.server ? available.find((row) => row.server_id === query.server) : available[0];
  const notice = query.message && Object.hasOwn(notices, query.message) ? notices[query.message] : null;

  if (!user) {
    return (
      <div className="min-h-screen">
        <header className="sticky top-0 z-20 border-b border-[#1f2436] bg-[#07080d]/85 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-teal-500/40 bg-teal-500/15 text-teal-300">
                <Gamepad2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-sm font-bold tracking-wide text-white">PTERO-FLY</span>
            </Link>

            <Link
              href="/preview"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#272d40] bg-[#131722]/90 px-3 text-xs font-medium text-slate-200 transition-colors hover:border-teal-500/45 hover:text-white"
            >
              <Eye className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" />
              <span>Preview Panel UI</span>
            </Link>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          {notice && <NoticeBanner notice={notice} clearHref="/" />}
          <EntryView configured={configured} unavailable={workspace === undefined} />
        </main>
      </div>
    );
  }

  if (!selected) {
    const emptyTab: NavTabId = query.tab === "status" ? "status" : "add";
    const emptyNav: NavItem[] = [
      { id: "add", label: "Add Server", href: "/?tab=add" },
      { id: "status", label: "System Status", href: "/?tab=status" },
    ];

    return (
      <PanelShell
        serverName="Onboarding"
        userEmail={user.email}
        activeTab={emptyTab}
        navItems={emptyNav}
        topRightExtra={
          <Link
            href="/preview"
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#272d40] bg-[#131722]/90 px-3 text-xs font-medium text-slate-200 transition-colors hover:border-teal-500/45 hover:text-white"
          >
            <Eye className="h-3.5 w-3.5 text-teal-300" aria-hidden="true" />
            <span>Preview Panel</span>
          </Link>
        }
      >
        {notice && <NoticeBanner notice={notice} clearHref={`/?tab=${emptyTab}`} />}

        <div className="space-y-6">
          {emptyTab === "add" ? (
            <>
              <AddServerPanel userId={user.id} userEmail={user.email} />
              <SystemStatusPanel />
            </>
          ) : (
            <SystemStatusPanel />
          )}
        </div>
      </PanelShell>
    );
  }

  return (
    <AuthenticatedWorkspace
      available={available}
      servers={servers}
      selected={selected}
      userId={user.id}
      userEmail={user.email}
      rawTab={query.tab}
      directory={query.dir || "/"}
      notice={notice}
    />
  );
}

function NoticeBanner({
  notice,
  clearHref,
}: {
  notice: { text: string; tone: "green" | "red" };
  clearHref: string | { query: Record<string, string> };
}) {
  return (
    <div
      role="status"
      aria-atomic="true"
      className={`mb-5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm backdrop-blur-md ${
        notice.tone === "green"
          ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
          : "border-rose-500/35 bg-rose-500/10 text-rose-200"
      }`}
    >
      <div className="flex items-center gap-2.5">
        {notice.tone === "green" ? (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
        ) : (
          <ShieldAlert className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
        )}
        <span>{notice.text}</span>
      </div>
      <Link href={clearHref} className="cursor-pointer text-xs font-medium underline underline-offset-4 hover:text-white">
        Dismiss
      </Link>
    </div>
  );
}

function EntryView({ configured, unavailable }: { configured: boolean; unavailable: boolean }) {
  const highlights = [
    {
      icon: <Terminal className="h-4 w-4 text-teal-400" aria-hidden="true" />,
      title: "Pterodactyl Console & Power",
      desc: "Command dispatch, start/restart/stop pills, and real-time resource meters.",
    },
    {
      icon: <Activity className="h-4 w-4 text-violet-400" aria-hidden="true" />,
      title: "System Status & Live Graphs",
      desc: "Full hardware specs, CPU, memory, disk, network allocations, and API health.",
    },
    {
      icon: <Package className="h-4 w-4 text-emerald-400" aria-hidden="true" />,
      title: "Files, Plugins, Backups & SFTP",
      desc: "Browse directories, inspect plugin JARs, create backups, and manage access.",
    },
  ];

  return (
    <div className="mx-auto my-4 grid max-w-4xl grid-cols-1 overflow-hidden rounded-3xl border border-[#23283b] bg-[#0e111a]/90 shadow-2xl shadow-black/50 backdrop-blur-md lg:my-10 lg:grid-cols-12">
      <div className="flex flex-col justify-between border-b border-[#23283b] bg-gradient-to-br from-teal-950/35 via-[#0e111a] to-violet-950/25 p-7 lg:col-span-6 lg:border-b-0 lg:border-r lg:p-9">
        <div>
          <Badge tone="teal">
            <Lock className="h-3 w-3" aria-hidden="true" />
            <span>Player Workspace</span>
          </Badge>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Your Minecraft servers, scoped &amp; ready.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-300">
            Sign in to connect your Pterodactyl server, inspect live hardware specs, send console commands, and manage plugins and backups.
          </p>
        </div>

        <div className="mt-8 space-y-3">
          {highlights.map((item) => (
            <div key={item.title} className="flex items-start gap-3 rounded-xl border border-[#23283b] bg-[#080a11]/80 p-3">
              <span className="mt-0.5 shrink-0">{item.icon}</span>
              <div>
                <p className="text-sm font-medium text-white">{item.title}</p>
                <p className="text-xs text-slate-400">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-col justify-center p-7 lg:col-span-6 lg:p-9">
        {!configured ? (
          <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-5 text-sm text-amber-200">
            <p className="font-semibold">Account access is awaiting hosting setup</p>
            <p className="mt-1 text-xs text-amber-200/80">
              Authentication has not been configured on this deployment yet.
            </p>
          </div>
        ) : unavailable ? (
          <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-5 text-sm text-rose-200">
            <p className="font-semibold">Account service unavailable</p>
            <p className="mt-1 text-xs text-rose-200/80">Please try again shortly.</p>
          </div>
        ) : (
          <div>
            <h2 className="text-xl font-semibold text-white">Sign in to workspace</h2>
            <p className="mt-1 text-xs text-slate-400">
              Pterodactyl Client API tokens remain encrypted on the server and are never exposed to the browser.
            </p>

            <form action={login} className="mt-6 space-y-4">
              <label className="block text-xs font-medium text-slate-300">
                Email address
                <input
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                  placeholder="player@example.com"
                  className="mt-1.5 h-10 w-full rounded-xl border border-[#272d40] bg-[#07080d] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/25"
                />
              </label>

              <label className="block text-xs font-medium text-slate-300">
                Password
                <input
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  placeholder="••••••••••••"
                  className="mt-1.5 h-10 w-full rounded-xl border border-[#272d40] bg-[#07080d] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/25"
                />
              </label>

              <Button type="submit" variant="teal" className="mt-2 h-10 w-full">
                Sign in
              </Button>
            </form>

            <div className="mt-5 border-t border-[#23283b] pt-4 text-center">
              <Link
                href="/preview"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-300 hover:text-teal-200"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Want to explore the layout first? Open UI Preview</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

async function AuthenticatedWorkspace({
  available,
  servers,
  selected,
  userId,
  userEmail,
  rawTab,
  directory,
  notice,
}: {
  available: { server_id: string; role: Role }[];
  servers: Record<string, Server>;
  selected: { server_id: string; role: Role };
  userId: string;
  userEmail?: string;
  rawTab?: string;
  directory: string;
  notice: { text: string; tone: "green" | "red" } | null;
}) {
  const id = selected.server_id;
  const role = selected.role;
  const server = servers[id];
  const perms = rolePermissions[role];
  const hasToken = Boolean(server.token);
  const providerUrl = new URL("/server/" + server.identifier, server.panel).href;

  const allowedTabs: NavTabId[] = [
    "home",
    "terminal",
    "status",
    ...(hasToken ? (["files", "plugins", "schedules", "backups", "network", "startup"] as NavTabId[]) : []),
    ...(role === "owner" ? (["users"] as NavTabId[]) : []),
    "settings",
    ...(hasToken ? (["activity"] as NavTabId[]) : []),
    "add",
  ];

  const normalizedTab: NavTabId =
    rawTab === "overview"
      ? "terminal"
      : allowedTabs.includes(rawTab as NavTabId)
      ? (rawTab as NavTabId)
      : "terminal";

  const url = (page: string, folder?: string) => ({
    query: { server: id, tab: page, ...(folder ? { dir: folder } : {}) },
  });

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

  const navItems: NavItem[] = allowedTabs.map((tabId) => ({
    id: tabId,
    label: navLabels[tabId],
    href: url(tabId),
  }));

  const dir = directory.startsWith("/") && !directory.split("/").includes("..") ? directory : "/";
  const read = (path: string) => clientApi(server, path).catch(() => null);

  const [metaTimed, usageTimed, listing, schedulesRes, allocationsRes, startupRes, activityRes, consoleLogs] = (await Promise.all([
    hasToken ? timedClientGet(server, "") : Promise.resolve({ data: null, latencyMs: null }),
    hasToken ? timedClientGet(server, "/resources") : Promise.resolve({ data: null, latencyMs: null }),
    normalizedTab === "backups"
      ? read("/backups")
      : normalizedTab === "files" || normalizedTab === "plugins"
      ? read("/files/list?directory=" + encodeURIComponent(normalizedTab === "plugins" ? "/plugins" : dir))
      : null,
    normalizedTab === "schedules" ? read("/schedules") : null,
    normalizedTab === "network" || normalizedTab === "status" ? read("/network/allocations") : null,
    normalizedTab === "startup" || normalizedTab === "status" ? read("/startup") : null,
    normalizedTab === "activity" ? read("/activity") : null,
    normalizedTab === "terminal" && hasToken ? readLatestConsoleLogs(server, 120) : Promise.resolve(null),
  ])) as [
    { data: ServerMeta | null; latencyMs: number | null },
    { data: ServerUsage | null; latencyMs: number | null },
    { data?: ProviderItem[] } | null,
    { data?: ScheduleItem[] } | null,
    { data?: AllocationItem[] } | null,
    StartupData | null,
    { data?: ActivityItem[] } | null,
    string[] | null,
  ];
  const meta = metaTimed.data;
  const usage = usageTimed.data;
  const apiLatencyMs = usageTimed.latencyMs ?? metaTimed.latencyMs;

  let homeRows: ServerSummaryRow[] = [];
  if (normalizedTab === "home") {
    homeRows = await Promise.all(
      available.map(async (row) => {
        const srv = servers[row.server_id];
        const [m, u] = srv.token
          ? ((await Promise.all([
              clientApi(srv, "").catch(() => null),
              clientApi(srv, "/resources").catch(() => null),
            ])) as [ServerMeta | null, ServerUsage | null])
          : [null, null];
        const st = u?.attributes?.resources;
        const lim = m?.attributes?.limits;
        return {
          id: row.server_id,
          role: row.role,
          server: srv,
          state: u?.attributes?.current_state,
          cpuText: typeof st?.cpu_absolute === "number" ? `${st.cpu_absolute.toFixed(2)}%` : "Unavailable",
          cpuLimitText: typeof lim?.cpu === "number" ? `${lim.cpu}%` : undefined,
          memText: formatGiB(st?.memory_bytes),
          memLimitText: typeof lim?.memory === "number" ? formatLimitGiB(lim.memory) : undefined,
          diskText: formatGiB(st?.disk_bytes),
          diskLimitText: typeof lim?.disk === "number" ? formatLimitGiB(lim.disk) : undefined,
          href: { query: { server: row.server_id, tab: "terminal" } },
        };
      })
    );
  }

  const limits = meta?.attributes?.limits;
  const stats = usage?.attributes?.resources;
  const rawState = usage?.attributes?.current_state;
  const status = stateBadge(rawState, hasToken);
  const powerAllowed = (["start", "restart", "stop"] as const).filter((signal) => perms.includes(`power.${signal}`));

  const cpuVal = typeof stats?.cpu_absolute === "number" ? stats.cpu_absolute : 0;
  const memMiB = typeof stats?.memory_bytes === "number" ? stats.memory_bytes / 1048576 : 0;
  const rxKiB = typeof stats?.network_rx_bytes === "number" ? stats.network_rx_bytes / 1024 : 0;
  const txKiB = typeof stats?.network_tx_bytes === "number" ? stats.network_tx_bytes / 1024 : 0;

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

  const nowTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const liveSamples: TelemetrySample[] = [
    {
      time: nowTime,
      cpu: Number(cpuVal.toFixed(2)),
      memoryMiB: Number(memMiB.toFixed(1)),
      rxKiB: Number(rxKiB.toFixed(1)),
      txKiB: Number(txKiB.toFixed(1)),
    },
  ];

  const allocList = allocationsRes?.data || meta?.attributes?.relationships?.allocations?.data;
  const defaultAlloc = allocList?.find((a) => a.attributes.is_default) || allocList?.[0];
  const resolvedAddress =
    server.address ||
    (defaultAlloc ? `${defaultAlloc.attributes.ip_alias || defaultAlloc.attributes.ip}:${defaultAlloc.attributes.port}` : undefined);
  const resolvedServer: Server = resolvedAddress && !server.address ? { ...server, address: resolvedAddress } : server;

  const logLines =
    consoleLogs && consoleLogs.length > 0
      ? consoleLogs
      : [
          `[Ptero-fly]: Connected to ${server.name} (#${server.identifier}).`,
          hasToken
            ? `[Ptero-fly]: Telemetry state is "${status.label}"${meta?.attributes?.node ? ` on node ${meta.attributes.node}` : ""}.`
            : `[Ptero-fly]: Provider-only mode — no Client API token is attached for this server.`,
          `[Ptero-fly]: Commands typed below execute on your Minecraft server console via Pterodactyl Client API.`,
          `[Ptero-fly]: Polling /logs/latest.log and live resources every 5s. Open Live WebSocket Stream for raw stdout.`,
        ];

  const serverSwitcher =
    available.length > 1 ? (
      <div className="hidden items-center gap-1.5 md:flex">
        {available.map((row) => (
          <Link
            key={row.server_id}
            href={{ query: { server: row.server_id, tab: normalizedTab } }}
            className={`inline-flex h-8 cursor-pointer items-center rounded-lg border px-2.5 text-xs font-medium transition-colors ${
              row.server_id === id
                ? "border-teal-500/50 bg-teal-600/20 text-teal-200"
                : "border-[#272d40] bg-[#131722] text-slate-300 hover:text-white"
            }`}
          >
            {servers[row.server_id].name}
          </Link>
        ))}
      </div>
    ) : null;

  return (
    <PanelShell
      serverName={server.name}
      role={role}
      userEmail={userEmail}
      activeTab={normalizedTab}
      navItems={navItems}
      providerUrl={providerUrl}
      topRightExtra={serverSwitcher}
    >
      {notice && <NoticeBanner notice={notice} clearHref={{ query: { server: id, tab: normalizedTab } }} />}

      {normalizedTab === "home" && (
        <div className="space-y-6">
          <HomeServersView rows={homeRows} addHref={url("add")} />
          <LiveSystemStatus
            serverId={id}
            server={resolvedServer}
            meta={meta}
            usage={usage}
            apiLatencyMs={apiLatencyMs}
            samples={liveSamples}
          />
        </div>
      )}

      {normalizedTab === "terminal" && (
        <TerminalConsole
          serverId={id}
          identifier={server.identifier}
          serverName={server.name}
          address={resolvedAddress}
          stateLabel={status.label}
          stateTone={status.tone}
          rawState={rawState}
          uptimeLabel={hasToken ? formatUptime(stats?.uptime) : "Provider-only"}
          cpuValue={typeof stats?.cpu_absolute === "number" ? `${stats.cpu_absolute.toFixed(2)}%` : "Unavailable"}
          cpuLimitNum={limits?.cpu}
          cpuLimitLabel={typeof limits?.cpu === "number" ? `${limits.cpu}%` : undefined}
          cpuPercent={cpuPct}
          memoryValue={formatGiB(stats?.memory_bytes)}
          memoryLimitMiB={limits?.memory}
          memoryLimitLabel={typeof limits?.memory === "number" ? formatLimitGiB(limits.memory) : undefined}
          memoryPercent={memPct}
          diskValue={formatGiB(stats?.disk_bytes)}
          diskLimitMiB={limits?.disk}
          diskLimitLabel={typeof limits?.disk === "number" ? formatLimitGiB(limits.disk) : undefined}
          diskPercent={diskPct}
          networkRx={formatFileSize(stats?.network_rx_bytes) || "Unavailable"}
          networkTx={formatFileSize(stats?.network_tx_bytes) || "Unavailable"}
          samples={liveSamples}
          powerAllowed={[...powerAllowed]}
          canSendCommand={hasToken && perms.includes("console.send")}
          hasToken={hasToken}
          providerUrl={providerUrl}
          logLines={logLines}
        />
      )}

      {normalizedTab === "status" && (
        <LiveSystemStatus
          serverId={id}
          server={resolvedServer}
          meta={meta}
          usage={usage}
          apiLatencyMs={apiLatencyMs}
          startup={startupRes}
          allocations={allocList}
          samples={liveSamples}
        />
      )}

      {normalizedTab === "files" && <FilesTab dir={dir} items={listing?.data} url={url} providerUrl={providerUrl} />}
      {normalizedTab === "plugins" && <PluginsTab items={listing?.data} />}
      {normalizedTab === "schedules" && <SchedulesTab schedules={schedulesRes?.data} providerUrl={providerUrl} />}
      {normalizedTab === "users" && <UsersTab serverId={id} />}
      {normalizedTab === "backups" && (
        <BackupsTab serverId={id} items={listing?.data} canCreate={perms.includes("backups.create")} />
      )}
      {normalizedTab === "network" && (
        <NetworkTab
          allocations={allocationsRes?.data || meta?.attributes?.relationships?.allocations?.data}
          address={server.address}
          providerUrl={providerUrl}
        />
      )}
      {normalizedTab === "startup" && (
        <StartupTab
          startup={startupRes}
          fallbackInvocation={meta?.attributes?.invocation}
          fallbackVersion={server.version}
        />
      )}
      {normalizedTab === "settings" && <SettingsTab serverId={id} server={server} meta={meta} providerUrl={providerUrl} />}
      {normalizedTab === "activity" && <ActivityTab items={activityRes?.data} />}
      {normalizedTab === "add" && <AddServerPanel userId={userId} userEmail={userEmail} />}
    </PanelShell>
  );
}
