import { NextResponse } from "next/server";
import {
  access,
  accessCookieName,
  clientAccountApiRequest,
  clientApi,
  clientApiRequest,
  clientApiText,
  readLatestConsoleLogs,
  sealAccessCookie,
  timedClientGet,
  validateRemoteHttpsUrl,
} from "@/lib/hosting";
import { rolePermissions, type Permission } from "@/lib/permissions";
import { readLimitedBody, remoteHttpsFetch, ResponseTooLargeError } from "@/lib/panel-network";
import { recordAuditEvent } from "@/lib/audit";

export const dynamic = "force-dynamic";

const allowedPluginHosts = new Set([
  "cdn.modrinth.com",
  "hangarcdn.papermc.io",
  "hangar.papermc.io",
  "edge.forgecdn.net",
  "mediafilez.forgecdn.net",
  "media.forgecdn.net",
]);

function safePluginDownloadUrl(raw: unknown): string {
  const parsed = new URL(String(raw || "").trim());
  if (parsed.protocol !== "https:" || !allowedPluginHosts.has(parsed.hostname.toLowerCase())) {
    throw Error("Untrusted plugin download host");
  }
  return parsed.href;
}

class InvalidPath extends Error {}

function isMethodOrRouteError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || "");
  return /404|405|MethodNotAllowed|NotFoundHttpException|could not be found/i.test(msg);
}

function readablePanelError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : fallback;
  try {
    const parsed = JSON.parse(raw) as { errors?: Array<{ detail?: string }> };
    const detail = parsed?.errors?.[0]?.detail;
    if (detail) return detail;
  } catch {}
  return raw || fallback;
}

function validName(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value !== "." && value !== ".." &&
    !value.includes("/") && !value.includes("\\") && !value.includes("\0");
}

const viewPermissions: Record<string, Permission> = {
  overview: "server.view",
  bootstrap: "server.view",
  activity: "server.view",
  schedules: "server.view",
  network: "server.view",
  logs: "console.view",
  files: "files.view",
  fileContent: "files.view",
  fileDownload: "files.view",
  fileUploadUrl: "files.edit",
  plugins: "files.view",
  backups: "backups.view",
  backupDownload: "backups.view",
  backupDetails: "backups.view",
  scheduleDetails: "server.view",
  databases: "users.manage",
  databasePassword: "users.manage",
  subusers: "users.manage",
  permissions: "users.manage",
  startup: "users.manage",
  account: "users.manage",
  twoFactorSetup: "users.manage",
  players: "files.view",
  motd: "files.view",
  worldSettings: "files.view",
  serverIcon: "files.view",
  serverIconImage: "files.view",
  fetchRemoteImage: "files.edit",
  versionCatalog: "users.manage",
};

const sensitiveViews = new Set([
  "bootstrap",
  "databases",
  "databasePassword",
  "startup",
  "subusers",
  "permissions",
  "account",
  "twoFactorSetup",
  "backupDownload",
  "serverIconImage",
  "fileContent",
  "fileDownload",
  "activity",
]);

function sanitizeMetaForRole(meta: unknown, canManage: boolean) {
  if (canManage || !meta || typeof meta !== "object") return meta;
  const record = meta as { attributes?: Record<string, unknown> };
  if (!record.attributes || typeof record.attributes !== "object") return meta;
  const { invocation: _inv, relationships, ...safeAttrs } = record.attributes;
  void _inv;
  if (relationships && typeof relationships === "object") {
    const { variables: _vars, ...safeRels } = relationships as Record<string, unknown>;
    void _vars;
    return { ...record, attributes: { ...safeAttrs, relationships: safeRels } };
  }
  return { ...record, attributes: safeAttrs };
}

function sanitizeActivityForRole(items: unknown, canManage: boolean) {
  if (canManage || !Array.isArray(items)) return items;
  return items.map((item) => {
    if (!item || typeof item !== "object") return item;
    const entry = item as { attributes?: Record<string, unknown> };
    if (!entry.attributes || typeof entry.attributes !== "object") return item;
    const { ip: _ip, relationships, ...safeAttrs } = entry.attributes;
    void _ip;
    if (relationships && typeof relationships === "object") {
      const rels = relationships as { actor?: { attributes?: Record<string, unknown> } };
      if (rels.actor?.attributes && typeof rels.actor.attributes === "object") {
        const { email: _email, ...safeActorAttrs } = rels.actor.attributes;
        void _email;
        return {
          ...entry,
          attributes: {
            ...safeAttrs,
            relationships: {
              ...rels,
              actor: { ...rels.actor, attributes: safeActorAttrs },
            },
          },
        };
      }
    }
    return { ...entry, attributes: safeAttrs };
  });
}

function stripDatabasePasswords(items: unknown) {
  if (!Array.isArray(items)) return items;
  return items.map((item) => {
    if (!item || typeof item !== "object") return item;
    const db = item as { attributes?: Record<string, unknown> };
    if (!db.attributes || typeof db.attributes !== "object") return item;
    const rels = db.attributes.relationships as Record<string, unknown> | undefined;
    if (!rels || typeof rels !== "object") return item;
    const { password: _pw, ...safeRels } = rels;
    void _pw;
    return { ...db, attributes: { ...db.attributes, relationships: safeRels } };
  });
}

function safePath(raw: unknown): string {
  const value = String(raw || "/").trim();
  if (!value.startsWith("/") || value.split("/").includes("..") || value.includes("\\") || value.includes("\0")) {
    throw new InvalidPath("Invalid path");
  }
  return value;
}

type HostingServer = Parameters<typeof clientApi>[0];

type BackupListItem = {
  attributes?: {
    uuid?: string;
    created_at?: string;
    completed_at?: string | null;
  };
};

type BackupPagePayload = {
  data?: BackupListItem[];
  meta?: {
    pagination?: {
      total_pages?: number;
    };
  };
};

