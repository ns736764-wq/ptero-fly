"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  ExternalLink,
  Loader2,
  Package,
  RefreshCw,
  Search,
  ServerCog,
  Trash2,
  X,
} from "lucide-react";
import type { CatalogPlugin, CatalogPluginDetails, CatalogVersion } from "@/app/api/plugins/catalog/route";
import { Badge, Button, Panel } from "./ui";
import { formatFileSize, type ProviderItem } from "./workspace-views";

type PanelPostFn = (body: Record<string, unknown>) => Promise<{ ok: boolean; error?: string; [k: string]: unknown }>;

type PluginSource = "modrinth" | "hangar" | "curseforge";

const SOURCE_LABELS: Record<PluginSource, string> = {
  modrinth: "Modrinth",
  hangar: "Hangar",
  curseforge: "CurseForge",
};

const searchMemCache = new Map<string, { plugins: CatalogPlugin[]; page: number; totalPages: number }>();
const detailsMemCache = new Map<string, CatalogPluginDetails | null>();
const versionsMemCache = new Map<string, CatalogVersion[]>();

function formatDownloads(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

type SelectOption = { value: string; label: string; tag?: string };
type SelectGroup = { label?: string; options: SelectOption[] };

function ThemedSelect({
  value,
  onChange,
  placeholder,
  ariaLabel,
  groups,
  allowCustom = false,
  className = "",
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  ariaLabel: string;
  groups: SelectGroup[];
  allowCustom?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [customInput, setCustomInput] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [open]);

  const selectedLabel = useMemo(() => {
    if (!value) return placeholder;
    for (const g of groups) {
      const found = g.options.find((o) => o.value === value);
      if (found) return found.label;
    }
    return value;
  }, [groups, placeholder, value]);

  function applyCustom() {
    const trimmed = customInput.trim();
    if (!trimmed) return;
    onChange(trimmed);
    setCustomInput("");
    setOpen(false);
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 text-xs transition-colors ${
          open
            ? "border-orange-500/70 bg-[#0b0e17] text-white ring-2 ring-orange-500/20"
            : "border-[#272d40] bg-[#07090f] text-white hover:border-[#37405c]"
        }`}
      >
        <span className="truncate font-medium">{selectedLabel}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${open ? "rotate-180 text-orange-300" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-0 right-0 z-40 mt-1.5 overflow-hidden rounded-xl border border-[#2a3147] bg-[#0b0e17]/98 shadow-2xl shadow-black/80 backdrop-blur-md md:min-w-52"
        >
          {allowCustom && (
            <div className="flex items-center gap-1.5 border-b border-[#1f2436] bg-[#080a11] p-2">
              <input
                type="text"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    applyCustom();
                  }
                }}
                placeholder="Custom (e.g. 1.21.5)"
                className="h-7 min-w-0 flex-1 rounded-lg border border-[#272d40] bg-[#07090f] px-2 font-mono text-[11px] text-white placeholder:text-slate-500 focus:border-orange-500/70 focus:outline-none"
              />
              <button
                type="button"
                onClick={applyCustom}
                className="h-7 shrink-0 cursor-pointer rounded-lg bg-orange-700 px-2 text-[11px] font-semibold text-white hover:bg-orange-600"
              >
                Use
              </button>
            </div>
          )}

          <div className="max-h-64 overflow-y-auto p-1.5">
            {groups.map((group, gi) => (
              <div key={group.label || `group-${gi}`} className={gi > 0 ? "mt-1.5 border-t border-[#1c2030] pt-1.5" : ""}>
                {group.label && (
                  <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    {group.label}
                  </div>
                )}
                {group.options.map((opt) => {
                  const active = opt.value === value;
                  return (
                    <button
                      key={`${group.label || "root"}-${opt.value || "all"}`}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        onChange(opt.value);
                        setOpen(false);
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                        active
                          ? "bg-orange-600/15 font-semibold text-orange-200"
                          : "text-slate-300 hover:bg-[#141927] hover:text-white"
                      }`}
                    >
                      <span className="truncate">{opt.label}</span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {opt.tag && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                            {opt.tag}
                          </span>
                        )}
                        {active && <Check className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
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

  const [source, setSource] = useState<PluginSource>("modrinth");
  const [query, setQuery] = useState("");
  const [loader, setLoader] = useState("paper");
  const [gameVersion, setGameVersion] = useState("");
  const [mcVersions, setMcVersions] = useState<{ releases: string[]; betas: string[] }>({
    releases: ["1.21.4", "1.21.1", "1.21", "1.20.4", "1.20.1", "1.19.4", "1.18.2"],
    betas: [],
  });
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const libraryTopRef = useRef<HTMLDivElement>(null);

  const [results, setResults] = useState<CatalogPlugin[]>([]);
  const [searching, setSearching] = useState(true);
  const [needsCfKey, setNeedsCfKey] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [versionPicker, setVersionPicker] = useState<{
    plugin: CatalogPlugin;
    versions: CatalogVersion[];
    loading: boolean;
  } | null>(null);

  const [pluginModal, setPluginModal] = useState<{
    plugin: CatalogPlugin;
    details: CatalogPluginDetails | null;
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

    void fetch("/api/plugins/catalog?action=game_versions")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { releases?: string[]; betas?: string[] } | null) => {
        if (cancelled || !data) return;
        if (Array.isArray(data.releases) && data.releases.length > 0) {
          setMcVersions({
            releases: data.releases,
            betas: Array.isArray(data.betas) ? data.betas : [],
          });
        }
      })
      .catch(() => {});

    const initUrl = "/api/plugins/catalog?action=search&source=modrinth&loader=paper&page=1";
    const initHit = searchMemCache.get(initUrl);
    if (initHit) {
      queueMicrotask(() => {
        if (cancelled) return;
        setResults(initHit.plugins);
        setPage(initHit.page);
        setTotalPages(initHit.totalPages);
        setSearching(false);
      });
    } else {
      void fetch(initUrl)
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { plugins?: CatalogPlugin[]; page?: number; totalPages?: number } | null) => {
          if (cancelled) return;
          const plugins = data?.plugins || [];
          const p = data?.page || 1;
          const tp = data?.totalPages || 1;
          if (plugins.length > 0) searchMemCache.set(initUrl, { plugins, page: p, totalPages: tp });
          setResults(plugins);
          setPage(p);
          setTotalPages(tp);
        })
        .catch(() => {
          if (!cancelled) setCatalogError("Unable to reach plugin catalog.");
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, []);

  const runSearch = useCallback(
    async (
      nextSource: PluginSource = source,
      nextQuery = query,
      nextLoader = loader,
      nextVersion = gameVersion,
      nextPage = 1
    ) => {
      setCatalogError(null);
      setNeedsCfKey(false);
      setPage(nextPage);

      const params = new URLSearchParams({
        action: "search",
        source: nextSource,
        page: String(nextPage),
      });
      if (nextQuery.trim()) params.set("query", nextQuery.trim());
      if (nextLoader) params.set("loader", nextLoader);
      if (nextVersion) params.set("gameVersion", nextVersion);

      const url = `/api/plugins/catalog?${params.toString()}`;
      const hit = searchMemCache.get(url);
      if (hit) {
        setResults(hit.plugins);
        setPage(hit.page);
        setTotalPages(hit.totalPages);
        setSearching(false);
        return;
      }

      setSearching(true);
      try {
        const res = await fetch(url);
        const data = (await res.json()) as {
          plugins?: CatalogPlugin[];
          page?: number;
          totalPages?: number;
          needsKey?: boolean;
          error?: string;
        };

        if (data.needsKey) {
          setNeedsCfKey(true);
          setResults([]);
          setTotalPages(1);
          return;
        }
        if (!res.ok) {
          setCatalogError(data.error || "Failed to search plugin catalog.");
          setResults([]);
          setTotalPages(1);
          return;
        }
        const plugins = data.plugins || [];
        const p = data.page || nextPage;
        const tp = data.totalPages || 1;
        if (plugins.length > 0) searchMemCache.set(url, { plugins, page: p, totalPages: tp });
        setResults(plugins);
        setPage(p);
        setTotalPages(tp);
      } catch {
        setCatalogError("Unable to reach plugin catalog.");
      } finally {
        setSearching(false);
      }
    },
    [gameVersion, loader, query, source]
  );

  const visiblePages = useMemo(() => {
    const maxVisible = Math.min(5, totalPages);
    let start = Math.max(1, page - 2);
    let end = start + maxVisible - 1;
    if (end > totalPages) {
      end = totalPages;
      start = Math.max(1, end - maxVisible + 1);
    }
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }, [page, totalPages]);

  function goToPage(targetPage: number) {
    if (targetPage < 1 || targetPage > totalPages || targetPage === page || searching) return;
    libraryTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    void runSearch(source, query, loader, gameVersion, targetPage);
  }

  useEffect(() => {
    if (!pluginModal) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setPluginModal(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pluginModal]);

  async function openPluginModal(plugin: CatalogPlugin) {
    const detailParams = new URLSearchParams({
      action: "details",
      source: plugin.source,
      projectId: plugin.id,
    });
    const versionParams = new URLSearchParams({
      action: "versions",
      source: plugin.source,
      projectId: plugin.id,
    });
    if (loader) versionParams.set("loader", loader);
    if (gameVersion) versionParams.set("gameVersion", gameVersion);

    const detailUrl = `/api/plugins/catalog?${detailParams.toString()}`;
    const versionUrl = `/api/plugins/catalog?${versionParams.toString()}`;
    const cachedDetails = detailsMemCache.get(detailUrl);
    const cachedVersions = versionsMemCache.get(versionUrl);

    if (cachedDetails !== undefined && cachedVersions !== undefined) {
      setPluginModal({
        plugin,
        details: cachedDetails,
        versions: cachedVersions,
        loading: false,
      });
      return;
    }

    setPluginModal({
      plugin,
      details: cachedDetails ?? null,
      versions: cachedVersions ?? [],
      loading: true,
    });
    try {
      const [detailRes, versionRes] = await Promise.all([
        cachedDetails !== undefined ? Promise.resolve(null) : fetch(detailUrl),
        cachedVersions !== undefined ? Promise.resolve(null) : fetch(versionUrl),
      ]);
      const detailData =
        detailRes && detailRes.ok ? ((await detailRes.json()) as { details?: CatalogPluginDetails }) : null;
      const versionData =
        versionRes && versionRes.ok ? ((await versionRes.json()) as { versions?: CatalogVersion[] }) : null;

      const finalDetails = cachedDetails !== undefined ? cachedDetails : detailData?.details || null;
      const finalVersions = cachedVersions !== undefined ? cachedVersions : versionData?.versions || [];
      if (detailData) detailsMemCache.set(detailUrl, finalDetails);
      if (versionData) versionsMemCache.set(versionUrl, finalVersions);

      setPluginModal((prev) =>
        prev && prev.plugin.id === plugin.id
          ? {
              plugin,
              details: finalDetails,
              versions: finalVersions,
              loading: false,
            }
          : prev
      );
    } catch {
      setPluginModal((prev) => (prev ? { ...prev, loading: false } : null));
    }
  }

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
      const res = await fetch(`/api/plugins/catalog?${params.toString()}`, { cache: "no-store" });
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
      const res = await fetch(`/api/plugins/catalog?${params.toString()}`, { cache: "no-store" });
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
          className="flex w-full cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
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

          <div className="flex shrink-0 items-center gap-2 text-xs font-medium text-orange-300">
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

      {/* 2. Modrinth, Hangar & CurseForge Plugin Store Below */}
      <div ref={libraryTopRef}>
      <Panel className="space-y-4">
        <div className="flex flex-col gap-3 border-b border-[#23283b] pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-lg font-bold text-white">Plugin Library</h1>
            <p className="text-xs text-slate-400">
              Search and install Minecraft plugins directly into <code className="font-mono text-slate-300">/plugins</code>
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-[#272d40] bg-[#07090f] p-1">
            {(["modrinth", "hangar", "curseforge"] as const).map((src) => {
              const active = source === src;
              return (
                <button
                  key={src}
                  type="button"
                  onClick={() => {
                    setSource(src);
                    void runSearch(src, query, loader, gameVersion);
                  }}
                  className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    active ? "bg-orange-700 text-white" : "text-slate-300 hover:text-white"
                  }`}
                >
                  {SOURCE_LABELS[src]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Search & Filters */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch(source, query, loader, gameVersion);
          }}
          className="grid grid-cols-1 gap-2.5 md:grid-cols-12"
        >
          <div className="flex items-center rounded-xl border border-[#272d40] bg-[#07090f] px-3 md:col-span-6">
            <Search className="mr-2 h-4 w-4 text-slate-400" aria-hidden="true" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${SOURCE_LABELS[source]} plugins (e.g. LuckPerms, EssentialsX, ViaVersion)…`}
              className="h-10 w-full bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
            />
          </div>

          <ThemedSelect
            value={loader}
            onChange={(next) => {
              setLoader(next);
              void runSearch(source, query, next, gameVersion);
            }}
            placeholder="All Loaders"
            ariaLabel="Plugin loader"
            className="md:col-span-2"
            groups={[
              {
                options: [
                  { value: "", label: "All Loaders" },
                  { value: "paper", label: "Paper" },
                  { value: "spigot", label: "Spigot" },
                  { value: "bukkit", label: "Bukkit" },
                  { value: "purpur", label: "Purpur" },
                  { value: "folia", label: "Folia" },
                  { value: "velocity", label: "Velocity" },
                  { value: "bungeecord", label: "BungeeCord" },
                ],
              },
            ]}
          />

          <ThemedSelect
            value={gameVersion}
            onChange={(next) => {
              setGameVersion(next);
              void runSearch(source, query, loader, next);
            }}
            placeholder="Any MC Version"
            ariaLabel="Minecraft version"
            allowCustom
            className="md:col-span-2"
            groups={[
              {
                options: [{ value: "", label: "Any MC Version" }],
              },
              {
                label: "Latest Releases",
                options: mcVersions.releases.map((ver) => ({ value: ver, label: ver })),
              },
              ...(mcVersions.betas.length > 0
                ? [
                    {
                      label: "Latest Betas / Snapshots",
                      options: mcVersions.betas.map((ver) => ({
                        value: ver,
                        label: ver,
                        tag: "Beta",
                      })),
                    },
                  ]
                : []),
            ]}
          />

          <Button type="submit" variant="teal" className="h-10 md:col-span-2" disabled={searching}>
            {searching ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
            <span>{searching ? "Searching" : "Search"}</span>
          </Button>
        </form>

        {/* CurseForge Server Configuration Notice */}
        {source === "curseforge" && needsCfKey && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs">
            <div className="flex items-center gap-2 font-semibold text-amber-200">
              <ServerCog className="h-4 w-4" aria-hidden="true" />
              <span>CurseForge Pending Server Key</span>
            </div>
            <p className="mt-1 text-amber-100/80">
              CurseForge is enabled as soon as the site owner sets <code className="font-mono">CURSEFORGE_API_KEY</code> in Vercel Environment Variables. Users do not need an API key — in the meantime, use <strong>Modrinth</strong> or <strong>Hangar</strong> below.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                variant="teal"
                size="sm"
                onClick={() => {
                  setSource("hangar");
                  void runSearch("hangar", query, loader, gameVersion);
                }}
              >
                Browse Hangar
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={() => {
                  setSource("modrinth");
                  void runSearch("modrinth", query, loader, gameVersion);
                }}
              >
                Browse Modrinth
              </Button>
            </div>
          </div>
        )}

        {catalogError && (
          <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {catalogError}
          </div>
        )}

        {/* Version Picker Drawer */}
        {versionPicker && (
          <div className="rounded-2xl border border-orange-500/40 bg-[#080b13] p-4">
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
                <Loader2 className="h-4 w-4 animate-spin text-orange-300" aria-hidden="true" />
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
            <Loader2 className="h-5 w-5 animate-spin text-orange-300" aria-hidden="true" />
            <span>Searching {SOURCE_LABELS[source]}…</span>
          </div>
        ) : (
          <div key={`${source}-${page}`} className="ptero-page-enter grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {results.map((plugin) => {
              const slugNorm = plugin.slug.toLowerCase().replace(/[^a-z0-9]/g, "");
              const alreadyInstalled = installedNamesLower.some((n) =>
                n.replace(/[^a-z0-9]/g, "").includes(slugNorm)
              );
              const busy = installingId === plugin.id;

              return (
                <div
                  key={`${plugin.source}-${plugin.id}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => void openPluginModal(plugin)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void openPluginModal(plugin);
                    }
                  }}
                  className="flex cursor-pointer flex-col justify-between gap-3 rounded-2xl border border-[#23283b] bg-[#090b12]/90 p-4 text-left transition-colors hover:border-orange-500/50 focus:outline-none focus:ring-2 focus:ring-orange-500/40"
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
                      <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#272d40] bg-[#131722] text-orange-300">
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

                    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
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

        {/* Pagination Controls at End of Plugin List */}
        {!searching && !needsCfKey && results.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1f2436] pt-4">
            <span className="text-xs text-slate-400">
              Page <span className="font-mono text-slate-200">{page}</span> of{" "}
              <span className="font-mono text-slate-200">{totalPages}</span>
            </span>

            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="default"
                size="sm"
                disabled={page <= 1 || searching}
                onClick={() => goToPage(page - 1)}
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Previous</span>
              </Button>

              <div className="flex items-center gap-1">
                {visiblePages.map((p) => {
                  const active = p === page;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => goToPage(p)}
                      aria-current={active ? "page" : undefined}
                      className={`h-8 min-w-8 cursor-pointer rounded-lg border px-2.5 font-mono text-xs font-semibold transition-colors ${
                        active
                          ? "border-orange-500 bg-orange-700 text-white"
                          : "border-[#272d40] bg-[#131722] text-slate-300 hover:border-[#37405c] hover:text-white"
                      }`}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>

              <Button
                type="button"
                variant="default"
                size="sm"
                disabled={page >= totalPages || searching}
                onClick={() => goToPage(page + 1)}
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </Panel>
      </div>

      {/* Plugin Info Popup Modal */}
      {pluginModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="plugin-modal-title"
          onClick={() => setPluginModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="ptero-modal-enter flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#2a3147] bg-[#0b0e17] shadow-2xl shadow-black/60"
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 border-b border-[#1f2436] p-5">
              <div className="flex min-w-0 items-start gap-3.5">
                {pluginModal.plugin.iconUrl ? (
                  <Image
                    src={pluginModal.plugin.iconUrl}
                    alt={pluginModal.plugin.title}
                    width={52}
                    height={52}
                    className="h-13 w-13 shrink-0 rounded-xl border border-[#272d40] bg-[#131722] object-cover"
                  />
                ) : (
                  <span className="inline-flex h-13 w-13 shrink-0 items-center justify-center rounded-xl border border-[#272d40] bg-[#131722] text-orange-300">
                    <Package className="h-6 w-6" aria-hidden="true" />
                  </span>
                )}

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 id="plugin-modal-title" className="truncate text-lg font-bold text-white">
                      {pluginModal.plugin.title}
                    </h2>
                    <Badge tone="neutral">{SOURCE_LABELS[pluginModal.plugin.source]}</Badge>
                    {installedNamesLower.some((n) =>
                      n.replace(/[^a-z0-9]/g, "").includes(pluginModal.plugin.slug.toLowerCase().replace(/[^a-z0-9]/g, ""))
                    ) && (
                      <Badge tone="green">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        <span>Installed</span>
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">
                    by <span className="text-slate-200">{pluginModal.plugin.author}</span>
                    {pluginModal.details?.license ? ` • License: ${pluginModal.details.license}` : ""}
                    {pluginModal.details?.updatedAt
                      ? ` • Updated ${new Date(pluginModal.details.updatedAt).toLocaleDateString()}`
                      : ""}
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-label="Close plugin details"
                onClick={() => setPluginModal(null)}
                className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#272d40] bg-[#131722] text-slate-300 hover:border-[#3b4463] hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
              {/* Quick Stats Row */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-[#1f2436] bg-[#07090f] px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">Downloads</div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-white">
                    {formatDownloads(pluginModal.plugin.downloads)}
                  </div>
                </div>
                <div className="rounded-xl border border-[#1f2436] bg-[#07090f] px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">
                    {pluginModal.plugin.source === "hangar" ? "Stars" : "Followers"}
                  </div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-white">
                    {pluginModal.details?.followers != null ? formatDownloads(pluginModal.details.followers) : "—"}
                  </div>
                </div>
                <div className="rounded-xl border border-[#1f2436] bg-[#07090f] px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">Loaders</div>
                  <div className="mt-0.5 truncate font-mono text-xs font-semibold text-slate-200">
                    {pluginModal.details?.loaders.length ? pluginModal.details.loaders.join(", ") : "—"}
                  </div>
                </div>
                <div className="rounded-xl border border-[#1f2436] bg-[#07090f] px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wider text-slate-500">MC Versions</div>
                  <div className="mt-0.5 truncate font-mono text-xs font-semibold text-slate-200">
                    {pluginModal.details?.gameVersions.length
                      ? pluginModal.details.gameVersions.slice(0, 4).join(", ")
                      : "—"}
                  </div>
                </div>
              </div>

              {/* Categories & Links */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {pluginModal.plugin.categories.map((cat) => (
                    <Badge key={cat} tone="neutral">
                      {cat}
                    </Badge>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={pluginModal.plugin.pageUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#272d40] bg-[#131722] px-2.5 py-1 text-[11px] font-medium text-orange-300 hover:border-orange-500/50 hover:text-orange-200"
                  >
                    <span>{SOURCE_LABELS[pluginModal.plugin.source]} Page</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                  {pluginModal.details?.links.map((lnk) => (
                    <a
                      key={`${lnk.label}-${lnk.url}`}
                      href={lnk.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-[#272d40] bg-[#131722] px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white"
                    >
                      <span>{lnk.label}</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  ))}
                </div>
              </div>

              {/* Description */}
              <div className="rounded-xl border border-[#1f2436] bg-[#07090f] p-4">
                <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">About Plugin</h3>
                {pluginModal.loading && !pluginModal.details ? (
                  <div className="space-y-2 text-slate-300">
                    <p>{pluginModal.plugin.description}</p>
                    <div className="flex items-center gap-2 pt-1 text-slate-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-orange-300" aria-hidden="true" />
                      <span>Loading full plugin details…</span>
                    </div>
                  </div>
                ) : (
                  <div className="max-h-60 overflow-y-auto whitespace-pre-line text-xs leading-relaxed text-slate-200">
                    {pluginModal.details?.body || pluginModal.plugin.description || "No description provided."}
                  </div>
                )}
              </div>

              {/* Available Builds */}
              <div className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Available Builds ({pluginModal.versions.length})
                </h3>
                {pluginModal.loading ? (
                  <div className="flex items-center gap-2 py-3 text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin text-orange-300" aria-hidden="true" />
                    <span>Loading versions…</span>
                  </div>
                ) : pluginModal.versions.length === 0 ? (
                  <p className="text-slate-400">No downloadable JAR builds found for the current filters.</p>
                ) : (
                  <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
                    {pluginModal.versions.slice(0, 12).map((v) => {
                      const busy = installingId === v.id;
                      return (
                        <div
                          key={v.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1f2436] bg-[#07090f] px-3 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-mono font-semibold text-white">{v.filename}</div>
                            <div className="truncate text-[11px] text-slate-400">
                              {v.versionNumber} • {v.gameVersions.slice(0, 4).join(", ") || "All MC"}
                            </div>
                          </div>
                          <Button
                            type="button"
                            variant="teal"
                            size="sm"
                            disabled={busy || isPreview || !v.downloadUrl}
                            onClick={() => void installFile(v.id, v.downloadUrl, v.filename)}
                          >
                            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Download className="h-3.5 w-3.5" aria-hidden="true" />}
                            <span>{busy ? "Installing…" : "Install"}</span>
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-2 border-t border-[#1f2436] bg-[#080a11] px-5 py-3">
              <Button type="button" variant="default" size="sm" onClick={() => setPluginModal(null)}>
                Close
              </Button>
              <Button
                type="button"
                variant="teal"
                size="sm"
                disabled={installingId === pluginModal.plugin.id || isPreview}
                title={isPreview ? "Sign in with a live server to install" : `Install ${pluginModal.plugin.title} into /plugins`}
                onClick={() => {
                  const first = pluginModal.versions.find((v) => v.downloadUrl) || pluginModal.versions[0];
                  if (first?.downloadUrl) {
                    void installFile(pluginModal.plugin.id, first.downloadUrl, first.filename);
                  } else {
                    void handleQuickInstall(pluginModal.plugin);
                  }
                }}
              >
                {installingId === pluginModal.plugin.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Install Latest</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
