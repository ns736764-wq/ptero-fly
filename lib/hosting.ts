import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { createClient } from "./supabase/server";
import { rolePermissions, type Role, type Permission } from "./permissions";

export type Server = {
  name: string;
  panel: string;
  identifier: string;
  token?: string;
  address?: string;
  plan?: string;
  renewal?: string;
  version?: string;
  sftp?: string;
  source?: "env" | "connected";
};

type ConnectedRow = {
  id: string;
  name: string;
  panel: string;
  identifier: string;
  token: string | null;
  address: string | null;
  plan: string | null;
  renewal: string | null;
  version: string | null;
  sftp: string | null;
};

export function validatePanelUrl(raw: string): string {
  const panel = new URL(raw.trim());
  if (panel.protocol !== "https:" || panel.username || panel.password) {
    throw Error("Invalid hosting configuration");
  }
  return panel.origin;
}

export function slugifyServerId(raw: string): string {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  if (!/^[a-z0-9-]+$/.test(slug)) throw Error("Invalid server ID");
  return slug;
}

export function inventory(): Record<string, Server> {
  const records = JSON.parse(process.env.PTERO_SERVERS_JSON || "{}");
  for (const [id, item] of Object.entries(records) as [string, Server][]) {
    const panel = new URL(item.panel);
    if (
      !/^[a-z0-9-]+$/.test(id) ||
      panel.protocol !== "https:" ||
      panel.username ||
      panel.password ||
      !/^[a-zA-Z0-9-]+$/.test(item.identifier) ||
      !item.name
    ) {
      throw Error("Invalid hosting configuration");
    }
  }
  return records;
}

function rowToServer(row: ConnectedRow): Server | null {
  if (
    typeof row.id !== "string" ||
    !/^[a-z0-9-]+$/.test(row.id) ||
    typeof row.panel !== "string" ||
    typeof row.identifier !== "string" ||
    !/^[a-zA-Z0-9-]+$/.test(row.identifier) ||
    typeof row.name !== "string" ||
    !row.name
  ) {
    return null;
  }
  try {
    const panel = new URL(row.panel);
    if (panel.protocol !== "https:" || panel.username || panel.password) return null;
  } catch {
    return null;
  }
  return {
    name: row.name,
    panel: row.panel,
    identifier: row.identifier,
    token: row.token || undefined,
    address: row.address || undefined,
    plan: row.plan || undefined,
    renewal: row.renewal || undefined,
    version: row.version || undefined,
    sftp: row.sftp || undefined,
    source: "connected",
  };
}

type CachedAccess = {
  server: Server;
  role: Role;
  expiresAt: number;
};

const accessCache = new Map<string, CachedAccess>();
const ACCESS_CACHE_TTL_MS = 120000;
const ACCESS_COOKIE_TTL_MS = 300000;

function cookieKey(): Buffer {
  const seed =
    process.env.PTERO_COOKIE_SECRET ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "ptero-fly-ephemeral-key";
  return createHash("sha256").update(seed).digest();
}

export function accessCookieName(serverId: string) {
  return `ptero_fast_${serverId}`;
}

