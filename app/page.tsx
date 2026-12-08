import nextDynamic from "next/dynamic";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Archive,
  CheckCircle2,
  Eye,
  KeyRound,
  Lock,
  Package,
  ShieldAlert,
  Terminal,
} from "lucide-react";
import { AuthCard } from "@/components/auth-card";
import { PanelShell, type NavItem, type NavTabId } from "@/components/panel-shell";
import { type SafeServer } from "@/components/ptero-tabs";
import { ClearWorkspaceCache } from "@/components/clear-workspace-cache";
import { SkyPanelLogo } from "@/components/sky-panel-logo";
import { Badge } from "@/components/ui";
import { loadWorkspace, type Server } from "@/lib/hosting";
import { type Role } from "@/lib/permissions";

const MfaChallengeCard = nextDynamic(() =>
  import("@/components/mfa-security").then((m) => m.MfaChallengeCard)
);
const WorkspaceAuthenticatorButton = nextDynamic(() =>
  import("@/components/mfa-security").then((m) => m.WorkspaceAuthenticatorButton)
);
const PteroWorkspace = nextDynamic(() =>
  import("@/components/ptero-workspace").then((m) => m.PteroWorkspace)
);
const AddServerPanel = nextDynamic(() =>
  import("@/components/workspace-views").then((m) => m.AddServerPanel)
);
const SystemStatusPanel = nextDynamic(() =>
  import("@/components/workspace-views").then((m) => m.SystemStatusPanel)
);

export const dynamic = "force-dynamic";

const notices: Record<string, { text: string; tone: "green" | "red" }> = {
  accepted: { text: "Request accepted by provider.", tone: "green" },
  failed: { text: "Request failed. Check your access and provider connection.", tone: "red" },
  signin: { text: "Sign-in failed. Check your email and password.", tone: "red" },
  signup_check_email: { text: "Account created! Check your inbox for a confirmation link before signing in.", tone: "green" },
  signup_failed: { text: "Could not create account. Use a valid email, matching 8+ character passwords, or try signing in.", tone: "red" },
  oauth_failed: { text: "OAuth sign-in could not be completed. Confirm the provider (Google or Discord) and Redirect URLs in Supabase Auth.", tone: "red" },
  email_confirmed: { text: "Email confirmed! You can now sign in to your workspace.", tone: "green" },
  connected: { text: "Pterodactyl panel verified and servers imported.", tone: "green" },
  connect_failed: { text: "Could not connect panel. Check the HTTPS Panel URL and Client API Key (ptlc_...).", tone: "red" },
  disconnected: { text: "Server disconnected from your workspace.", tone: "green" },
};

