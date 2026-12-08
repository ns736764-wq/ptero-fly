import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { panelFetch, validatePanelUrl, validateRemoteHttpsUrl } from "./panel-network";
import { decryptToken } from "./token-storage";
import { cookies } from "next/headers";
import { createClient, createServiceClient } from "./supabase/server";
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

export { validatePanelUrl, validateRemoteHttpsUrl };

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
    validatePanelUrl(item.panel);
    if (
      !/^[a-z0-9-]+$/.test(id) ||
      !/^[a-zA-Z0-9-]+$/.test(item.identifier) ||
      !item.name
    ) {
      throw Error("Invalid hosting configuration");
    }
  }
  return records;
}

function rowToServer(row: ConnectedRow, userId: string): Server | null {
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
  let token;
  try {
    const panel = validatePanelUrl(row.panel);
    token = row.token ? decryptToken(row.token, { userId, id: row.id, panel, identifier: row.identifier }) : undefined;
  } catch {
    return null;
  }
  return {
    name: row.name,
    panel: row.panel,
    identifier: row.identifier,
    token,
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

function cookieKey(): Buffer | null {
  const secret = process.env.PTERO_COOKIE_SECRET;
  if (!secret || secret.trim().length < 32) return null;
  return createHash("sha256").update("access-cookie-v2\0").update(secret).digest();
}

export function accessCookieName(serverId: string) {
  return "ptero_fast_" + serverId;
}

// A cold instance can recover inventory credentials locally. Connected-server
// credentials stay in Supabase and the server-side access cache.
export function sealAccessCookie(userId: string, serverId: string, server: Server, role: Role): string | null {
  const key = cookieKey();
  if (!key || server.source === "connected") return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const payload = JSON.stringify({ userId, serverId, role, expiresAt: Date.now() + ACCESS_COOKIE_TTL_MS });
  const data = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((part) => part.toString("base64url")).join(".");
}

async function readAccessCookie(userId: string, serverId: string): Promise<CachedAccess | null> {
  const key = cookieKey();
  if (!key) return null;
  try {
    const raw = (await cookies()).get(accessCookieName(serverId))?.value;
    if (!raw) return null;
    const parts = raw.split(".");
    if (parts.length !== 3) return null;
    const [iv, tag, data] = parts.map((part) => Buffer.from(part, "base64url"));
    const decipher = createDecipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
    decipher.setAuthTag(tag);
    const payload = JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8"));
    if (payload.userId !== userId || payload.serverId !== serverId ||
        !Object.hasOwn(rolePermissions, payload.role) || !(payload.expiresAt > Date.now())) return null;
    const servers = inventory();
    if (!Object.hasOwn(servers, serverId)) return null;
    return { server: servers[serverId], role: payload.role, expiresAt: payload.expiresAt };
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

type VerifiedUser = {
  id: string;
  email?: string;
  factors?: Array<{ status?: string }>;
};

async function resolveVerifiedUser(db: Awaited<ReturnType<typeof createClient>>): Promise<VerifiedUser | null> {
  const { data, error } = await db.auth.getUser();
  const user = data?.user;
  if (error || !user || typeof user.id !== "string" || !user.id) {
    return null;
  }
  return {
    id: user.id,
    email: typeof user.email === "string" ? user.email : undefined,
    factors: Array.isArray((user as { factors?: unknown }).factors)
      ? ((user as { factors: Array<{ status?: string }> }).factors)
      : undefined,
  };
}

async function verifyMfaAssurance(
  db: Awaited<ReturnType<typeof createClient>>,
  user: VerifiedUser
): Promise<"ok" | "mfa_required" | "error"> {
  let hasVerifiedFactor: boolean;

  if (Array.isArray(user.factors)) {
    hasVerifiedFactor = user.factors.some((f) => f?.status === "verified");
  } else if (db.auth.mfa && typeof db.auth.mfa.listFactors === "function") {
    try {
      const { data, error } = await db.auth.mfa.listFactors();
      if (error || !data) return "error";
      const allFactors = [...(data.all || []), ...(data.totp || []), ...(data.phone || [])];
      hasVerifiedFactor = allFactors.some((f) => f?.status === "verified");
    } catch {
      return "error";
    }
  } else {
    return "error";
  }

  if (!hasVerifiedFactor) {
    return "ok";
  }

  if (typeof db.auth.getClaims === "function") {
    try {
      const { data, error } = await db.auth.getClaims();
      const claims = data?.claims as { aal?: unknown } | undefined;
      if (error || !claims) return "error";
      return claims.aal === "aal2" ? "ok" : "mfa_required";
    } catch {
      return "error";
    }
  }

  return "error";
}

export async function requireVerifiedMfaUser(
  existingDb?: Awaited<ReturnType<typeof createClient>>
): Promise<VerifiedUser> {
  const db = existingDb ?? (await createClient());
  const user = await resolveVerifiedUser(db);
  if (!user) throw Error("Not authenticated");
  const assurance = await verifyMfaAssurance(db, user);
  if (assurance !== "ok") throw Error("MFA verification required");
  return user;
}

export async function memberships() {
  const db = await createClient();
  const user = await resolveVerifiedUser(db);
  if (!user) return { user: null, rows: [] };
  if ((await verifyMfaAssurance(db, user)) !== "ok") {
    return { user: { id: user.id, email: user.email }, rows: [] };
  }
  const { data, error } = await db.from("server_members").select("server_id,role").eq("user_id", user.id);
  if (error) throw Error("Membership service unavailable");
  return { user: { id: user.id, email: user.email }, rows: data as { server_id: string; role: Role }[] };
}

export async function loadWorkspace() {
  const db = await createClient();
  const user = await resolveVerifiedUser(db);
  if (!user) {
    return { user: null, mfaRequired: false, servers: {} as Record<string, Server>, rows: [] as { server_id: string; role: Role }[] };
  }
  const assurance = await verifyMfaAssurance(db, user);
  if (assurance === "mfa_required") {
    return { user: { id: user.id, email: user.email }, mfaRequired: true, servers: {} as Record<string, Server>, rows: [] as { server_id: string; role: Role }[] };
  }
  if (assurance !== "ok") {
    throw Error("Authentication assurance unavailable");
  }

  const connectedDb = (typeof createServiceClient === "function" ? createServiceClient() : null) ?? db;
  const [membersRes, connectedRes] = await Promise.all([
    db.from("server_members").select("server_id,role").eq("user_id", user.id),
    connectedDb
      .from("connected_servers")
      .select("id,name,panel,identifier,token,address,plan,renewal,version,sftp")
      .eq("user_id", user.id),
  ]);

  if (membersRes.error) throw Error("Membership service unavailable");

  const servers: Record<string, Server> = { ...inventory() };
  const rows: { server_id: string; role: Role }[] = [...(membersRes.data as { server_id: string; role: Role }[])];

  if (!connectedRes.error && Array.isArray(connectedRes.data)) {
    for (const raw of connectedRes.data as ConnectedRow[]) {
      const server = rowToServer(raw, user.id);
      if (!server) continue;
      const hasMembership = rows.some((row) => row.server_id === raw.id);
      if (!Object.hasOwn(servers, raw.id) || !hasMembership) {
        servers[raw.id] = server;
      }
      if (!hasMembership) {
        rows.push({ server_id: raw.id, role: "owner" });
      }
    }
  }

  // Prime warm-instance access cache so immediate API calls skip DB round-trips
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

  return { user: { id: user.id, email: user.email }, mfaRequired: false, servers, rows };
}

export async function access(id: string, required: Permission, { fresh = false } = {}) {
  const db = await createClient();
  const user = await resolveVerifiedUser(db);
  if (!user) throw Error("Access denied");
  if ((await verifyMfaAssurance(db, user)) !== "ok") throw Error("Access denied");

  const cacheKey = `${user.id}:${id}`;
  if (!fresh) {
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

  const connectedDb = (typeof createServiceClient === "function" ? createServiceClient() : null) ?? db;
  const [membersRes, connectedRes] = await Promise.all([
    db.from("server_members").select("server_id,role").eq("user_id", user.id),
    connectedDb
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
    accessCache.set(cacheKey, {
      server: servers[id],
      role: member.role,
      expiresAt: Date.now() + ACCESS_CACHE_TTL_MS,
    });
    return { server: servers[id], role: member.role, userId: user.id };
  }

  if (member && !rolePermissions[member.role]?.includes(required)) {
    throw Error("Access denied");
  }

  if (!connectedRes.error && Array.isArray(connectedRes.data)) {
    const match = (connectedRes.data as ConnectedRow[]).find((r) => r.id === id);
    const server = match ? rowToServer(match, user.id) : null;
    if (server) {
      const role: Role = member?.role || "owner";
      if (!rolePermissions[role]?.includes(required)) throw Error("Access denied");
      accessCache.set(cacheKey, {
        server,
        role,
        expiresAt: Date.now() + ACCESS_CACHE_TTL_MS,
      });
      return { server, role, userId: user.id };
    }
  }

  throw Error(member ? "Server unavailable" : "Access denied");
}

async function sendPanelApiRequest(
  server: Server,
  fullPath: string,
  method: "GET" | "POST" | "PUT" | "DELETE",
  body?: object | string,
  contentType = "application/json",
  timeoutMs = 8000
) {
  if (!server.token) throw Error("Provider API unavailable");
  const url = new URL(fullPath, server.panel);
  const response = await panelFetch(url, {
    method,
    cache: "no-store",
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
  return sendPanelApiRequest(
    server,
    "/api/client/servers/" + server.identifier + path,
    method,
    body,
    contentType,
    timeoutMs
  );
}

export async function clientAccountApiRequest(
  server: Server,
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: object,
  timeoutMs = 8000
) {
  return sendPanelApiRequest(server, "/api/client" + path, method, body, "application/json", timeoutMs);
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
  const response = await panelFetch(listUrl, {
    method: "GET",
    cache: "no-store",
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
  const response = await panelFetch(url, {
    method: "GET",
    cache: "no-store",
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