export function sealAccessCookie(userId: string, serverId: string, server: Server, role: Role): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cookieKey(), iv);
  const payload = JSON.stringify({
    u: userId,
    s: serverId,
    server,
    role,
    exp: Date.now() + ACCESS_COOKIE_TTL_MS,
  });
  const enc = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${enc.toString("base64url")}`;
}

async function readAccessCookie(userId: string, serverId: string): Promise<CachedAccess | null> {
  if (process.env.VITEST) return null;
  try {
    const store = await cookies();
    const raw = store.get(accessCookieName(serverId))?.value;
    if (!raw) return null;
    const parts = raw.split(".");
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, encB64] = parts;
    const decipher = createDecipheriv("aes-256-gcm", cookieKey(), Buffer.from(ivB64, "base64url"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    const json = Buffer.concat([decipher.update(Buffer.from(encB64, "base64url")), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(json) as { u?: string; s?: string; server?: Server; role?: Role; exp?: number };
    if (
      parsed.u !== userId ||
      parsed.s !== serverId ||
      !parsed.server ||
      !parsed.role ||
      !parsed.exp ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return { server: parsed.server, role: parsed.role, expiresAt: parsed.exp };
  } catch {
    return null;
  }
}

export function invalidateServerCache(userId: string, serverId?: string) {
  if (serverId) {
    accessCache.delete(`${userId}:${serverId}`);
    return;
  }
  const prefix = `${userId}:`;
  for (const key of accessCache.keys()) {
    if (key.startsWith(prefix)) accessCache.delete(key);
  }
}

async function resolveUser(db: Awaited<ReturnType<typeof createClient>>): Promise<{ id: string; email?: string } | null> {
  if (typeof db.auth.getClaims === "function") {
    try {
      const { data, error } = await db.auth.getClaims();
      const claims = data?.claims;
      if (!error && claims && typeof claims.sub === "string" && claims.sub) {
        return {
          id: claims.sub,
          email: typeof claims.email === "string" ? claims.email : undefined,
        };
      }
    } catch {
      // Fallback to getUser below
    }
  }
  const { data: { user } } = await db.auth.getUser();
  return user ? { id: user.id, email: user.email } : null;
}

export async function memberships() {
  const db = await createClient();
  const user = await resolveUser(db);
  if (!user) return { user: null, rows: [] };
  const { data, error } = await db.from("server_members").select("server_id,role").eq("user_id", user.id);
  if (error) throw Error("Membership service unavailable");
  return { user, rows: data as { server_id: string; role: Role }[] };
}

export async function loadWorkspace() {
  const db = await createClient();
  const user = await resolveUser(db);
  if (!user) return { user: null, servers: {} as Record<string, Server>, rows: [] as { server_id: string; role: Role }[] };

  const [membersRes, connectedRes] = await Promise.all([
    db.from("server_members").select("server_id,role").eq("user_id", user.id),
    db
      .from("connected_servers")
      .select("id,name,panel,identifier,token,address,plan,renewal,version,sftp")
      .eq("user_id", user.id),
  ]);

  if (membersRes.error) throw Error("Membership service unavailable");

  const servers: Record<string, Server> = { ...inventory() };
  const rows: { server_id: string; role: Role }[] = [...(membersRes.data as { server_id: string; role: Role }[])];

  if (!connectedRes.error && Array.isArray(connectedRes.data)) {
    for (const raw of connectedRes.data as ConnectedRow[]) {
      const server = rowToServer(raw);
      if (!server) continue;
      if (!Object.hasOwn(servers, raw.id)) {
        servers[raw.id] = server;
      }
      if (!rows.some((r) => r.server_id === raw.id)) {
        rows.push({ server_id: raw.id, role: "owner" });
      }
    }
  }

  // Prime warm-instance access cache so immediate API calls skip DB round-trips
  if (!process.env.VITEST) {
    const expiresAt = Date.now() + ACCESS_CACHE_TTL_MS;
    for (const row of rows) {
      if (Object.hasOwn(servers, row.server_id)) {
        accessCache.set(`${user.id}:${row.server_id}`, {
          server: servers[row.server_id],
          role: row.role,
          expiresAt,
        });
      }
    }
  }

  return { user, servers, rows };
}

export async function access(id: string, required: Permission) {
  const db = await createClient();
  const user = await resolveUser(db);
  if (!user) throw Error("Access denied");

  const cacheKey = `${user.id}:${id}`;
  if (!process.env.VITEST) {
    const cached = accessCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      if (!rolePermissions[cached.role]?.includes(required)) throw Error("Access denied");
      return { server: cached.server, role: cached.role, userId: user.id };
    }
    const cookieHit = await readAccessCookie(user.id, id);
    if (cookieHit) {
      accessCache.set(cacheKey, cookieHit);
      if (!rolePermissions[cookieHit.role]?.includes(required)) throw Error("Access denied");
      return { server: cookieHit.server, role: cookieHit.role, userId: user.id };
    }
  }

  const [membersRes, connectedRes] = await Promise.all([
    db.from("server_members").select("server_id,role").eq("user_id", user.id),
    db
      .from("connected_servers")
      .select("id,name,panel,identifier,token,address,plan,renewal,version,sftp")
      .eq("user_id", user.id),
  ]);

  if (membersRes.error) throw Error("Membership service unavailable");

  const rows = (membersRes.data || []) as { server_id: string; role: Role }[];
  const member = rows.find((row) => row.server_id === id);
  const servers = inventory();

  if (member && Object.hasOwn(servers, id)) {
    if (!rolePermissions[member.role]?.includes(required)) throw Error("Access denied");
    if (!process.env.VITEST) {
      accessCache.set(cacheKey, {
        server: servers[id],
        role: member.role,
        expiresAt: Date.now() + ACCESS_CACHE_TTL_MS,
      });
    }
    return { server: servers[id], role: member.role, userId: user.id };
  }

  if (member && !rolePermissions[member.role]?.includes(required)) {
    throw Error("Access denied");
  }

  if (!connectedRes.error && Array.isArray(connectedRes.data)) {
    const match = (connectedRes.data as ConnectedRow[]).find((r) => r.id === id);
    const server = match ? rowToServer(match) : null;
    if (server) {
      const role: Role = member?.role || "owner";
      if (!rolePermissions[role]?.includes(required)) throw Error("Access denied");
      if (!process.env.VITEST) {
        accessCache.set(cacheKey, {
          server,
          role,
          expiresAt: Date.now() + ACCESS_CACHE_TTL_MS,
        });
      }
      return { server, role, userId: user.id };
    }
  }

  throw Error(member ? "Server unavailable" : "Access denied");
}

export async function clientApi(server: Server, path: string, body?: object) {
  return clientApiRequest(server, body ? "POST" : "GET", path, body);
}

export async function clientApiRequest(
  server: Server,
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: object | string,
  contentType = "application/json",
  timeoutMs = 8000
) {
  if (!server.token) throw Error("Provider API unavailable");
  const url = new URL("/api/client/servers/" + server.identifier + path, server.panel);
  const response = await fetch(url, {
    method,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      Authorization: "Bearer " + server.token,
      Accept: "Application/vnd.pterodactyl.v1+json, application/json",
      ...(body !== undefined ? { "Content-Type": contentType } : {}),
    },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw Error(errText || "Provider request failed");
  }
  if (response.status === 204) return null;
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

type PteroServerEntry = {
  attributes?: {
    identifier?: string;
    name?: string;
    sftp_details?: { ip?: string; port?: number };
    relationships?: {
      allocations?: {
        data?: Array<{ attributes: { ip: string; ip_alias?: string | null; port: number; is_default: boolean } }>;
      };
    };
  };
};

export type DiscoveredServer = {
  id: string;
  name: string;
  panel: string;
  identifier: string;
  token: string;
  address: string | null;
  sftp: string | null;
};

export async function discoverPterodactylServers(rawPanel: string, rawToken: string): Promise<DiscoveredServer[]> {
  const panel = validatePanelUrl(rawPanel);
  const token = rawToken.trim();
  if (!token) throw Error("API key required");

  const listUrl = new URL("/api/client?per_page=50", panel);
  const response = await fetch(listUrl, {
    method: "GET",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: "Bearer " + token,
      Accept: "Application/vnd.pterodactyl.v1+json, application/json",
    },
  });
  if (!response.ok) throw Error("Provider authentication failed");

  const payload = (await response.json()) as { data?: PteroServerEntry[] };
  const entries = Array.isArray(payload?.data) ? payload.data : [];
  if (entries.length === 0) throw Error("No servers found for this API key");

  const resolved = await Promise.all(
    entries.map(async (entry): Promise<DiscoveredServer | null> => {
      const attrs = entry.attributes;
      const identifier = attrs?.identifier?.trim();
      if (!identifier || !/^[a-zA-Z0-9-]+$/.test(identifier)) return null;

      let name = attrs?.name?.trim() || `Minecraft (${identifier})`;
      let sftp =
        attrs?.sftp_details?.ip && attrs?.sftp_details?.port
          ? `${attrs.sftp_details.ip}:${attrs.sftp_details.port}`
          : null;
      let allocs = attrs?.relationships?.allocations?.data;

      if (!allocs || allocs.length === 0) {
        const detail = (await clientApi({ name, panel, identifier, token }, "").catch(() => null)) as PteroServerEntry | null;
        if (detail?.attributes?.name) name = detail.attributes.name.trim();
        if (!sftp && detail?.attributes?.sftp_details?.ip && detail?.attributes?.sftp_details?.port) {
          sftp = `${detail.attributes.sftp_details.ip}:${detail.attributes.sftp_details.port}`;
        }
        allocs = detail?.attributes?.relationships?.allocations?.data;
      }

      let address: string | null = null;
      if (Array.isArray(allocs) && allocs.length > 0) {
        const primary = allocs.find((a) => a.attributes.is_default) || allocs[0];
        const host = primary.attributes.ip_alias || primary.attributes.ip;
        address = `${host}:${primary.attributes.port}`;
      }

      return {
        id: slugifyServerId(identifier),
        name: name.slice(0, 80),
        panel,
        identifier,
        token,
        address,
        sftp,
      };
    })
  );

  const discovered = resolved.filter((s): s is DiscoveredServer => s !== null);
  if (discovered.length === 0) throw Error("No valid servers found");
  return discovered;
}

export async function timedClientGet(server: Server, path: string) {
  const startedAt = Date.now();
  const data = await clientApi(server, path).catch(() => null);
  return {
    data,
    latencyMs: data ? Math.max(1, Date.now() - startedAt) : null,
  };
}

export async function clientApiText(server: Server, path: string): Promise<string | null> {
  if (!server.token) return null;
  const url = new URL("/api/client/servers/" + server.identifier + path, server.panel);
  const response = await fetch(url, {
    method: "GET",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: "Bearer " + server.token,
      Accept: "text/plain, application/json",
    },
  });
  if (!response.ok) return null;
  return response.text();
}

export async function readLatestConsoleLogs(server: Server, maxLines = 120): Promise<string[] | null> {
  const raw = await clientApiText(server, "/files/contents?file=%2Flogs%2Flatest.log").catch(() => null);
  if (!raw) return null;
  const lines = raw.replace(/\r\n/g, "\n").split("\n").filter((line) => line.length > 0);
  return lines.slice(-maxLines);
}
