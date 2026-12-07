"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  KeyRound,
  Loader2,
  Package,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import type { CatalogPlugin, CatalogVersion } from "@/app/api/plugins/catalog/route";
import { Badge, Button, Panel } from "./ui";
import { formatFileSize, type ProviderItem } from "./workspace-views";

type PanelPostFn = (body: Record<string, unknown>) => Promise<{ ok: boolean; error?: string; [k: string]: unknown }>;

function formatDownloads(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function PluginsManager({
  installedItems,
  loadingInstalled,
  canEdit,
  onRefreshInstalled,
  onPost,
  isPreview = false,
}: {
  installedItems: ProviderItem[] | null;
  loadingInstalled?: boolean;
  canEdit: boolean;
  onRefreshInstalled?: () => void;
  onPost?: PanelPostFn;
  isPreview?: boolean;
}) {
  const [installedOpen, setInstalledOpen] = useState(false);

  const [source, setSource] = useState<"modrinth" | "curseforge">("modrinth");
  const [query, setQuery] = useState("");
  const [loader, setLoader] = useState("paper");
  const [gameVersion, setGameVersion] = useState("");
  const [cfKey, setCfKey] = useState("");

  const [results, setResults] = useState<CatalogPlugin[]>([]);
  const [searching, setSearching] = useState(true);
  const [needsCfKey, setNeedsCfKey] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [versionPicker, setVersionPicker] = useState<{
    plugin: CatalogPlugin;
    versions: CatalogVersion[];
    loading: boolean;
  } | null>(null);

  const [installingId, setInstallingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ text: string; tone: "green" | "red" } | null>(null);

  const jars = useMemo(
    () => installedItems?.filter(({ attributes: a }) => a.is_file && /\.jar$/i.test(a.name)) ?? null,
    [installedItems]
  );

  const installedNamesLower = useMemo(
    () => (jars ? jars.map((j) => j.attributes.name.toLowerCase()) : []),
    [jars]
  );

  useEffect(() => {
    let cancelled = false;
    try {
      const saved = window.localStorage.getItem("ptero_cf_api_key");
      if (saved) queueMicrotask(() => !cancelled && setCfKey(saved));
    } catch {}

    void fetch("/api/plugins/catalog?action=search&source=modrinth&loader=paper", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { plugins?: CatalogPlugin[] } | null) => {
        if (cancelled) return;
        setResults(data?.plugins || []);
      })
      .catch(() => {
        if (!cancelled) setCatalogError("Unable to reach plugin catalog.");
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const runSearch = useCallback(
    async (
      nextSource = source,
      nextQuery = query,
      nextLoader = loader,
      nextVersion = gameVersion,
      overrideCfKey = cfKey
    ) => {
      setSearching(true);
      setCatalogError(null);
      setNeedsCfKey(false);
      try {
        const params = new URLSearchParams({
          action: "search",
          source: nextSource,
        });
        if (nextQuery.trim()) params.set("query", nextQuery.trim());
        if (nextLoader) params.set("loader", nextLoader);
        if (nextVersion) params.set("gameVersion", nextVersion);

        const headers: HeadersInit = {};
        if (nextSource === "curseforge" && overrideCfKey.trim()) {
          headers["x-curseforge-key"] = overrideCfKey.trim();
        }

        const res = await fetch(`/api/plugins/catalog?${params.toString()}`, {
          headers,
          cache: "no-store",
        });
        const data = (await res.json()) as {
          plugins?: CatalogPlugin[];
          needsKey?: boolean;
          error?: string;
        };

        if (data.needsKey) {
          setNeedsCfKey(true);
          setResults([]);
          return;
        }
        if (!res.ok) {
          setCatalogError(data.error || "Failed to search plugin catalog.");
          setResults([]);
          return;
        }
        setResults(data.plugins || []);
      } catch {
        setCatalogError("Unable to reach plugin catalog.");
      } finally {
        setSearching(false);
      }
    },
    [cfKey, gameVersion, loader, query, source]
  );

  async function installFile(pluginKey: string, downloadUrl: string | null, filename: string) {
    if (isPreview || !onPost) {
      setStatusMsg({ text: "Sign in with a connected server to install plugins into /plugins.", tone: "red" });
      return;
    }
    if (!downloadUrl) {
      setStatusMsg({ text: "Author disabled third-party downloads for this file.", tone: "red" });
      return;
    }
    setInstallingId(pluginKey);
    setStatusMsg(null);
    const res = await onPost({ op: "installPlugin", url: downloadUrl, filename });
    setInstallingId(null);
    if (res.ok) {
      setStatusMsg({ text: `Installed ${filename} into /plugins.`, tone: "green" });
      onRefreshInstalled?.();
    } else {
      setStatusMsg({ text: res.error || `Failed to install ${filename}.`, tone: "red" });
    }
  }

  async function handleQuickInstall(plugin: CatalogPlugin) {
    if (isPreview || !onPost) {
      setStatusMsg({ text: "Sign in with a connected server to install plugins into /plugins.", tone: "red" });
      return;
    }
    if (plugin.latestFile?.downloadUrl) {
      await installFile(plugin.id, plugin.latestFile.downloadUrl, plugin.latestFile.filename);
      return;
    }

    setInstallingId(plugin.id);
    setStatusMsg(null);
    try {
      const params = new URLSearchParams({
        action: "versions",
        source: plugin.source,
        projectId: plugin.id,
      });
      if (loader) params.set("loader", loader);
      if (gameVersion) params.set("gameVersion", gameVersion);
      const headers: HeadersInit = {};
      if (plugin.source === "curseforge" && cfKey.trim()) {
        headers["x-curseforge-key"] = cfKey.trim();
      }
      const res = await fetch(`/api/plugins/catalog?${params.toString()}`, { headers, cache: "no-store" });
      const data = (await res.json()) as { versions?: CatalogVersion[]; error?: string };
      const first = data.versions?.find((v) => v.downloadUrl) || data.versions?.[0];
      if (!first || !first.downloadUrl) {
        setInstallingId(null);
        setStatusMsg({ text: "No downloadable JAR matched your selected loader/version.", tone: "red" });
        return;
      }
      await installFile(plugin.id, first.downloadUrl, first.filename);
    } catch {
      setInstallingId(null);
      setStatusMsg({ text: "Failed to resolve plugin download URL.", tone: "red" });
    }
  }

  async function openVersions(plugin: CatalogPlugin) {
    setVersionPicker({ plugin, versions: [], loading: true });
    try {
      const params = new URLSearchParams({
        action: "versions",
        source: plugin.source,
        projectId: plugin.id,
      });
      if (loader) params.set("loader", loader);
      if (gameVersion) params.set("gameVersion", gameVersion);
      const headers: HeadersInit = {};
      if (plugin.source === "curseforge" && cfKey.trim()) {
        headers["x-curseforge-key"] = cfKey.trim();
      }
      const res = await fetch(`/api/plugins/catalog?${params.toString()}`, { headers, cache: "no-store" });
      const data = (await res.json()) as { versions?: CatalogVersion[] };
      setVersionPicker({ plugin, versions: data.versions || [], loading: false });
    } catch {
      setVersionPicker({ plugin, versions: [], loading: false });
    }
  }

  async function deleteInstalled(filename: string) {
    if (isPreview || !onPost) return;
    setStatusMsg(null);
    const res = await onPost({ op: "deleteFiles", root: "/plugins", files: [filename] });
    if (res.ok) {
      setStatusMsg({ text: `Removed ${filename} from /plugins.`, tone: "green" });
      onRefreshInstalled?.();
    } else {
      setStatusMsg({ text: res.error || "Could not remove plugin.", tone: "red" });
    }
  }

  return (
    <div className="space-y-5">
      {/* 1. Long Full-Width Installed Plugins Button at Top */}
      <div className="overflow-hidden rounded-2xl border border-[#23283b] bg-[#0e111a]/95 shadow-lg shadow-black/25 backdrop-blur-md">
        <button
          type="button"
          onClick={() => setInstalledOpen((v) => !v)}
          aria-expanded={installedOpen}
          className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/15 text-emerald-300">
              <Package className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-base font-semibold text-white">Installed Plugins</span>
                <Badge tone="teal">
                  {jars ? `${jars.length} JAR ${jars.length === 1 ? "file" : "files"}` : "Loading…"}
                </Badge>
              </div>
              <p className="mt-0.5 truncate text-xs text-slate-400">
                View, refresh, or remove <code className="font-mono text-slate-300">.jar</code> plugins inside{" "}
                <code className="font-mono text-slate-300">/plugins</code>
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 text-xs font-medium text-teal-300">
            <span className="hidden sm:inline">{installedOpen ? "Hide list" : "View installed"}</span>
            {installedOpen ? (
              <ChevronUp className="h-5 w-5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
        </button>

        {installedOpen && (
          <div className="border-t border-[#1f2436] bg-[#080a11]/85 p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-400">
                Active folder: <code className="font-mono text-slate-200">/plugins</code>
              </span>
              {onRefreshInstalled && (
                <Button type="button" variant="default" size="sm" onClick={onRefreshInstalled} disabled={loadingInstalled}>
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingInstalled ? "animate-spin" : ""}`} aria-hidden="true" />
                  <span>Refresh</span>
                </Button>
              )}
            </div>

            {!jars ? (
              <p className="py-4 text-center text-xs text-slate-400">Loading /plugins directory…</p>
            ) : jars.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                No <code className="font-mono">.jar</code> plugins installed yet. Install one below!
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {jars.map(({ attributes: a }, index) => {
                  const size = formatFileSize(a.size ?? a.bytes);
                  return (
                    <div
                      key={`${a.name}-${index}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#23283b] bg-[#0e111a] px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Package className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                        <span className="truncate font-mono text-xs text-slate-100">{a.name}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {size && <span className="font-mono text-[11px] text-slate-400 tabular-nums">{size}</span>}
                        {canEdit && !isPreview && (
                          <button
                            type="button"
                            onClick={() => void deleteInstalled(a.name)}
                            aria-label={`Delete ${a.name}`}
                            className="cursor-pointer rounded-md p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {statusMsg && (
        <div
          role="status"
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs ${
            statusMsg.tone === "green"
              ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/35 bg-rose-500/10 text-rose-200"
          }`}
        >
          <span>{statusMsg.text}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="cursor-pointer underline">
            Dismiss
          </button>
        </div>
      )}

      {/* 2. Modrinth & CurseForge Plugin Store Below */}
      <Panel className="space-y-4">
        <div className="flex flex-col gap-3 border-b border-[#23283b] pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-lg font-bold text-white">Plugin Library</h1>
            <p className="text-xs text-slate-400">
              Search and install Minecraft plugins directly into <code className="font-mono text-slate-300">/plugins</code>
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-[#272d40] bg-[#07090f] p-1">
            {(["modrinth", "curseforge"] as const).map((src) => {
              const active = source === src;
              return (
                <button
                  key={src}
                  type="button"
                  onClick={() => {
                    setSource(src);
                    void runSearch(src, query, loader, gameVersion, cfKey);
                  }}
                  className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors ${
                    active ? "bg-teal-600 text-white" : "text-slate-300 hover:text-white"
                  }`}
                >
                  {src === "modrinth" ? "Modrinth" : "CurseForge"}
                </button>
              );
            })}
          </div>
        </div>

        {/* Search & Filters */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch(source, query, loader, gameVersion, cfKey);
          }}
          className="grid grid-cols-1 gap-2.5 md:grid-cols-12"
        >
          <div className="flex items-center rounded-xl border border-[#272d40] bg-[#07090f] px-3 md:col-span-6">
            <Search className="mr-2 h-4 w-4 text-slate-400" aria-hidden="true" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${source === "modrinth" ? "Modrinth" : "CurseForge"} plugins (e.g. LuckPerms, EssentialsX, Chunky)…`}
              className="h-10 w-full bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
            />
          </div>

          <select
            value={loader}
            onChange={(e) => {
              const next = e.target.value;
              setLoader(next);
              void runSearch(source, query, next, gameVersion, cfKey);
            }}
            aria-label="Plugin loader"
            className="h-10 cursor-pointer rounded-xl border border-[#272d40] bg-[#07090f] px-3 text-xs text-white md:col-span-2"
          >
            <option value="">All Loaders</option>
            <option value="paper">Paper</option>
            <option value="spigot">Spigot</option>
            <option value="bukkit">Bukkit</option>
            <option value="purpur">Purpur</option>
            <option value="folia">Folia</option>
            <option value="velocity">Velocity</option>
            <option value="bungeecord">BungeeCord</option>
          </select>

          <select
            value={gameVersion}
            onChange={(e) => {
              const next = e.target.value;
              setGameVersion(next);
              void runSearch(source, query, loader, next, cfKey);
            }}
            aria-label="Minecraft version"
            className="h-10 cursor-pointer rounded-xl border border-[#272d40] bg-[#07090f] px-3 text-xs text-white md:col-span-2"
          >
            <option value="">Any MC Version</option>
            <option value="1.21.4">1.21.4</option>
            <option value="1.21.1">1.21.1</option>
            <option value="1.21">1.21</option>
            <option value="1.20.4">1.20.4</option>
            <option value="1.20.1">1.20.1</option>
            <option value="1.19.4">1.19.4</option>
            <option value="1.18.2">1.18.2</option>
          </select>

          <Button type="submit" variant="teal" className="h-10 md:col-span-2" disabled={searching}>
            {searching ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
            <span>{searching ? "Searching" : "Search"}</span>
          </Button>
        </form>

        {/* CurseForge API Key Prompt if not configured on server */}
        {source === "curseforge" && needsCfKey && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs">
            <div className="flex items-center gap-2 font-semibold text-amber-200">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>CurseForge API Key Required</span>
            </div>
            <p className="mt-1 text-amber-100/80">
              CurseForge requires an API key (<code className="font-mono">CURSEFORGE_API_KEY</code>). Paste your free CurseForge Studio API key below to browse and install CurseForge plugins:
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                try {
                  window.localStorage.setItem("ptero_cf_api_key", cfKey.trim());
                } catch {}
                void runSearch("curseforge", query, loader, gameVersion, cfKey.trim());
              }}
              className="mt-3 flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="password"
                value={cfKey}
                onChange={(e) => setCfKey(e.target.value)}
                placeholder="$2a$10$..."
                required
                className="h-9 flex-1 rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-xs text-white"
              />
              <Button type="submit" variant="teal" size="sm" className="h-9">
                Save &amp; Load CurseForge
              </Button>
            </form>
          </div>
        )}

        {catalogError && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {catalogError}
          </div>
        )}

        {/* Version Picker Drawer */}
        {versionPicker && (
          <div className="rounded-2xl border border-teal-500/40 bg-[#080b13] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1f2436] pb-3">
              <div>
                <h2 className="text-sm font-semibold text-white">Select Version — {versionPicker.plugin.title}</h2>
                <p className="text-xs text-slate-400">Choose an exact build to download into /plugins</p>
              </div>
              <Button type="button" variant="ghost" size="sm" onClick={() => setVersionPicker(null)}>
                Close
              </Button>
            </div>

            {versionPicker.loading ? (
              <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin text-teal-300" aria-hidden="true" />
                <span>Fetching compatible versions…</span>
              </div>
            ) : versionPicker.versions.length === 0 ? (
              <p className="py-5 text-center text-xs text-slate-400">No JAR versions matched the selected filters.</p>
            ) : (
              <div className="mt-3 max-h-64 space-y-2 overflow-y-auto scrollbar">
                {versionPicker.versions.map((ver) => {
                  const isInstalled = installedNamesLower.includes(ver.filename.toLowerCase());
                  const busy = installingId === ver.id;
                  return (
                    <div
                      key={ver.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#23283b] bg-[#0e111a] px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-mono font-semibold text-white">{ver.filename}</p>
                        <p className="text-slate-400">
                          {ver.versionNumber} · {ver.gameVersions.slice(0, 4).join(", ") || "All MC"}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {isInstalled && <Badge tone="green">Installed</Badge>}
                        <Button
                          type="button"
                          variant="teal"
                          size="sm"
                          disabled={busy || !ver.downloadUrl || isPreview}
                          onClick={() => void installFile(ver.id, ver.downloadUrl, ver.filename)}
                        >
                          {busy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{busy ? "Installing…" : "Install"}</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Plugin Results Grid */}
        {searching ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-teal-300" aria-hidden="true" />
            <span>Searching {source === "modrinth" ? "Modrinth" : "CurseForge"}…</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {results.map((plugin) => {
              const slugNorm = plugin.slug.toLowerCase().replace(/[^a-z0-9]/g, "");
              const alreadyInstalled = installedNamesLower.some((n) =>
                n.replace(/[^a-z0-9]/g, "").includes(slugNorm)
              );
              const busy = installingId === plugin.id;

              return (
                <div
                  key={`${plugin.source}-${plugin.id}`}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-[#23283b] bg-[#090b12]/90 p-4 transition-colors hover:border-[#323a54]"
                >
                  <div className="flex items-start gap-3.5">
                    {plugin.iconUrl ? (
                      <Image
                        src={plugin.iconUrl}
                        alt={plugin.title}
                        width={44}
                        height={44}
                        className="h-11 w-11 shrink-0 rounded-xl border border-[#272d40] bg-[#131722] object-cover"
                      />
                    ) : (
                      <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#272d40] bg-[#131722] text-teal-300">
                        <Package className="h-5 w-5" aria-hidden="true" />
                      </span>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <h3 className="truncate text-sm font-bold text-white">{plugin.title}</h3>
                          {alreadyInstalled && (
                            <Badge tone="green">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              <span>Installed</span>
                            </Badge>
                          )}
                        </div>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {formatDownloads(plugin.downloads)} DL
                        </span>
                      </div>

                      <p className="text-[11px] text-slate-400">by {plugin.author}</p>
                      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-300">{plugin.description}</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1c2030] pt-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {plugin.categories.slice(0, 3).map((cat) => (
                        <Badge key={cat} tone="neutral">
                          {cat}
                        </Badge>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <a
                        href={plugin.pageUrl}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open ${plugin.title} page`}
                        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#272d40] bg-[#131722] text-slate-300 hover:text-white"
                      >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                      <Button type="button" variant="default" size="sm" onClick={() => void openVersions(plugin)}>
                        Versions
                      </Button>
                      <Button
                        type="button"
                        variant="teal"
                        size="sm"
                        disabled={busy || isPreview}
                        title={isPreview ? "Sign in with a live server to install" : `Install ${plugin.title} into /plugins`}
                        onClick={() => void handleQuickInstall(plugin)}
                      >
                        {busy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{busy ? "Installing…" : "Install"}</span>
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}
