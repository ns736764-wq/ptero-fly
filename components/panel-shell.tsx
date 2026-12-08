import Link from "next/link";
import type { ReactNode } from "react";
import {
  Activity,
  Archive,
  CalendarClock,
  Database,
  ExternalLink,
  Folder,
  Globe,
  Home,
  Image as ImageIcon,
  KeyRound,
  Layers,
  LogOut,
  Network,
  Package,
  Palette,
  PlusCircle,
  ServerCog,
  Settings,
  Sliders,
  Terminal,
  UserCheck,
  Users,
} from "lucide-react";
import { logout } from "@/app/actions";
import type { Role } from "@/lib/permissions";
import { Badge, Button } from "./ui";
import { SkyPanelLogo } from "./sky-panel-logo";

export type NavTabId =
  | "home"
  | "terminal"
  | "status"
  | "players"
  | "files"
  | "plugins"
  | "motd"
  | "world"
  | "icon"
  | "versions"
  | "schedules"
  | "users"
  | "backups"
  | "databases"
  | "network"
  | "startup"
  | "settings"
  | "account"
  | "activity"
  | "add";

export type NavItem = {
  id: NavTabId;
  label: string;
  href: string | { query: Record<string, string> };
};

const iconMap: Record<NavTabId, ReactNode> = {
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

export function PanelShell({
  brandTitle = "SKY-PANEL",
  serverName,
  role,
  userEmail,
  activeTab,
  navItems,
  providerUrl,
  isPreview = false,
  topRightExtra,
  children,
}: {
  brandTitle?: string;
  serverName?: string;
  role?: Role;
  userEmail?: string;
  activeTab: NavTabId;
  navItems: NavItem[];
  providerUrl?: string;
  isPreview?: boolean;
  topRightExtra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      {/* Left Sidebar (Desktop) */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-[#1f2436] bg-[#06070b]/95 backdrop-blur-md lg:flex">
        <div className="flex h-14 items-center gap-2.5 border-b border-[#1f2436] px-4">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/40 bg-orange-500/15 text-orange-300">
            <SkyPanelLogo className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <span className="block truncate text-sm font-bold tracking-wide text-white">{brandTitle}</span>
            <span className="block text-[10px] font-medium uppercase tracking-widest text-slate-400">
              Minecraft Panel
            </span>
          </div>
        </div>

        <nav aria-label="Sidebar navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-4 scrollbar">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <Link
                key={item.id}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`group relative flex h-10 cursor-pointer items-center gap-3 rounded-xl border px-3.5 text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${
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
                  {iconMap[item.id]}
                </span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[#1f2436] p-3">
          {isPreview ? (
            <Link
              href="/"
              className="flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-violet-500/40 bg-violet-600/20 px-3 text-xs font-medium text-violet-200 transition-colors hover:bg-violet-600/35"
            >
              <span>Exit Preview · Sign in</span>
            </Link>
          ) : (
            <div className="space-y-2">
              {userEmail && (
                <p className="truncate px-1 text-xs text-slate-400" title={userEmail}>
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
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-[#1f2436] bg-[#07080d]/85 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-orange-500/40 bg-orange-500/15 text-orange-300 lg:hidden">
              <SkyPanelLogo className="h-4 w-4" />
            </span>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-300 lg:hidden">{brandTitle}</span>
            {serverName && (
              <>
                <span className="text-slate-600 lg:hidden">/</span>
                <span className="truncate text-sm font-semibold text-white">{serverName}</span>
              </>
            )}
            {role && (
              <Badge tone={role === "owner" ? "purple" : role === "operator" ? "amber" : "neutral"} className="hidden sm:inline-flex">
                {role.toUpperCase()}
              </Badge>
            )}
            {isPreview && <Badge tone="teal">UI Preview Mode</Badge>}
          </div>

          <div className="flex items-center gap-2">
            {topRightExtra}
            {providerUrl && (
              <a
                href={providerUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#272d40] bg-[#131722]/90 px-2.5 text-xs font-medium text-slate-200 transition-colors hover:border-orange-500/45 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
              >
                <span className="hidden sm:inline">Provider Panel</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
            {!isPreview && (
              <form action={logout} className="lg:hidden">
                <Button type="submit" variant="default" size="sm" aria-label="Sign out">
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </form>
            )}
          </div>
        </header>

        {/* Mobile Nav Strip */}
        <nav
          aria-label="Mobile server navigation"
          className="flex items-center gap-1.5 overflow-x-auto border-b border-[#1f2436] bg-[#080a10]/90 px-4 py-2 scrollbar lg:hidden"
        >
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <Link
                key={item.id}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-orange-700 text-white"
                    : "border border-[#23283b] bg-[#111520] text-slate-300 hover:text-white"
                }`}
              >
                {iconMap[item.id]}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
