import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function cachedJson(data: unknown, maxAge = 120) {
  return NextResponse.json(data, {
    headers: {
      "Cache-Control": `public, s-maxage=${maxAge}, stale-while-revalidate=${maxAge * 5}`,
    },
  });
}

export type CatalogPlugin = {
  id: string;
  source: "modrinth" | "curseforge" | "hangar";
  slug: string;
  title: string;
  description: string;
  author: string;
  downloads: number;
  iconUrl: string | null;
  categories: string[];
  pageUrl: string;
  latestFile?: {
    versionNumber: string;
    filename: string;
    downloadUrl: string | null;
    gameVersions: string[];
    loaders: string[];
  };
};

export type CatalogVersion = {
  id: string;
  name: string;
  versionNumber: string;
  filename: string;
  downloadUrl: string | null;
  gameVersions: string[];
  loaders: string[];
  publishedAt: string;
};

export type CatalogPluginDetails = {
  body: string;
  license: string | null;
  updatedAt: string | null;
  followers: number | null;
  gameVersions: string[];
  loaders: string[];
  links: Array<{ label: string; url: string }>;
};

function cleanDescriptionText(raw: string, maxLen = 2400): string {
  const cleaned = raw
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_`~>]/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen).trimEnd()}…`;
}

type ModrinthHit = {
  project_id: string;
  slug: string;
  title: string;
  description: string;
  author: string;
  downloads: number;
  icon_url?: string;
  categories?: string[];
  display_categories?: string[];
};

type ModrinthVersion = {
  id: string;
  name: string;
  version_number: string;
  date_published: string;
  game_versions: string[];
  loaders: string[];
  files: Array<{
    url: string;
    filename: string;
    primary: boolean;
  }>;
};

type CurseForgeMod = {
  id: number;
  name: string;
  slug: string;
  summary: string;
  downloadCount: number;
  authors?: Array<{ name: string }>;
  logo?: { thumbnailUrl?: string; url?: string };
  categories?: Array<{ name: string }>;
  links?: { websiteUrl?: string };
  latestFiles?: Array<{
    id: number;
    displayName: string;
    fileName: string;
    downloadUrl: string | null;
    fileDate: string;
    gameVersions?: string[];
  }>;
};

const pluginLoaders = ["paper", "spigot", "bukkit", "purpur", "folia", "velocity", "bungeecord"];

function mapHangarPlatform(loader: string): string | null {
  if (loader === "velocity") return "VELOCITY";
  if (loader === "bungeecord") return "WATERFALL";
  if (["paper", "spigot", "bukkit", "purpur", "folia"].includes(loader)) return "PAPER";
  return null;
}

type HangarProject = {
  id: number;
  name: string;
  description?: string;
  category?: string;
  avatarUrl?: string | null;
  namespace?: { owner?: string; slug?: string };
  stats?: { downloads?: number };
  settings?: { tags?: string[] };
};

type HangarVersion = {
  id: number;
  name: string;
  createdAt: string;
  downloads?: Record<
    string,
    {
      fileInfo?: { name?: string } | null;
      externalUrl?: string | null;
      downloadUrl?: string | null;
    }
  >;
  platformDependenciesFormatted?: Record<string, string[]>;
};

function externalUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