const validTabs = new Set<NavTabId>([
  "home",
  "terminal",
  "status",
  "players",
  "files",
  "plugins",
  "motd",
  "world",
  "icon",
  "versions",
  "schedules",
  "users",
  "backups",
  "databases",
  "network",
  "startup",
  "settings",
  "account",
  "activity",
  "add",
]);

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  if (query.code) {
    redirect(`/auth/callback?code=${encodeURIComponent(query.code)}`);
  }
  if (query.token_hash && query.type) {
    redirect(
      `/auth/confirm?token_hash=${encodeURIComponent(query.token_hash)}&type=${encodeURIComponent(query.type)}`
    );
  }
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const workspace = configured ? await loadWorkspace().catch(() => undefined) : null;
  const user = workspace?.user ?? null;
  const servers = workspace?.servers ?? {};
  const available = workspace?.rows.filter((row) => Object.hasOwn(servers, row.server_id)) || [];
  const selected = query.server ? available.find((row) => row.server_id === query.server) : available[0];
  const notice =
    query.message && Object.hasOwn(notices, query.message)
      ? notices[query.message]
      : query.error_description
        ? { text: String(query.error_description).slice(0, 180), tone: "red" as const }
        : null;

  if (!user) {
    return (
      <div className="min-h-screen">
        {workspace && <ClearWorkspaceCache />}
        <header className="sticky top-0 z-20 border-b border-[#1f2436] bg-[#07080d]/85 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/40 bg-orange-500/15 text-orange-300">
                <SkyPanelLogo className="h-4 w-4" />
              </span>
              <span className="text-sm font-bold tracking-wide text-white">SKY-PANEL</span>
            </Link>

            <Link
              href="/preview"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#272d40] bg-[#131722]/90 px-3 text-xs font-medium text-slate-200 transition-colors hover:border-orange-500/45 hover:text-white"
            >
              <Eye className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
              <span>Preview Panel UI</span>
            </Link>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          {notice && <NoticeBanner notice={notice} clearHref="/" />}
          <EntryView
            configured={configured}
            unavailable={workspace === undefined}
            initialMode={query.mode === "signup" ? "signup" : "signin"}
          />
        </main>
      </div>
    );
  }

  if (workspace?.mfaRequired) {
    return (
      <div className="min-h-screen">
        <header className="sticky top-0 z-20 border-b border-[#1f2436] bg-[#07080d]/85 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/40 bg-orange-500/15 text-orange-300">
                <SkyPanelLogo className="h-4 w-4" />
              </span>
              <span className="text-sm font-bold tracking-wide text-white">SKY-PANEL</span>
            </Link>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          <MfaChallengeCard userEmail={user.email} />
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
          <div className="flex items-center gap-2">
            <WorkspaceAuthenticatorButton />
            <Link
              href="/preview"
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#272d40] bg-[#131722]/90 px-3 text-xs font-medium text-slate-200 transition-colors hover:border-orange-500/45 hover:text-white"
            >
              <Eye className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
              <span>Preview Panel</span>
            </Link>
          </div>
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
      key={`${user.id}:${selected.role}`}
      available={available}
      servers={servers}
      selected={selected}
      userId={user.id}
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

function EntryView({
  configured,
  unavailable,
  initialMode,
}: {
  configured: boolean;
  unavailable: boolean;
  initialMode: "signin" | "signup";
}) {
  const highlights = [
    {
      icon: <Terminal className="h-4 w-4 text-orange-400" aria-hidden="true" />,
      title: "1-Hop WebSocket Console, Telemetry & Install Streams",
      desc: "Instant commands with Up/Down history, Force Kill, CPU/RAM graphs, and live Wings install & transfer logs.",
    },
    {
      icon: <Package className="h-4 w-4 text-emerald-400" aria-hidden="true" />,
      title: "Modrinth, Hangar & CurseForge Installer",
      desc: "Filter releases & versions across three registries and pull plugin JARs directly into /plugins.",
    },
    {
      icon: <Archive className="h-4 w-4 text-amber-300" aria-hidden="true" />,
      title: "Automated Schedule Backups & Live % Rings",
      desc: "Track every manual and scheduled backup across all pages with circular progress indicators, lock, and restore.",
    },
    {
      icon: <KeyRound className="h-4 w-4 text-violet-300" aria-hidden="true" />,
      title: "Files (chmod / URL Pull), Databases & SSH Keys",
      desc: "Upload, compress, chmod, or pull remote archives, manage MySQL DBs, dynamic subusers, 2FA & SSH keys.",
    },
  ];

  return (
    <div className="mx-auto my-4 grid max-w-4xl grid-cols-1 overflow-hidden rounded-3xl border border-[#23283b] bg-[#0e111a]/90 shadow-2xl shadow-black/50 backdrop-blur-md lg:my-10 lg:grid-cols-12">
      <div className="flex flex-col justify-between border-b border-[#23283b] bg-gradient-to-br from-orange-950/35 via-[#0e111a] to-[#120e0b] p-7 lg:col-span-6 lg:border-b-0 lg:border-r lg:p-9">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="teal">
              <Lock className="h-3 w-3" aria-hidden="true" />
              <span>Encrypted Workspace</span>
            </Badge>
            <Badge tone="neutral">Pterodactyl Client API</Badge>
          </div>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Instant Minecraft server control, built cleanly.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-300">
            Connect any Pterodactyl panel with just your Panel URL and API key. Stream console output, edit or chmod configs, track automated backups with live progress rings, install plugins, and manage 2FA &amp; SFTP SSH keys in one workspace.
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
            <AuthCard initialMode={initialMode} />

            <div className="mt-5 border-t border-[#23283b] pt-4 text-center">
              <Link
                href="/preview"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-orange-300 hover:text-orange-200"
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
  notice,
}: {
  available: { server_id: string; role: Role }[];
  servers: Record<string, Server>;
  selected: { server_id: string; role: Role };
  userId: string;
  userEmail?: string;
  rawTab?: string;
  notice: { text: string; tone: "green" | "red" } | null;
}) {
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

  // Render the workspace immediately (<50ms) and hydrate from local cache + live stream on the client
  return (
    <>
      {notice && (
        <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6">
          <NoticeBanner notice={notice} clearHref={`/?server=${encodeURIComponent(selected.server_id)}&tab=${initialTab}`} />
        </div>
      )}
      <PteroWorkspace
        key={selected.server_id}
        userId={userId}
        servers={safeServers}
        selectedId={selected.server_id}
        initialTab={initialTab}
        userEmail={userEmail}
      />
    </>
  );
}