async function fetchAllBackups(server: HostingServer): Promise<{ data: BackupListItem[] } | null> {
  const first = (await clientApi(server, "/backups?per_page=50&page=1")) as BackupPagePayload | null | undefined;
  if (!first) return null;

  const collected: BackupListItem[] = Array.isArray(first.data) ? [...first.data] : [];
  const totalPages = Math.min(Math.max(Number(first.meta?.pagination?.total_pages || 1), 1), 10);

  if (totalPages > 1) {
    const rest = await Promise.allSettled(
      Array.from({ length: totalPages - 1 }, (_, idx) =>
        clientApi(server, `/backups?per_page=50&page=${idx + 2}`) as Promise<BackupPagePayload | null | undefined>
      )
    );
    for (const entry of rest) {
      if (entry.status === "fulfilled" && Array.isArray(entry.value?.data)) {
        collected.push(...entry.value.data);
      }
    }
  }

  const seen = new Set<string>();
  const unique: BackupListItem[] = [];
  for (const item of collected) {
    const uuid = item?.attributes?.uuid;
    if (uuid) {
      if (seen.has(uuid)) continue;
      seen.add(uuid);
    }
    unique.push(item);
  }

  // Show in-progress backups first, then sort newest creation/completion time descending.
  unique.sort((a, b) => {
    const aActive = !a?.attributes?.completed_at ? 1 : 0;
    const bActive = !b?.attributes?.completed_at ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;
    const aTime = Date.parse(String(a?.attributes?.created_at || a?.attributes?.completed_at || "")) || 0;
    const bTime = Date.parse(String(b?.attributes?.created_at || b?.attributes?.completed_at || "")) || 0;
    return bTime - aTime;
  });

  return { data: unique };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!/^[a-z0-9-]+$/.test(id)) {
    return NextResponse.json({ error: "Invalid server ID" }, { status: 400 });
  }

  const url = new URL(request.url);
  const view = url.searchParams.get("view") || "overview";

  if (!Object.hasOwn(viewPermissions, view)) {
    return NextResponse.json({ error: "Unknown view" }, { status: 400 });
  }
  try {
    const required = viewPermissions[view];
    const { server, role, userId } = await access(id, required, { fresh: sensitiveViews.has(view) || required === "users.manage" });
    const canManage = rolePermissions[role].includes("users.manage");
    if (!server.token) {
      return NextResponse.json({ error: "Provider-only server", role }, { status: 404 });
    }

    if (view === "bootstrap") {
      const permissions = rolePermissions[role];
      const [
        metaRes,
        usageRes,
        logsRes,
        filesRes,
        pluginsRes,
        backupsRes,
        startupRes,
        schedulesRes,
        activityRes,
        subusersRes,
        databasesRes,
      ] = await Promise.allSettled([
        timedClientGet(server, ""),
        timedClientGet(server, "/resources"),
        permissions.includes("console.view") ? readLatestConsoleLogs(server, 120) : null,
        permissions.includes("files.view") ? clientApi(server, "/files/list?directory=%2F") : null,
        permissions.includes("files.view") ? clientApi(server, "/files/list?directory=%2Fplugins") : null,
        permissions.includes("backups.view") ? fetchAllBackups(server) : null,
        permissions.includes("users.manage") ? clientApi(server, "/startup") : null,
        clientApi(server, "/schedules"),
        clientApi(server, "/activity?include=actor&per_page=50"),
        permissions.includes("users.manage") ? clientApi(server, "/users") : null,
        permissions.includes("users.manage") ? clientApi(server, "/databases") : null,
      ]);

      const metaTimed = metaRes.status === "fulfilled" ? metaRes.value : null;
      const usageTimed = usageRes.status === "fulfilled" ? usageRes.value : null;
      const res = NextResponse.json({
        meta: sanitizeMetaForRole(metaTimed?.data ?? null, canManage),
        usage: usageTimed?.data ?? null,
        latencyMs: usageTimed?.latencyMs ?? metaTimed?.latencyMs ?? null,
        logs: logsRes.status === "fulfilled" ? logsRes.value || [] : [],
        files: filesRes.status === "fulfilled" ? filesRes.value?.data || [] : null,
        plugins: pluginsRes.status === "fulfilled" ? pluginsRes.value?.data || [] : null,
        backups: backupsRes.status === "fulfilled" ? backupsRes.value?.data || [] : null,
        startup: startupRes.status === "fulfilled" ? startupRes.value || null : null,
        schedules: schedulesRes.status === "fulfilled" ? schedulesRes.value?.data || [] : null,
        activity: activityRes.status === "fulfilled" ? sanitizeActivityForRole(activityRes.value?.data || null, canManage) : null,
        subusers: subusersRes.status === "fulfilled" ? subusersRes.value?.data || null : null,
        databases: databasesRes.status === "fulfilled" ? stripDatabasePasswords(databasesRes.value?.data || null) : null,
      });

      const cookie = sealAccessCookie(userId, id, server, role);
      if (cookie) {
        res.cookies.set(accessCookieName(id), cookie, {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          maxAge: 300,
          path: "/",
        });
      }
      return res;
    }

    if (view === "overview") {
      const [metaTimed, usageTimed] = await Promise.all([
        timedClientGet(server, ""),
        timedClientGet(server, "/resources"),
      ]);
      return NextResponse.json({
        meta: sanitizeMetaForRole(metaTimed.data, canManage),
        usage: usageTimed.data,
        latencyMs: usageTimed.latencyMs ?? metaTimed.latencyMs,
      });
    }

    if (view === "logs") {
      const logs = await readLatestConsoleLogs(server, 120);
      return NextResponse.json({ logs: logs || [] });
    }

    if (view === "files") {
      const dir = safePath(url.searchParams.get("dir") || "/");
      const data = await clientApi(server, "/files/list?directory=" + encodeURIComponent(dir));
      return NextResponse.json({ dir, items: data?.data || [] });
    }

    if (view === "fileContent") {
      const file = safePath(url.searchParams.get("file"));
      const content = await clientApiText(server, "/files/contents?file=" + encodeURIComponent(file));
      if (content === null) {
        return NextResponse.json({ error: "Unable to read file" }, { status: 404 });
      }
      if (content.length > 1_048_576) {
        return NextResponse.json(
          { error: "File exceeds 1 MiB browser editor limit — use Download instead." },
          { status: 413 }
        );
      }
      return NextResponse.json({ file, content });
    }

    if (view === "fileDownload") {
      const file = safePath(url.searchParams.get("file"));
      const data = await clientApi(server, "/files/download?file=" + encodeURIComponent(file));
      return NextResponse.json({ url: data?.attributes?.url || null });
    }

    if (view === "fileUploadUrl") {
      const data = await clientApi(server, "/files/upload");
      return NextResponse.json({ url: data?.attributes?.url || null });
    }

    if (view === "databases") {
      const data = await clientApi(server, "/databases");
      return NextResponse.json({ databases: stripDatabasePasswords(data?.data || null) });
    }

    if (view === "databasePassword") {
      const databaseId = String(url.searchParams.get("databaseId") || "").trim();
      if (!/^[a-zA-Z0-9-]+$/.test(databaseId)) {
        return NextResponse.json({ error: "Invalid database ID" }, { status: 400 });
      }
      const data = await clientApi(server, "/databases?include=password");
      const list = (data?.data || []) as Array<{
        attributes?: { id?: string; relationships?: { password?: { attributes?: { password?: string } } } };
      }>;
      const match = list.find((item) => item.attributes?.id === databaseId);
      const password = match?.attributes?.relationships?.password?.attributes?.password || null;
      return NextResponse.json({ databaseId, password }, { headers: { "Cache-Control": "no-store" } });
    }

    if (view === "plugins") {
      const data = await clientApi(server, "/files/list?directory=%2Fplugins");
      return NextResponse.json({ items: data?.data || [] });
    }

    if (view === "backups") {
      const data = await fetchAllBackups(server);
      return NextResponse.json({ items: data?.data || [] });
    }

    if (view === "schedules") {
      const data = await clientApi(server, "/schedules");
      return NextResponse.json({ schedules: data?.data || [] });
    }

    if (view === "network") {
      const data = await clientApi(server, "/network/allocations");
      return NextResponse.json({ allocations: data?.data || [] });
    }

    if (view === "startup") {
      const data = await clientApi(server, "/startup");
      return NextResponse.json({ startup: data || null });
    }

    if (view === "activity") {
      const pageRaw = Number(url.searchParams.get("page") || "1");
      const page = Number.isInteger(pageRaw) && pageRaw >= 1 && pageRaw <= 50 ? pageRaw : 1;
      const data = await clientApi(server, `/activity?include=actor&per_page=50&page=${page}`);
      return NextResponse.json({
        items: sanitizeActivityForRole(data?.data || null, canManage),
        pagination: data?.meta?.pagination || null,
      });
    }

    if (view === "subusers") {
      const data = await clientApi(server, "/users");
      return NextResponse.json({ subusers: data?.data || null });
    }

    if (view === "permissions") {
      const data = await clientAccountApiRequest(server, "GET", "/permissions");
      return NextResponse.json({ permissions: data?.attributes?.permissions || null });
    }

    if (view === "backupDetails") {
      const uuid = String(url.searchParams.get("uuid") || "").trim();
      if (!/^[a-zA-Z0-9-]+$/.test(uuid)) {
        return NextResponse.json({ error: "Invalid backup ID" }, { status: 400 });
      }
      const data = await clientApi(server, `/backups/${uuid}`);
      return NextResponse.json({ backup: data || null });
    }

    if (view === "scheduleDetails") {
      const scheduleId = Number(url.searchParams.get("scheduleId"));
      if (!Number.isInteger(scheduleId) || scheduleId <= 0) {
        return NextResponse.json({ error: "Invalid schedule ID" }, { status: 400 });
      }
      const data = await clientApi(server, `/schedules/${scheduleId}`);
      return NextResponse.json({ schedule: data || null });
    }

    if (view === "account") {
      if (server.source !== "connected") {
        return NextResponse.json({ error: "Account management is only available for connected panels" }, { status: 403 });
      }
      const pageRaw = Number(url.searchParams.get("page") || "1");
      const page = Number.isInteger(pageRaw) && pageRaw >= 1 && pageRaw <= 50 ? pageRaw : 1;
      const [profileRes, sshRes, activityRes] = await Promise.allSettled([
        clientAccountApiRequest(server, "GET", "/account"),
        clientAccountApiRequest(server, "GET", "/account/ssh-keys"),
        clientAccountApiRequest(server, "GET", `/account/activity?include=actor&per_page=30&page=${page}`).catch(() =>
          clientAccountApiRequest(server, "GET", `/account/activity?per_page=30&page=${page}`)
        ),
      ]);
      return NextResponse.json({
        account: profileRes.status === "fulfilled" ? profileRes.value?.attributes || null : null,
        sshKeys: sshRes.status === "fulfilled" ? sshRes.value?.data || [] : null,
        accountActivity: activityRes.status === "fulfilled" ? activityRes.value?.data || [] : null,
        activityPagination: activityRes.status === "fulfilled" ? activityRes.value?.meta?.pagination || null : null,
        errors: {
          ...(profileRes.status === "rejected" ? { account: readablePanelError(profileRes.reason, "Account endpoint failed") } : {}),
          ...(sshRes.status === "rejected" ? { sshKeys: readablePanelError(sshRes.reason, "SSH keys unavailable") } : {}),
          ...(activityRes.status === "rejected" ? { accountActivity: readablePanelError(activityRes.reason, "Account activity unavailable") } : {}),
        },
      });
    }

    if (view === "twoFactorSetup") {
      if (server.source !== "connected") {
        return NextResponse.json({ error: "Account management is only available for connected panels" }, { status: 403 });
      }
      const data = await clientAccountApiRequest(server, "GET", "/account/two-factor");
      return NextResponse.json({ twoFactor: data?.data || data || null });
    }

    if (view === "backupDownload") {
      const uuid = String(url.searchParams.get("uuid") || "").trim();
      if (!/^[a-zA-Z0-9-]+$/.test(uuid)) {
        return NextResponse.json({ error: "Invalid backup ID" }, { status: 400 });
      }
      const data = await clientApi(server, `/backups/${uuid}/download`);
      return NextResponse.json({ url: data?.attributes?.url || null });
    }

    if (view === "players") {
      const [wlRes, opsRes, banPlayersRes, banIpsRes, propsRes, logsRes] = await Promise.allSettled([
        clientApiText(server, "/files/contents?file=%2Fwhitelist.json"),
        clientApiText(server, "/files/contents?file=%2Fops.json"),
        clientApiText(server, "/files/contents?file=%2Fbanned-players.json"),
        clientApiText(server, "/files/contents?file=%2Fbanned-ips.json"),
        clientApiText(server, "/files/contents?file=%2Fserver.properties"),
        readLatestConsoleLogs(server, 80),
      ]);
      const parseJsonArray = (r: PromiseSettledResult<string | null>) => {
        if (r.status !== "fulfilled" || !r.value) return [];
        try {
          const parsed = JSON.parse(r.value);
          return Array.isArray(parsed) ? parsed : [];
        } catch {
          return [];
        }
      };
      const propsRaw = propsRes.status === "fulfilled" ? propsRes.value || "" : "";
      const propMatch = (k: string) => {
        const m = propsRaw.match(new RegExp(`^${k}=(.*)$`, "m"));
        return m ? m[1].trim() : null;
      };
      const logs = logsRes.status === "fulfilled" ? logsRes.value || [] : [];
      let onlinePlayers: string[] = [];
      let maxPlayers = Number(propMatch("max-players") || "20") || 20;
      for (let i = logs.length - 1; i >= 0; i -= 1) {
        const line = logs[i];
        const m = line.match(/There are \d+ of a max of (\d+) players online:\s*(.*)$/i);
        if (m) {
          maxPlayers = Number(m[1]) || maxPlayers;
          onlinePlayers = m[2]
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          break;
        }
      }
      return NextResponse.json({
        whitelist: parseJsonArray(wlRes),
        ops: parseJsonArray(opsRes),
        bannedPlayers: parseJsonArray(banPlayersRes),
        bannedIps: parseJsonArray(banIpsRes),
        whitelistEnabled: propMatch("white-list") === "true",
        onlineMode: propMatch("online-mode") !== "false",
        maxPlayers,
        onlinePlayers,
      });
    }

    if (view === "motd") {
      const propsRaw = await clientApiText(server, "/files/contents?file=%2Fserver.properties");
      if (propsRaw === null) {
        return NextResponse.json({ error: "server.properties not found on this server" }, { status: 404 });
      }
      const getProp = (k: string) => {
        const m = propsRaw.match(new RegExp(`^${k}=(.*)$`, "m"));
        return m ? m[1].trim() : "";
      };
      return NextResponse.json({
        motd: getProp("motd"),
        serverName: getProp("server-name") || server.name,
        maxPlayers: Number(getProp("max-players") || "20") || 20,
      });
    }

    if (view === "worldSettings") {
      const propsRaw = await clientApiText(server, "/files/contents?file=%2Fserver.properties");
      if (propsRaw === null) {
        return NextResponse.json({ error: "server.properties not found on this server" }, { status: 404 });
      }
      const getProp = (k: string, fallback = "") => {
        const m = propsRaw.match(new RegExp(`^${k}=(.*)$`, "m"));
        return m ? m[1].trim() : fallback;
      };
      const getBool = (k: string, fallback: boolean) => {
        const v = getProp(k).toLowerCase();
        if (v === "true") return true;
        if (v === "false") return false;
        return fallback;
      };
      const getInt = (k: string, fallback: number, min: number, max: number) => {
        const n = Number(getProp(k));
        return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
      };
      const rawLevelType = getProp("level-type", "minecraft:normal").replace(/\\:/g, ":").trim();
      const levelTypeMap: Record<string, string> = {
        default: "minecraft:normal",
        flat: "minecraft:flat",
        largebiomes: "minecraft:large_biomes",
        large_biomes: "minecraft:large_biomes",
        amplified: "minecraft:amplified",
      };
      const normalizedLevelType = levelTypeMap[rawLevelType.toLowerCase()] || rawLevelType || "minecraft:normal";
      const gamemodeMap: Record<string, string> = {
        "0": "survival",
        "1": "creative",
        "2": "adventure",
        "3": "spectator",
      };
      const rawGamemode = getProp("gamemode", "survival").toLowerCase();
      const normalizedGamemode = gamemodeMap[rawGamemode] || rawGamemode;
      const difficultyMap: Record<string, string> = {
        "0": "peaceful",
        "1": "easy",
        "2": "normal",
        "3": "hard",
      };
      const rawDifficulty = getProp("difficulty", "normal").toLowerCase();
      const normalizedDifficulty = difficultyMap[rawDifficulty] || rawDifficulty;

      return NextResponse.json({
        settings: {
          "level-name": getProp("level-name", "world"),
          "level-seed": getProp("level-seed", ""),
          "level-type": normalizedLevelType,
          gamemode: normalizedGamemode,
          difficulty: normalizedDifficulty,
          hardcore: getBool("hardcore", false),
          pvp: getBool("pvp", true),
          "allow-nether": getBool("allow-nether", true),
          "generate-structures": getBool("generate-structures", true),
          "spawn-monsters": getBool("spawn-monsters", true),
          "spawn-animals": getBool("spawn-animals", true),
          "spawn-npcs": getBool("spawn-npcs", true),
          "allow-flight": getBool("allow-flight", false),
          "enable-command-block": getBool("enable-command-block", false),
          "force-gamemode": getBool("force-gamemode", false),
          "max-players": getInt("max-players", 20, 1, 10000),
          "view-distance": getInt("view-distance", 10, 2, 32),
          "simulation-distance": getInt("simulation-distance", 10, 3, 32),
          "spawn-protection": getInt("spawn-protection", 16, 0, 64),
        },
      });
    }

    if (view === "serverIcon") {
      const list = await clientApi(server, "/files/list?directory=%2F");
      const items = (list?.data || []) as Array<{ attributes?: { name?: string; size?: number; modified_at?: string } }>;
      const iconEntry = items.find((i) => i.attributes?.name === "server-icon.png");
      return NextResponse.json({
        exists: Boolean(iconEntry),
        size: iconEntry?.attributes?.size ?? null,
        modifiedAt: iconEntry?.attributes?.modified_at ?? null,
      });
    }

    if (view === "serverIconImage") {
      const data = await clientApi(server, "/files/download?file=%2Fserver-icon.png");
      const dlUrl = data?.attributes?.url;
      if (!dlUrl) {
        return NextResponse.json({ error: "Icon unavailable" }, { status: 404 });
      }
      const imgRes = await remoteHttpsFetch(dlUrl, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (!imgRes.ok) {
        return NextResponse.json({ error: "Could not read server icon" }, { status: 404 });
      }
      const buf = await readLimitedBody(imgRes, 2 * 1024 * 1024);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "no-store",
        },
      });
    }

    if (view === "fetchRemoteImage") {
      const rawUrl = String(url.searchParams.get("imageUrl") || "");
      const imgRes = await remoteHttpsFetch(rawUrl, {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!imgRes.ok) {
        return NextResponse.json({ error: "Could not fetch image URL" }, { status: 400 });
      }
      const ct = (imgRes.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (!ct.startsWith("image/")) {
        return NextResponse.json({ error: "URL did not return an image" }, { status: 400 });
      }
      let buf: Buffer;
      try {
        buf = await readLimitedBody(imgRes, 2 * 1024 * 1024);
      } catch (err) {
        if (err instanceof ResponseTooLargeError) {
          return NextResponse.json({ error: "Remote image exceeds 2 MiB limit" }, { status: 400 });
        }
        throw err;
      }
      return NextResponse.json({ dataUrl: `data:${ct};base64,${buf.toString("base64")}` });
    }

    if (view === "versionCatalog") {
      const project = String(url.searchParams.get("project") || "paper").toLowerCase();
      const mcVersion = String(url.searchParams.get("mcVersion") || "").trim();
      if (!["paper", "purpur", "folia", "velocity", "vanilla"].includes(project)) {
        return NextResponse.json({ error: "Unsupported server project" }, { status: 400 });
      }
      if (project === "vanilla") {
        const manifestRes = await fetch("https://piston-meta.mojang.com/mc/game/version_manifest_v2.json", {
          signal: AbortSignal.timeout(8000),
          next: { revalidate: 300 },
        });
        if (!manifestRes.ok) return NextResponse.json({ error: "Mojang manifest unavailable" }, { status: 502 });
        const manifest = (await manifestRes.json()) as {
          latest?: { release?: string };
          versions?: Array<{ id: string; type: string; url: string }>;
        };
        const releases = (manifest.versions || []).filter((v) => v.type === "release").slice(0, 40);
        const chosen = mcVersion ? releases.find((v) => v.id === mcVersion) : releases[0];
        let downloadUrl: string | null = null;
        if (chosen?.url) {
          const metaRes = await fetch(chosen.url, { signal: AbortSignal.timeout(8000) });
          if (metaRes.ok) {
            const metaJson = (await metaRes.json()) as { downloads?: { server?: { url?: string } } };
            downloadUrl = metaJson.downloads?.server?.url || null;
          }
        }
        return NextResponse.json({
          project,
          versions: releases.map((v) => v.id),
          selectedVersion: chosen?.id || null,
          build: null,
          downloadUrl,
        });
      }
      if (project === "purpur") {
        const pRes = await fetch("https://api.purpurmc.org/v2/purpur", {
          signal: AbortSignal.timeout(8000),
          next: { revalidate: 300 },
        });
        if (!pRes.ok) return NextResponse.json({ error: "Purpur API unavailable" }, { status: 502 });
        const pData = (await pRes.json()) as { versions?: string[] };
        const versions = [...(pData.versions || [])].reverse().slice(0, 40);
        const selectedVersion = mcVersion && versions.includes(mcVersion) ? mcVersion : versions[0] || null;
        const downloadUrl = selectedVersion ? `https://api.purpurmc.org/v2/purpur/${selectedVersion}/latest/download` : null;
        return NextResponse.json({ project, versions, selectedVersion, build: "latest", downloadUrl });
      }
      const paperRes = await fetch(`https://api.papermc.io/v2/projects/${project}`, {
        signal: AbortSignal.timeout(8000),
        next: { revalidate: 300 },
      });
      if (!paperRes.ok) return NextResponse.json({ error: "PaperMC API unavailable" }, { status: 502 });
      const paperData = (await paperRes.json()) as { versions?: string[] };
      const versions = [...(paperData.versions || [])].reverse().slice(0, 40);
      const selectedVersion = mcVersion && versions.includes(mcVersion) ? mcVersion : versions[0] || null;
      let build: number | null = null;
      let downloadUrl: string | null = null;
      if (selectedVersion) {
        const buildsRes = await fetch(
          `https://api.papermc.io/v2/projects/${project}/versions/${encodeURIComponent(selectedVersion)}/builds`,
          { signal: AbortSignal.timeout(8000) }
        );
        if (buildsRes.ok) {
          const buildsData = (await buildsRes.json()) as {
            builds?: Array<{ build: number; downloads?: { application?: { name?: string } } }>;
          };
          const latestBuild = buildsData.builds?.[buildsData.builds.length - 1];
          if (latestBuild?.build && latestBuild.downloads?.application?.name) {
            build = latestBuild.build;
            downloadUrl = `https://api.papermc.io/v2/projects/${project}/versions/${encodeURIComponent(selectedVersion)}/builds/${latestBuild.build}/downloads/${encodeURIComponent(latestBuild.downloads.application.name)}`;
          }
        }
      }
      return NextResponse.json({ project, versions, selectedVersion, build, downloadUrl });
    }

    return NextResponse.json({ error: "Unknown view" }, { status: 400 });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : "Request failed";
    const status = err instanceof InvalidPath ? 400 : rawMsg === "Access denied" ? 403 : 500;
    return NextResponse.json({ error: readablePanelError(err, "Request failed") }, { status });
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!/^[a-z0-9-]+$/.test(id)) {
    return NextResponse.json({ error: "Invalid server ID" }, { status: 400 });
  }

  let actorId: string | null = null;
  let op = "";
  try {
    const body = (await request.json()) as Record<string, unknown>;
    op = String(body.op || "");

    const permMap: Record<string, Permission> = {
      power: "power.restart",
      command: "console.send",
      writeFile: "files.edit",
      createFolder: "files.edit",
      renameFile: "files.edit",
      deleteFiles: "files.edit",
      copyFile: "files.edit",
      compressFiles: "files.edit",
      decompressFile: "files.edit",
      chmodFiles: "files.edit",
      pullFile: "files.edit",
      installPlugin: "files.edit",
      createBackup: "backups.create",
      deleteBackup: "backups.delete",
      restoreBackup: "backups.restore",
      toggleBackupLock: "backups.lock",
      updateVariable: "users.manage",
      renameServer: "users.manage",
      setDockerImage: "users.manage",
      reinstallServer: "users.manage",
      createSubuser: "users.manage",
      updateSubuser: "users.manage",
      deleteSubuser: "users.manage",
      createAllocation: "users.manage",
      setPrimaryAllocation: "users.manage",
      updateAllocationNotes: "users.manage",
      deleteAllocation: "users.manage",
      createSchedule: "users.manage",
      updateSchedule: "users.manage",
      executeSchedule: "users.manage",
      deleteSchedule: "users.manage",
      createScheduleTask: "users.manage",
      updateScheduleTask: "users.manage",
      deleteScheduleTask: "users.manage",
      createDatabase: "users.manage",
      rotateDatabasePassword: "users.manage",
      deleteDatabase: "users.manage",
      updateEmail: "users.manage",
      updatePassword: "users.manage",
      enableTwoFactor: "users.manage",
      disableTwoFactor: "users.manage",
      addSshKey: "users.manage",
      deleteSshKey: "users.manage",
      playerCommand: "console.send",
      saveMotd: "files.edit",
      saveWorldSettings: "files.edit",
      uploadServerIcon: "files.edit",
      installServerJar: "users.manage",
    };

    let required: Permission | undefined = permMap[op];
    if (op === "power") {
      const sig = String(body.signal || "");
      if (sig === "start") required = "power.start";
      else if (sig === "stop" || sig === "kill") required = "power.stop";
      else if (sig === "restart") required = "power.restart";
      else return NextResponse.json({ error: "Invalid power signal" }, { status: 400 });
    }
    if (!required) {
      return NextResponse.json({ error: "Unsupported operation" }, { status: 400 });
    }

    const { server, userId } = await access(id, required, { fresh: true });
    actorId = userId;
    if (!server.token) {
      recordAuditEvent({ actorId, serverId: id, operation: op, outcome: "error" });
      return NextResponse.json({ error: "Provider API unavailable" }, { status: 400 });
    }

    const accountOnlyOps = new Set([
      "updateEmail",
      "updatePassword",
      "enableTwoFactor",
      "disableTwoFactor",
      "addSshKey",
      "deleteSshKey",
    ]);
    if (accountOnlyOps.has(op) && server.source !== "connected") {
      recordAuditEvent({ actorId, serverId: id, operation: op, outcome: "denied" });
      return NextResponse.json({ error: "Account management is only available for connected panels" }, { status: 403 });
    }

    const res = await (async () => {
    switch (op) {
      case "power": {
        await clientApiRequest(server, "POST", "/power", { signal: String(body.signal) });
        return NextResponse.json({ ok: true });
      }
      case "command": {
        const command = String(body.command || "").trim();
        if (!command || command.length > 512 || /[\r\n]/.test(command)) {
          return NextResponse.json({ error: "Invalid command" }, { status: 400 });
        }
        await clientApiRequest(server, "POST", "/command", { command });
        return NextResponse.json({ ok: true });
      }
      case "writeFile": {
        const file = safePath(body.file);
        const content = String(body.content ?? "");
        await clientApiRequest(
          server,
          "POST",
          "/files/write?file=" + encodeURIComponent(file),
          content,
          "text/plain"
        );
        return NextResponse.json({ ok: true });
      }
      case "createFolder": {
        const root = safePath(body.root || "/");
        const name = String(body.name || "").trim();
        if (!validName(name) || name.includes("..")) {
          return NextResponse.json({ error: "Invalid folder name" }, { status: 400 });
        }
        await clientApiRequest(server, "POST", "/files/create-folder", { root, name });
        return NextResponse.json({ ok: true });
      }
      case "renameFile": {
        const root = safePath(body.root || "/");
        const from = typeof body.from === "string" ? body.from.trim() : null;
        const to = typeof body.to === "string" ? body.to.trim() : null;
        if (!validName(from) || !validName(to)) {
          return NextResponse.json({ error: "Invalid file names" }, { status: 400 });
        }
        await clientApiRequest(server, "PUT", "/files/rename", { root, files: [{ from, to }] });
        return NextResponse.json({ ok: true });
      }
      case "deleteFiles": {
        const root = safePath(body.root || "/");
        const files = body.files;
        if (!Array.isArray(files) || !files.length || !files.every(validName)) {
          return NextResponse.json({ error: "Invalid file names" }, { status: 400 });
        }
        await clientApiRequest(server, "POST", "/files/delete", { root, files });
        return NextResponse.json({ ok: true });
      }
      case "copyFile": {
        const location = safePath(body.location);
        await clientApiRequest(server, "POST", "/files/copy", { location });
        return NextResponse.json({ ok: true });
      }
      case "compressFiles": {
        const root = safePath(body.root || "/");
        const files = body.files;
        if (!Array.isArray(files) || !files.length || !files.every(validName)) {
          return NextResponse.json({ error: "Invalid file names" }, { status: 400 });
        }
        const data = await clientApiRequest(server, "POST", "/files/compress", { root, files }, "application/json", 25000);
        return NextResponse.json({ ok: true, archive: data });
      }
      case "decompressFile": {
        const root = safePath(body.root || "/");
        const file = typeof body.file === "string" ? body.file.trim() : null;
        if (!validName(file)) {
          return NextResponse.json({ error: "Invalid archive name" }, { status: 400 });
        }
        await clientApiRequest(server, "POST", "/files/decompress", { root, file }, "application/json", 25000);
        return NextResponse.json({ ok: true });
      }
      case "chmodFiles": {
        const root = safePath(body.root || "/");
        const rawFiles = Array.isArray(body.files) ? body.files : [];
        const normalized: Array<{ file: string; mode: string }> = [];
        for (const item of rawFiles) {
          if (!item || typeof item !== "object") {
            return NextResponse.json({ error: "Invalid chmod entry" }, { status: 400 });
          }
          const rec = item as { file?: unknown; mode?: unknown };
          const file = typeof rec.file === "string" ? rec.file.trim() : "";
          const modeRaw = typeof rec.mode === "string" ? rec.mode.trim() : "";
          if (!validName(file) || !/^[0-7]{3,4}$/.test(modeRaw)) {
            return NextResponse.json({ error: "Invalid file name or octal mode (e.g. 0755)" }, { status: 400 });
          }
          normalized.push({ file, mode: modeRaw.length === 3 ? `0${modeRaw}` : modeRaw });
        }
        if (normalized.length === 0) {
          return NextResponse.json({ error: "Select at least one file" }, { status: 400 });
        }
        await clientApiRequest(server, "POST", "/files/chmod", { root, files: normalized });
        return NextResponse.json({ ok: true });
      }
      case "pullFile": {
        const directory = safePath(body.directory || "/");
        let fileUrl: string;
        try {
          fileUrl = validateRemoteHttpsUrl(String(body.url || ""));
        } catch {
          return NextResponse.json({ error: "Invalid or unsupported HTTPS URL" }, { status: 400 });
        }
        const rawFilename = typeof body.filename === "string" ? body.filename.trim() : "";
        if (rawFilename && !validName(rawFilename)) {
          return NextResponse.json({ error: "Invalid target filename" }, { status: 400 });
        }
        await clientApiRequest(
          server,
          "POST",
          "/files/pull",
          {
            url: fileUrl,
            directory,
            ...(rawFilename ? { filename: rawFilename } : {}),
            use_header: !rawFilename,
            foreground: Boolean(body.foreground ?? true),
          },
          "application/json",
          25000
        );
        return NextResponse.json({ ok: true });
      }
      case "installPlugin": {
        const fileUrl = safePluginDownloadUrl(body.url);
        const filename = String(body.filename || "").trim();
        if (!validName(filename) || filename.includes("..") || !/\.jar$/i.test(filename)) {
          return NextResponse.json({ error: "Invalid plugin JAR filename" }, { status: 400 });
        }
        await clientApiRequest(
          server,
          "POST",
          "/files/pull",
          {
            url: fileUrl,
            directory: "/plugins",
            filename,
            use_header: false,
            foreground: true,
          },
          "application/json",
          25000
        );
        return NextResponse.json({ ok: true, filename });
      }
      case "createBackup": {
        const name = String(body.name || "Manual backup").trim().slice(0, 120) || "Manual backup";
        const ignoredRaw = typeof body.ignored === "string" ? body.ignored.trim().slice(0, 1000) : "";
        const payload: { name: string; ignored?: string; is_locked?: boolean } = { name };
        if (ignoredRaw) payload.ignored = ignoredRaw;
        if (body.locked) payload.is_locked = true;
        const data = await clientApiRequest(server, "POST", "/backups", payload);
        return NextResponse.json({ ok: true, backup: data });
      }
      case "deleteBackup": {
        const uuid = String(body.uuid || "").trim();
        if (!/^[a-zA-Z0-9-]+$/.test(uuid)) {
          return NextResponse.json({ error: "Invalid backup ID" }, { status: 400 });
        }
        await clientApiRequest(server, "DELETE", `/backups/${uuid}`);
        return NextResponse.json({ ok: true });
      }
      case "restoreBackup": {
        const uuid = String(body.uuid || "").trim();
        if (!/^[a-zA-Z0-9-]+$/.test(uuid)) {
          return NextResponse.json({ error: "Invalid backup ID" }, { status: 400 });
        }
        await clientApiRequest(server, "POST", `/backups/${uuid}/restore`, { truncate: Boolean(body.truncate) });
        return NextResponse.json({ ok: true });
      }
      case "toggleBackupLock": {
        const uuid = String(body.uuid || "").trim();
        if (!/^[a-zA-Z0-9-]+$/.test(uuid)) {
          return NextResponse.json({ error: "Invalid backup ID" }, { status: 400 });
        }
        const data = await clientApiRequest(server, "POST", `/backups/${uuid}/lock`, {});
        return NextResponse.json({ ok: true, backup: data });
      }
      case "updateVariable": {
        const key = String(body.key || "").trim();
        const value = String(body.value ?? "");
        if (!key) return NextResponse.json({ error: "Missing variable key" }, { status: 400 });
        const data = await clientApiRequest(server, "PUT", "/startup/variable", { key, value });
        return NextResponse.json({ ok: true, variable: data });
      }
      case "renameServer": {
        const name = String(body.name || "").trim().slice(0, 80);
        const description = String(body.description || "").trim().slice(0, 300);
        if (!name) return NextResponse.json({ error: "Server name required" }, { status: 400 });
        await clientApiRequest(server, "POST", "/settings/rename", { name, description });
        return NextResponse.json({ ok: true });
      }
      case "setDockerImage": {
        const dockerImage = String(body.dockerImage || "").trim();
        if (!dockerImage) return NextResponse.json({ error: "Docker image required" }, { status: 400 });
        await clientApiRequest(server, "PUT", "/settings/docker-image", { docker_image: dockerImage });
        return NextResponse.json({ ok: true });
      }
      case "reinstallServer": {
        await clientApiRequest(server, "POST", "/settings/reinstall", {});
        return NextResponse.json({ ok: true });
      }
      case "createSubuser": {
        const email = String(body.email || "").trim();
        const permissions = Array.isArray(body.permissions)
          ? body.permissions.map((p) => String(p).trim()).filter(Boolean)
          : [];
        if (!email || !email.includes("@")) {
          return NextResponse.json({ error: "Valid email required" }, { status: 400 });
        }
        if (permissions.length === 0) {
          return NextResponse.json({ error: "Select at least one permission" }, { status: 400 });
        }
        const data = await clientApiRequest(server, "POST", "/users", { email, permissions });
        return NextResponse.json({ ok: true, subuser: data });
      }
      case "updateSubuser": {
        const uuid = String(body.uuid || "").trim();
        const permissions = Array.isArray(body.permissions)
          ? body.permissions.map((p) => String(p).trim()).filter(Boolean)
          : [];
        if (!/^[a-zA-Z0-9-]+$/.test(uuid)) {
          return NextResponse.json({ error: "Invalid subuser ID" }, { status: 400 });
        }
        if (permissions.length === 0) {
          return NextResponse.json({ error: "Select at least one permission" }, { status: 400 });
        }
        const data = await clientApiRequest(server, "POST", `/users/${uuid}`, { permissions });
        return NextResponse.json({ ok: true, subuser: data });
      }
      case "deleteSubuser": {
        const uuid = String(body.uuid || "").trim();
        if (!/^[a-zA-Z0-9-]+$/.test(uuid)) {
          return NextResponse.json({ error: "Invalid subuser ID" }, { status: 400 });
        }
        await clientApiRequest(server, "DELETE", `/users/${uuid}`);
        return NextResponse.json({ ok: true });
      }
      case "createAllocation": {
        const data = await clientApiRequest(server, "POST", "/network/allocations", {});
        return NextResponse.json({ ok: true, allocation: data });
      }
      case "setPrimaryAllocation": {
        const allocId = Number(body.allocationId);
        if (!Number.isInteger(allocId) || allocId <= 0) {
          return NextResponse.json({ error: "Invalid allocation ID" }, { status: 400 });
        }
        await clientApiRequest(server, "POST", `/network/allocations/${allocId}/primary`, {});
        return NextResponse.json({ ok: true });
      }
      case "updateAllocationNotes": {
        const allocId = Number(body.allocationId);
        if (!Number.isInteger(allocId) || allocId <= 0) {
          return NextResponse.json({ error: "Invalid allocation ID" }, { status: 400 });
        }
        const notes = String(body.notes ?? "").slice(0, 255);
        await clientApiRequest(server, "POST", `/network/allocations/${allocId}`, { notes });
        return NextResponse.json({ ok: true });
      }
      case "deleteAllocation": {
        const allocId = Number(body.allocationId);
        if (!Number.isInteger(allocId) || allocId <= 0) {
          return NextResponse.json({ error: "Invalid allocation ID" }, { status: 400 });
        }
        await clientApiRequest(server, "DELETE", `/network/allocations/${allocId}`);
        return NextResponse.json({ ok: true });
      }
      case "createSchedule": {
        const name = String(body.name || "").trim();
        if (!name) return NextResponse.json({ error: "Schedule name required" }, { status: 400 });
        const data = await clientApiRequest(server, "POST", "/schedules", {
          name,
          minute: String(body.minute || "0"),
          hour: String(body.hour || "0"),
          day_of_month: String(body.day_of_month || "*"),
          month: String(body.month || "*"),
          day_of_week: String(body.day_of_week || "*"),
          is_active: true,
          only_when_online: Boolean(body.only_when_online),
        });
        return NextResponse.json({ ok: true, schedule: data });
      }
      case "executeSchedule": {
        const scheduleId = Number(body.scheduleId);
        if (!Number.isInteger(scheduleId) || scheduleId <= 0) {
          return NextResponse.json({ error: "Invalid schedule ID" }, { status: 400 });
        }
        await clientApiRequest(server, "POST", `/schedules/${scheduleId}/execute`, {});
        return NextResponse.json({ ok: true });
      }
      case "deleteSchedule": {
        const scheduleId = Number(body.scheduleId);
        if (!Number.isInteger(scheduleId) || scheduleId <= 0) {
          return NextResponse.json({ error: "Invalid schedule ID" }, { status: 400 });
        }
        await clientApiRequest(server, "DELETE", `/schedules/${scheduleId}`);
        return NextResponse.json({ ok: true });
      }
      case "updateSchedule": {
        const scheduleId = Number(body.scheduleId);
        if (!Number.isInteger(scheduleId) || scheduleId <= 0) {
          return NextResponse.json({ error: "Invalid schedule ID" }, { status: 400 });
        }
        const name = String(body.name || "").trim();
        if (!name) return NextResponse.json({ error: "Schedule name required" }, { status: 400 });
        const data = await clientApiRequest(server, "POST", `/schedules/${scheduleId}`, {
          name,
          minute: String(body.minute || "0"),
          hour: String(body.hour || "0"),
          day_of_month: String(body.day_of_month || "*"),
          month: String(body.month || "*"),
          day_of_week: String(body.day_of_week || "*"),
          is_active: Boolean(body.is_active),
          only_when_online: Boolean(body.only_when_online),
        });
        return NextResponse.json({ ok: true, schedule: data });
      }
      case "createScheduleTask": {
        const scheduleId = Number(body.scheduleId);
        if (!Number.isInteger(scheduleId) || scheduleId <= 0) {
          return NextResponse.json({ error: "Invalid schedule ID" }, { status: 400 });
        }
        const action = String(body.action || "").trim();
        if (!["command", "power", "backup"].includes(action)) {
          return NextResponse.json({ error: "Invalid task action" }, { status: 400 });
        }
        const data = await clientApiRequest(server, "POST", `/schedules/${scheduleId}/tasks`, {
          action,
          payload: String(body.payload ?? ""),
          time_offset: Math.max(0, Math.min(900, Number(body.time_offset) || 0)),
          continue_on_failure: Boolean(body.continue_on_failure),
        });
        return NextResponse.json({ ok: true, task: data });
      }
      case "updateScheduleTask": {
        const scheduleId = Number(body.scheduleId);
        const taskId = Number(body.taskId);
        if (!Number.isInteger(scheduleId) || scheduleId <= 0 || !Number.isInteger(taskId) || taskId <= 0) {
          return NextResponse.json({ error: "Invalid schedule or task ID" }, { status: 400 });
        }
        const action = String(body.action || "").trim();
        if (!["command", "power", "backup"].includes(action)) {
          return NextResponse.json({ error: "Invalid task action" }, { status: 400 });
        }
        const data = await clientApiRequest(server, "POST", `/schedules/${scheduleId}/tasks/${taskId}`, {
          action,
          payload: String(body.payload ?? ""),
          time_offset: Math.max(0, Math.min(900, Number(body.time_offset) || 0)),
          continue_on_failure: Boolean(body.continue_on_failure),
        });
        return NextResponse.json({ ok: true, task: data });
      }
      case "deleteScheduleTask": {
        const scheduleId = Number(body.scheduleId);
        const taskId = Number(body.taskId);
        if (!Number.isInteger(scheduleId) || scheduleId <= 0 || !Number.isInteger(taskId) || taskId <= 0) {
          return NextResponse.json({ error: "Invalid schedule or task ID" }, { status: 400 });
        }
        await clientApiRequest(server, "DELETE", `/schedules/${scheduleId}/tasks/${taskId}`);
        return NextResponse.json({ ok: true });
      }
      case "createDatabase": {
        const database = String(body.database || "").trim().slice(0, 48);
        const remote = String(body.remote || "%").trim().slice(0, 64) || "%";
        if (!/^[a-zA-Z0-9_]+$/.test(database)) {
          return NextResponse.json({ error: "Database name must use letters, numbers, or underscores" }, { status: 400 });
        }
        const data = await clientApiRequest(server, "POST", "/databases", { database, remote });
        return NextResponse.json({ ok: true, database: data });
      }
      case "rotateDatabasePassword": {
        const databaseId = String(body.databaseId || "").trim();
        if (!/^[a-zA-Z0-9-]+$/.test(databaseId)) {
          return NextResponse.json({ error: "Invalid database ID" }, { status: 400 });
        }
        const data = await clientApiRequest(server, "POST", `/databases/${databaseId}/rotate-password`, {});
        return NextResponse.json({ ok: true, database: data });
      }
      case "deleteDatabase": {
        const databaseId = String(body.databaseId || "").trim();
        if (!/^[a-zA-Z0-9-]+$/.test(databaseId)) {
          return NextResponse.json({ error: "Invalid database ID" }, { status: 400 });
        }
        await clientApiRequest(server, "DELETE", `/databases/${databaseId}`);
        return NextResponse.json({ ok: true });
      }
      case "updateEmail": {
        const email = String(body.email || "").trim();
        const password = String(body.password || "");
        if (!email || !email.includes("@") || !password) {
          return NextResponse.json({ error: "Valid email and current password are required" }, { status: 400 });
        }
        await clientAccountApiRequest(server, "PUT", "/account/email", { email, password });
        return NextResponse.json({ ok: true });
      }
      case "updatePassword": {
        const currentPassword = String(body.current_password || "");
        const password = String(body.password || "");
        const confirmation = String(body.password_confirmation || "");
        if (!currentPassword || password.length < 8 || password !== confirmation) {
          return NextResponse.json(
            { error: "Current password required and new passwords must match (min 8 chars)" },
            { status: 400 }
          );
        }
        await clientAccountApiRequest(server, "PUT", "/account/password", {
          current_password: currentPassword,
          password,
          password_confirmation: confirmation,
        });
        return NextResponse.json({ ok: true });
      }
      case "enableTwoFactor": {
        const code = String(body.code || "").trim();
        const password = String(body.password || "");
        if (!/^\d{6}$/.test(code)) {
          return NextResponse.json({ error: "Enter the 6-digit authenticator code" }, { status: 400 });
        }
        const data = await clientAccountApiRequest(server, "POST", "/account/two-factor", {
          code,
          ...(password ? { password } : {}),
        });
        return NextResponse.json({ ok: true, recovery: data });
      }
      case "disableTwoFactor": {
        const password = String(body.password || "");
        if (!password) {
          return NextResponse.json({ error: "Current password is required to disable 2FA" }, { status: 400 });
        }
        try {
          await clientAccountApiRequest(server, "POST", "/account/two-factor/disable", { password });
        } catch (err) {
          if (!isMethodOrRouteError(err)) throw err;
          await clientAccountApiRequest(server, "DELETE", "/account/two-factor", { password });
        }
        return NextResponse.json({ ok: true });
      }
      case "addSshKey": {
        const name = String(body.name || "").trim().slice(0, 80);
        const publicKey = String(body.public_key || "").trim();
        if (
          !name ||
          !/^(?:sk-)?(?:ssh-(?:ed25519|rsa|dss)|ecdsa-sha2-nistp\d+)(?:@openssh\.com)?\s+[A-Za-z0-9+/=]+/.test(publicKey)
        ) {
          return NextResponse.json({ error: "Valid SSH key name and public key required" }, { status: 400 });
        }
        const data = await clientAccountApiRequest(server, "POST", "/account/ssh-keys", {
          name,
          public_key: publicKey,
        });
        return NextResponse.json({ ok: true, sshKey: data });
      }
      case "deleteSshKey": {
        const fingerprint = String(body.fingerprint || "").trim();
        if (!/^[A-Za-z0-9:+/=_-]{6,128}$/.test(fingerprint)) {
          return NextResponse.json({ error: "Invalid SSH key fingerprint" }, { status: 400 });
        }
        try {
          await clientAccountApiRequest(server, "POST", "/account/ssh-keys/remove", { fingerprint });
        } catch (err) {
          if (!isMethodOrRouteError(err)) throw err;
          await clientAccountApiRequest(server, "DELETE", `/account/ssh-keys/${encodeURIComponent(fingerprint)}`);
        }
        return NextResponse.json({ ok: true });
      }
      case "playerCommand": {
        const action = String(body.action || "");
        const target = String(body.target || "").trim();
        const reason = String(body.reason || "").replace(/[\r\n]/g, " ").trim().slice(0, 120);
        const validUser = /^[a-zA-Z0-9_]{1,16}$/.test(target);
        const validIp = /^[0-9a-fA-F.:]{3,45}$/.test(target);
        let cmd = "";
        switch (action) {
          case "kick":
            if (!validUser) return NextResponse.json({ error: "Invalid Minecraft username" }, { status: 400 });
            cmd = reason ? `kick ${target} ${reason}` : `kick ${target}`;
            break;
          case "ban":
            if (!validUser) return NextResponse.json({ error: "Invalid Minecraft username" }, { status: 400 });
            cmd = reason ? `ban ${target} ${reason}` : `ban ${target}`;
            break;
          case "pardon":
            if (!validUser) return NextResponse.json({ error: "Invalid Minecraft username" }, { status: 400 });
            cmd = `pardon ${target}`;
            break;
          case "ban-ip":
            if (!validIp && !validUser) return NextResponse.json({ error: "Invalid IP or player name" }, { status: 400 });
            cmd = reason ? `ban-ip ${target} ${reason}` : `ban-ip ${target}`;
            break;
          case "pardon-ip":
            if (!validIp) return NextResponse.json({ error: "Invalid IP address" }, { status: 400 });
            cmd = `pardon-ip ${target}`;
            break;
          case "op":
            if (!validUser) return NextResponse.json({ error: "Invalid Minecraft username" }, { status: 400 });
            cmd = `op ${target}`;
            break;
          case "deop":
            if (!validUser) return NextResponse.json({ error: "Invalid Minecraft username" }, { status: 400 });
            cmd = `deop ${target}`;
            break;
          case "whitelist-add":
            if (!validUser) return NextResponse.json({ error: "Invalid Minecraft username" }, { status: 400 });
            cmd = `whitelist add ${target}`;
            break;
          case "whitelist-remove":
            if (!validUser) return NextResponse.json({ error: "Invalid Minecraft username" }, { status: 400 });
            cmd = `whitelist remove ${target}`;
            break;
          case "whitelist-on":
            cmd = "whitelist on";
            break;
          case "whitelist-off":
            cmd = "whitelist off";
            break;
          case "gamemode": {
            const gm = String(body.gamemode || "").toLowerCase();
            if (!validUser || !["survival", "creative", "adventure", "spectator"].includes(gm)) {
              return NextResponse.json({ error: "Invalid username or gamemode" }, { status: 400 });
            }
            cmd = `gamemode ${gm} ${target}`;
            break;
          }
          default:
            return NextResponse.json({ error: "Unsupported player action" }, { status: 400 });
        }
        await clientApiRequest(server, "POST", "/command", { command: cmd });
        return NextResponse.json({ ok: true, command: cmd });
      }
      case "saveMotd": {
        const motd = String(body.motd ?? "").replace(/[\r\n]/g, "").slice(0, 500);
        const existing = (await clientApiText(server, "/files/contents?file=%2Fserver.properties")) || "";
        const lines = existing ? existing.split(/\r?\n/) : [];
        let replaced = false;
        const nextLines = lines.map((line) => {
          if (/^motd=/.test(line)) {
            replaced = true;
            return `motd=${motd}`;
          }
          return line;
        });
        if (!replaced) nextLines.push(`motd=${motd}`);
        await clientApiRequest(
          server,
          "POST",
          "/files/write?file=%2Fserver.properties",
          nextLines.join("\n"),
          "text/plain"
        );
        return NextResponse.json({ ok: true, motd });
      }
      case "saveWorldSettings": {
        const input = (body.settings && typeof body.settings === "object" ? body.settings : null) as Record<
          string,
          unknown
        > | null;
        if (!input) {
          return NextResponse.json({ error: "Missing world settings payload" }, { status: 400 });
        }

        const levelName = String(input["level-name"] ?? "").trim();
        if (!levelName || levelName.length > 64 || levelName.includes("..") || !/^[a-zA-Z0-9._ -]+$/.test(levelName)) {
          return NextResponse.json({ error: "Invalid level-name" }, { status: 400 });
        }
        const levelSeed = String(input["level-seed"] ?? "").replace(/[\r\n]/g, "").slice(0, 128);
        const levelType = String(input["level-type"] ?? "minecraft:normal").replace(/\\:/g, ":").trim();
        if (!/^[a-zA-Z0-9:._-]{1,64}$/.test(levelType)) {
          return NextResponse.json({ error: "Invalid level-type" }, { status: 400 });
        }
        const gamemode = String(input.gamemode ?? "survival").trim().toLowerCase();
        if (!["survival", "creative", "adventure", "spectator"].includes(gamemode)) {
          return NextResponse.json({ error: "Invalid gamemode" }, { status: 400 });
        }
        const difficulty = String(input.difficulty ?? "normal").trim().toLowerCase();
        if (!["peaceful", "easy", "normal", "hard"].includes(difficulty)) {
          return NextResponse.json({ error: "Invalid difficulty" }, { status: 400 });
        }

        const clampInt = (key: string, min: number, max: number) => {
          const n = Number(input[key]);
          if (!Number.isInteger(n) || n < min || n > max) {
            throw Error(`Invalid ${key} (must be ${min}-${max})`);
          }
          return String(n);
        };

        let updates: Record<string, string>;
        try {
          updates = {
            "level-name": levelName,
            "level-seed": levelSeed,
            "level-type": levelType,
            gamemode,
            difficulty,
            hardcore: String(Boolean(input.hardcore)),
            pvp: String(Boolean(input.pvp)),
            "allow-nether": String(Boolean(input["allow-nether"])),
            "generate-structures": String(Boolean(input["generate-structures"])),
            "spawn-monsters": String(Boolean(input["spawn-monsters"])),
            "spawn-animals": String(Boolean(input["spawn-animals"])),
            "spawn-npcs": String(Boolean(input["spawn-npcs"])),
            "allow-flight": String(Boolean(input["allow-flight"])),
            "enable-command-block": String(Boolean(input["enable-command-block"])),
            "force-gamemode": String(Boolean(input["force-gamemode"])),
            "max-players": clampInt("max-players", 1, 10000),
            "view-distance": clampInt("view-distance", 2, 32),
            "simulation-distance": clampInt("simulation-distance", 3, 32),
            "spawn-protection": clampInt("spawn-protection", 0, 64),
          };
        } catch (validationErr) {
          return NextResponse.json(
            { error: validationErr instanceof Error ? validationErr.message : "Invalid world settings" },
            { status: 400 }
          );
        }

        const existing = (await clientApiText(server, "/files/contents?file=%2Fserver.properties")) || "";
        const lines = existing ? existing.split(/\r?\n/) : [];
        const seen = new Set<string>();
        const nextLines = lines.map((line) => {
          const eq = line.indexOf("=");
          if (eq <= 0 || line.trimStart().startsWith("#")) return line;
          const key = line.slice(0, eq).trim();
          if (Object.hasOwn(updates, key)) {
            seen.add(key);
            return `${key}=${updates[key]}`;
          }
          return line;
        });
        for (const [key, val] of Object.entries(updates)) {
          if (!seen.has(key)) nextLines.push(`${key}=${val}`);
        }

        await clientApiRequest(
          server,
          "POST",
          "/files/write?file=%2Fserver.properties",
          nextLines.join("\n"),
          "text/plain"
        );
        return NextResponse.json({ ok: true });
      }
      case "uploadServerIcon": {
        const raw = String(body.pngBase64 || "").trim();
        const b64 = raw.replace(/^data:image\/png;base64,/i, "");
        const buf = Buffer.from(b64, "base64");
        if (buf.length < 24 || buf.length > 512 * 1024) {
          return NextResponse.json({ error: "Invalid PNG payload size" }, { status: 400 });
        }
        const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
        if (!buf.subarray(0, 8).equals(pngSig)) {
          return NextResponse.json({ error: "Icon must be a valid PNG file" }, { status: 400 });
        }
        const width = buf.readUInt32BE(16);
        const height = buf.readUInt32BE(20);
        if (width !== 64 || height !== 64) {
          return NextResponse.json({ error: `Server icon must be 64x64 pixels (received ${width}x${height})` }, { status: 400 });
        }
        const uploadMeta = await clientApi(server, "/files/upload");
        const uploadUrl = uploadMeta?.attributes?.url;
        if (!uploadUrl) {
          return NextResponse.json({ error: "Upload URL unavailable from panel" }, { status: 502 });
        }
        const safeUploadUrl = validateRemoteHttpsUrl(uploadUrl);
        const targetUrl = new URL(safeUploadUrl);
        targetUrl.searchParams.set("directory", "/");
        const form = new FormData();
        form.append("files", new Blob([buf], { type: "image/png" }), "server-icon.png");
        const upRes = await remoteHttpsFetch(targetUrl.toString(), {
          method: "POST",
          body: form as unknown as import("undici").BodyInit,
          signal: AbortSignal.timeout(15000),
        });
        if (!upRes.ok) {
          return NextResponse.json({ error: "Wings node rejected server-icon.png upload" }, { status: 502 });
        }
        return NextResponse.json({ ok: true });
      }
      case "installServerJar": {
        let jarUrl: string;
        try {
          jarUrl = validateRemoteHttpsUrl(String(body.url || ""));
        } catch {
          return NextResponse.json({ error: "Invalid download URL" }, { status: 400 });
        }
        const filename = String(body.filename || "server.jar").trim();
        if (!validName(filename) || !/\.jar$/i.test(filename)) {
          return NextResponse.json({ error: "Invalid JAR filename" }, { status: 400 });
        }
        await clientApiRequest(
          server,
          "POST",
          "/files/pull",
          {
            url: jarUrl,
            directory: "/",
            filename,
            use_header: false,
            foreground: true,
          },
          "application/json",
          30000
        );
        return NextResponse.json({ ok: true, filename });
      }
      default:
        return NextResponse.json({ error: "Unsupported operation" }, { status: 400 });
    }
    })();
    recordAuditEvent({ actorId, serverId: id, operation: op, outcome: res.ok ? "success" : "error" });
    return res;
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : "Operation failed";
    const status = err instanceof InvalidPath ? 400 : rawMsg === "Access denied" ? 403 : 500;
    recordAuditEvent({
      actorId,
      serverId: id,
      operation: op || "unknown",
      outcome: status === 403 ? "denied" : "error",
    });
    return NextResponse.json({ error: readablePanelError(err, "Operation failed") }, { status });
  }
}