function projectLink(label: string | undefined, raw: unknown) {
  const url = externalUrl(raw);
  return label && url ? [{ label, url }] : [];
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawSource = url.searchParams.get("source");
  const source: "modrinth" | "curseforge" | "hangar" =
    rawSource === "curseforge" ? "curseforge" : rawSource === "hangar" ? "hangar" : "modrinth";
  const action = url.searchParams.get("action") || "search";

  try {
    if (action === "game_versions") {
      const res = await fetch("https://api.modrinth.com/v2/tag/game_version", {
        headers: { "User-Agent": "Sky-Panel/1.0 (https://sky-panel-ptreodactyl.vercel.app)" },
        signal: AbortSignal.timeout(8000),
        next: { revalidate: 120 },
      });
      if (!res.ok) {
        return NextResponse.json({ error: "Failed to load Minecraft versions" }, { status: 502 });
      }
      const raw = (await res.json()) as Array<{
        version: string;
        version_type: string;
        date: string;
      }>;
      const releases = raw
        .filter((v) => v.version_type === "release")
        .slice(0, 25)
        .map((v) => v.version);
      const betas = raw
        .filter((v) => v.version_type === "snapshot" || v.version_type === "beta")
        .slice(0, 18)
        .map((v) => v.version);
      return cachedJson({ releases, betas });
    }

    if (action === "details") {
      const projectId = String(url.searchParams.get("projectId") || "").trim();
      if (!projectId) {
        return NextResponse.json({ error: "Missing projectId" }, { status: 400 });
      }

      if (source === "modrinth") {
        const res = await fetch(`https://api.modrinth.com/v2/project/${encodeURIComponent(projectId)}`, {
          headers: { "User-Agent": "Sky-Panel/1.0 (https://sky-panel-ptreodactyl.vercel.app)" },
          signal: AbortSignal.timeout(8000),
          cache: "no-store",
        });
        if (!res.ok) {
          return NextResponse.json({ error: "Failed to load Modrinth details" }, { status: 502 });
        }
        const p = (await res.json()) as {
          body?: string;
          description?: string;
          updated?: string;
          followers?: number;
          license?: { id?: string; name?: string };
          game_versions?: string[];
          loaders?: string[];
          source_url?: string | null;
          wiki_url?: string | null;
          issues_url?: string | null;
          discord_url?: string | null;
        };
        const links = [
          ...projectLink("Source", p.source_url),
          ...projectLink("Wiki", p.wiki_url),
          ...projectLink("Issues", p.issues_url),
          ...projectLink("Discord", p.discord_url),
        ];

        const details: CatalogPluginDetails = {
          body: cleanDescriptionText(p.body || p.description || ""),
          license: p.license?.id || p.license?.name || null,
          updatedAt: p.updated || null,
          followers: typeof p.followers === "number" ? p.followers : null,
          gameVersions: (p.game_versions || []).slice(-10).reverse(),
          loaders: p.loaders || [],
          links,
        };
        return cachedJson({ details });
      }

      if (source === "hangar") {
        const res = await fetch(`https://hangar.papermc.io/api/v1/projects/${encodeURIComponent(projectId)}`, {
          headers: { Accept: "application/json", "User-Agent": "Sky-Panel/1.0" },
          signal: AbortSignal.timeout(8000),
          cache: "no-store",
        });
        if (!res.ok) {
          return NextResponse.json({ error: "Failed to load Hangar details" }, { status: 502 });
        }
        const p = (await res.json()) as {
          description?: string;
          lastUpdated?: string;
          stats?: { stars?: number };
          supportedPlatforms?: Record<string, string[]>;
          settings?: {
            license?: { name?: string; type?: string };
            links?: Array<{ links?: Array<{ name?: string; url?: string }> }>;
          };
        };
        const links = (p.settings?.links || [])
          .flatMap((group) => group.links || [])
          .flatMap((link) => projectLink(link.name, link.url))
          .slice(0, 6);

        const supportedPlatforms = p.supportedPlatforms || {};
        const loaders = Object.keys(supportedPlatforms).map((k) => k.toLowerCase());
        const gameVersions = Array.from(new Set(Object.values(supportedPlatforms).flat())).slice(-10).reverse();

        const details: CatalogPluginDetails = {
          body: cleanDescriptionText(p.description || ""),
          license: p.settings?.license?.name || p.settings?.license?.type || null,
          updatedAt: p.lastUpdated || null,
          followers: typeof p.stats?.stars === "number" ? p.stats.stars : null,
          gameVersions,
          loaders,
          links,
        };
        return cachedJson({ details });
      }

      // CurseForge details
      const cfKey = process.env.CURSEFORGE_API_KEY || "";
      if (!cfKey) {
        return NextResponse.json({ error: "CurseForge API key required", needsKey: true }, { status: 400 });
      }
      const res = await fetch(`https://api.curseforge.com/v1/mods/${encodeURIComponent(projectId)}`, {
        headers: { "x-api-key": cfKey, Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
      if (!res.ok) {
        return NextResponse.json({ error: "Failed to load CurseForge details" }, { status: 502 });
      }
      const payload = (await res.json()) as {
        data?: {
          summary?: string;
          dateModified?: string;
          links?: { websiteUrl?: string; wikiUrl?: string; issuesUrl?: string; sourceUrl?: string };
          latestFilesIndexes?: Array<{ gameVersion?: string }>;
        };
      };
      const mod = payload.data;
      const links = [
        ...projectLink("Source", mod?.links?.sourceUrl),
        ...projectLink("Wiki", mod?.links?.wikiUrl),
        ...projectLink("Issues", mod?.links?.issuesUrl),
      ];

      const details: CatalogPluginDetails = {
        body: cleanDescriptionText(mod?.summary || ""),
        license: null,
        updatedAt: mod?.dateModified || null,
        followers: null,
        gameVersions: Array.from(
          new Set((mod?.latestFilesIndexes || []).map((f) => f.gameVersion).filter((v): v is string => Boolean(v)))
        ).slice(0, 10),
        loaders: ["bukkit"],
        links,
      };
      return cachedJson({ details });
    }

    if (action === "versions") {
      const projectId = String(url.searchParams.get("projectId") || "").trim();
      const loader = String(url.searchParams.get("loader") || "").trim().toLowerCase();
      const gameVersion = String(url.searchParams.get("gameVersion") || "").trim();
      if (!projectId) {
        return NextResponse.json({ error: "Missing projectId" }, { status: 400 });
      }

      if (source === "modrinth") {
        const params = new URLSearchParams();
        if (loader && pluginLoaders.includes(loader)) {
          params.set("loaders", JSON.stringify([loader]));
        }
        if (gameVersion) {
          params.set("game_versions", JSON.stringify([gameVersion]));
        }
        const qs = params.toString();
        const res = await fetch(
          `https://api.modrinth.com/v2/project/${encodeURIComponent(projectId)}/version${qs ? `?${qs}` : ""}`,
          {
            headers: { "User-Agent": "Sky-Panel/1.0 (https://sky-panel-ptreodactyl.vercel.app)" },
            signal: AbortSignal.timeout(8000),
            cache: "no-store",
          }
        );
        if (!res.ok) {
          return NextResponse.json({ error: "Failed to fetch versions" }, { status: 502 });
        }
        const raw = (await res.json()) as ModrinthVersion[];
        const versions: CatalogVersion[] = raw
          .filter((v) => Array.isArray(v.files) && v.files.length > 0)
          .slice(0, 25)
          .map((v) => {
            const jar = v.files.find((f) => f.primary && /\.jar$/i.test(f.filename)) ||
              v.files.find((f) => /\.jar$/i.test(f.filename)) ||
              v.files[0];
            return {
              id: v.id,
              name: v.name,
              versionNumber: v.version_number,
              filename: jar.filename,
              downloadUrl: jar.url,
              gameVersions: v.game_versions || [],
              loaders: v.loaders || [],
              publishedAt: v.date_published,
            };
          });
        return cachedJson({ versions });
      }

      if (source === "hangar") {
        const hangarParams = new URLSearchParams({ limit: "25" });
        const platform = mapHangarPlatform(loader);
        if (platform) hangarParams.set("platform", platform);

        const res = await fetch(
          `https://hangar.papermc.io/api/v1/projects/${encodeURIComponent(projectId)}/versions?${hangarParams.toString()}`,
          {
            headers: { Accept: "application/json", "User-Agent": "Sky-Panel/1.0" },
            signal: AbortSignal.timeout(8000),
            cache: "no-store",
          }
        );
        if (!res.ok) {
          return NextResponse.json({ error: "Failed to fetch Hangar versions" }, { status: 502 });
        }
        const payload = (await res.json()) as { result?: HangarVersion[] };
        const versions: CatalogVersion[] = (payload.result || [])
          .map((v) => {
            const entries = Object.entries(v.downloads || {});
            const preferred =
              (platform && v.downloads?.[platform] ? [platform, v.downloads[platform]] : null) ||
              entries.find(([, d]) => Boolean(d.downloadUrl)) ||
              entries[0];
            if (!preferred) return null;
            const [platKey, dl] = preferred as [string, NonNullable<HangarVersion["downloads"]>[string]];
            const downloadUrl = dl.downloadUrl || dl.externalUrl || null;
            const filename = dl.fileInfo?.name || `${projectId}-${v.name}.jar`;
            const gameVersions = v.platformDependenciesFormatted?.[platKey] || [];
            return {
              id: String(v.id),
              name: v.name,
              versionNumber: v.name,
              filename,
              downloadUrl,
              gameVersions,
              loaders: Object.keys(v.downloads || {}).map((k) => k.toLowerCase()),
              publishedAt: v.createdAt,
            };
          })
          .filter((v): v is CatalogVersion => Boolean(v && v.downloadUrl));
        return cachedJson({ versions });
      }

      // CurseForge versions
      const cfKey = process.env.CURSEFORGE_API_KEY || "";
      if (!cfKey) {
        return NextResponse.json({ error: "CurseForge API key required", needsKey: true }, { status: 400 });
      }
      const cfParams = new URLSearchParams({ pageSize: "20" });
      if (gameVersion) cfParams.set("gameVersion", gameVersion);
      const res = await fetch(
        `https://api.curseforge.com/v1/mods/${encodeURIComponent(projectId)}/files?${cfParams.toString()}`,
        {
          headers: { "x-api-key": cfKey, Accept: "application/json" },
          signal: AbortSignal.timeout(8000),
          cache: "no-store",
        }
      );
      if (!res.ok) {
        return NextResponse.json({ error: "Failed to fetch CurseForge files" }, { status: 502 });
      }
      const payload = (await res.json()) as {
        data?: Array<{
          id: number;
          displayName: string;
          fileName: string;
          downloadUrl: string | null;
          fileDate: string;
          gameVersions?: string[];
        }>;
      };
      const versions: CatalogVersion[] = (payload.data || [])
        .filter((f) => /\.jar$/i.test(f.fileName))
        .map((f) => ({
          id: String(f.id),
          name: f.displayName,
          versionNumber: f.displayName,
          filename: f.fileName,
          downloadUrl: f.downloadUrl,
          gameVersions: f.gameVersions || [],
          loaders: ["bukkit"],
          publishedAt: f.fileDate,
        }));
      return cachedJson({ versions });
    }

    // Search action
    const query = String(url.searchParams.get("query") || "").trim();
    const loader = String(url.searchParams.get("loader") || "").trim().toLowerCase();
    const gameVersion = String(url.searchParams.get("gameVersion") || "").trim();
    const pageSize = 24;
    const rawPage = Number(url.searchParams.get("page") || "1");
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
    const offset = (page - 1) * pageSize;

    if (source === "modrinth") {
      const facets: string[][] = [
        ["project_type:plugin", "project_type:mod"],
        loader && pluginLoaders.includes(loader)
          ? [`categories:${loader}`]
          : pluginLoaders.map((l) => `categories:${l}`),
      ];
      if (gameVersion) {
        facets.push([`versions:${gameVersion}`]);
      }

      const params = new URLSearchParams({
        limit: String(pageSize),
        offset: String(offset),
        index: query ? "relevance" : "downloads",
        facets: JSON.stringify(facets),
      });
      if (query) params.set("query", query);

      const res = await fetch(`https://api.modrinth.com/v2/search?${params.toString()}`, {
        headers: { "User-Agent": "Sky-Panel/1.0 (https://sky-panel-ptreodactyl.vercel.app)" },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
      if (!res.ok) {
        return NextResponse.json({ error: "Modrinth search failed" }, { status: 502 });
      }
      const data = (await res.json()) as { hits?: ModrinthHit[]; total_hits?: number };
      const totalPages = Math.max(1, Math.ceil((data.total_hits || 0) / pageSize));
      const plugins: CatalogPlugin[] = (data.hits || []).map((hit) => ({
        id: hit.project_id,
        source: "modrinth",
        slug: hit.slug,
        title: hit.title,
        description: hit.description,
        author: hit.author,
        downloads: hit.downloads,
        iconUrl: hit.icon_url || null,
        categories: (hit.display_categories || hit.categories || []).slice(0, 4),
        pageUrl: `https://modrinth.com/plugin/${encodeURIComponent(hit.slug)}`,
      }));
      return cachedJson({ plugins, page, totalPages });
    }

    if (source === "hangar") {
      const hangarParams = new URLSearchParams({
        limit: String(pageSize),
        offset: String(offset),
      });
      if (query) {
        hangarParams.set("q", query);
      } else {
        hangarParams.set("sort", "-downloads");
      }
      const platform = mapHangarPlatform(loader);
      if (platform) hangarParams.set("platform", platform);
      if (gameVersion) hangarParams.set("version", gameVersion);

      const res = await fetch(`https://hangar.papermc.io/api/v1/projects?${hangarParams.toString()}`, {
        headers: { Accept: "application/json", "User-Agent": "Sky-Panel/1.0" },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
      if (!res.ok) {
        return NextResponse.json({ error: "Hangar search failed" }, { status: 502 });
      }
      const data = (await res.json()) as { result?: HangarProject[]; pagination?: { count?: number } };
      const totalPages = Math.max(1, Math.ceil((data.pagination?.count || 0) / pageSize));
      const plugins: CatalogPlugin[] = (data.result || []).map((p) => {
        const owner = p.namespace?.owner || "PaperMC";
        const slug = p.namespace?.slug || p.name;
        return {
          id: slug,
          source: "hangar",
          slug,
          title: p.name,
          description: p.description || "",
          author: owner,
          downloads: p.stats?.downloads ?? 0,
          iconUrl: p.avatarUrl || null,
          categories: [p.category, ...(p.settings?.tags || [])].filter((c): c is string => Boolean(c)).slice(0, 4),
          pageUrl: `https://hangar.papermc.io/${encodeURIComponent(owner)}/${encodeURIComponent(slug)}`,
        };
      });
      return cachedJson({ plugins, page, totalPages });
    }

    // CurseForge search (gameId=432 Minecraft, classId=5 Bukkit Plugins)
    const cfKey = process.env.CURSEFORGE_API_KEY || "";
    if (!cfKey) {
      return NextResponse.json({ plugins: [], needsKey: true });
    }

    const cfParams = new URLSearchParams({
      gameId: "432",
      classId: "5",
      pageSize: String(pageSize),
      index: String(offset),
      sortField: query ? "1" : "2",
      sortOrder: "desc",
    });
    if (query) cfParams.set("searchFilter", query);
    if (gameVersion) cfParams.set("gameVersion", gameVersion);

    const res = await fetch(`https://api.curseforge.com/v1/mods/search?${cfParams.toString()}`, {
      headers: { "x-api-key": cfKey, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) {
      return NextResponse.json({ error: "CurseForge search failed" }, { status: 502 });
    }
    const cfData = (await res.json()) as { data?: CurseForgeMod[]; pagination?: { totalCount?: number } };
    const totalPages = Math.max(1, Math.ceil(Math.min(cfData.pagination?.totalCount || 0, 10000) / pageSize));
    const plugins: CatalogPlugin[] = (cfData.data || []).map((mod) => {
      const latestJar = mod.latestFiles?.find((f) => /\.jar$/i.test(f.fileName)) || mod.latestFiles?.[0];
      return {
        id: String(mod.id),
        source: "curseforge",
        slug: mod.slug,
        title: mod.name,
        description: mod.summary,
        author: mod.authors?.[0]?.name || "Unknown",
        downloads: mod.downloadCount,
        iconUrl: mod.logo?.thumbnailUrl || mod.logo?.url || null,
        categories: (mod.categories || []).map((c) => c.name).slice(0, 4),
        pageUrl: externalUrl(mod.links?.websiteUrl) || `https://www.curseforge.com/minecraft/bukkit-plugins/${encodeURIComponent(mod.slug)}`,
        latestFile: latestJar
          ? {
              versionNumber: latestJar.displayName,
              filename: latestJar.fileName,
              downloadUrl: latestJar.downloadUrl,
              gameVersions: latestJar.gameVersions || [],
              loaders: ["bukkit"],
            }
          : undefined,
      };
    });

    return cachedJson({ plugins, page, totalPages });
  } catch {
    return NextResponse.json({ error: "Plugin catalog request failed" }, { status: 500 });
  }
}
