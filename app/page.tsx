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
import { PanelShell, type NavItem, type NavTabId } from "@/components/panel-shell";
import { type SafeServer } from "@/components/ptero-tabs";
import { PteroWorkspace } from "@/components/ptero-workspace";
import { Badge, Button } from "@/components/ui";
import {
  AddServerPanel,
  SystemStatusPanel,
  type ServerMeta,
  type ServerUsage,
} from "@/components/workspace-views";
import { loadWorkspace, timedClientGet, type Server } from "@/lib/hosting";
import { type Role } from "@/lib/permissions";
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

const validTabs = new Set<NavTabId>([
  "home",
  "terminal",
  "status",
  "files",
  "plugins",
  "schedules",
  "users",
  "backups",
  "network",
  "startup",
  "settings",
  "activity",
  "add",
]);

function withFastTimeout<T>(promise: Promise<T>, fallback: T, ms = 1400): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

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
      userEmail={user.email}
      rawTab={query.tab}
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
      title: "Live WebSocket Console & Power",
      desc: "Instant terminal streaming, command dispatch, and power controls.",
    },
    {
      icon: <Activity className="h-4 w-4 text-violet-400" aria-hidden="true" />,
      title: "System Space & Live Graphs",
      desc: "Real-time CPU, memory, disk, network allocations, and hardware specs.",
    },
    {
      icon: <Package className="h-4 w-4 text-emerald-400" aria-hidden="true" />,
      title: "In-App Files, Plugins & Backups",
      desc: "Edit configs, inspect plugin JARs, create/download backups, and edit startup vars.",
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
            Sign in to connect your Pterodactyl panel, inspect live hardware specs, edit files, send console commands, and manage backups.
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
              Pterodactyl Client API keys remain encrypted on the server and are never exposed to the browser.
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
  userEmail,
  rawTab,
  notice,
}: {
  available: { server_id: string; role: Role }[];
  servers: Record<string, Server>;
  selected: { server_id: string; role: Role };
  userEmail?: string;
  rawTab?: string;
  notice: { text: string; tone: "green" | "red" } | null;
}) {
  const server = servers[selected.server_id];
  const hasToken = Boolean(server.token);
  const initialTab: NavTabId =
    rawTab === "overview"
      ? "terminal"
      : rawTab && validTabs.has(rawTab as NavTabId)
      ? (rawTab as NavTabId)
      : "terminal";

  // Sanitize server objects so secret API keys never serialize to the browser
  const safeServers: SafeServer[] = available.map((row) => {
    const s = servers[row.server_id];
    return {
      id: row.server_id,
      name: s.name,
      panel: s.panel,
      identifier: s.identifier,
      hasToken: Boolean(s.token),
      address: s.address,
      plan: s.plan,
      renewal: s.renewal,
      version: s.version,
      sftp: s.sftp,
      source: s.source,
      role: row.role,
    };
  });

  // Fast bounded SSR prefetch so page shell renders immediately even if Pterodactyl host is slow
  const emptyTimed = { data: null, latencyMs: null };
  const [metaTimed, usageTimed] = hasToken
    ? await Promise.all([
        withFastTimeout(timedClientGet(server, ""), emptyTimed, 1400),
        withFastTimeout(timedClientGet(server, "/resources"), emptyTimed, 1400),
      ])
    : [emptyTimed, emptyTimed];

  return (
    <>
      {notice && (
        <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6">
          <NoticeBanner notice={notice} clearHref={`/?server=${encodeURIComponent(selected.server_id)}&tab=${initialTab}`} />
        </div>
      )}
      <PteroWorkspace
        servers={safeServers}
        selectedId={selected.server_id}
        initialTab={initialTab}
        userEmail={userEmail}
        initialMeta={metaTimed.data as ServerMeta | null}
        initialUsage={usageTimed.data as ServerUsage | null}
        initialLatencyMs={usageTimed.latencyMs ?? metaTimed.latencyMs}
      />
    </>
  );
}
