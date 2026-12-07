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
  subusers: "users.manage",
  permissions: "users.manage",
  startup: "users.manage",
  account: "users.manage",
  twoFactorSetup: "users.manage",
};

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
    const { server, role, userId } = await access(id, required, { fresh: view === "bootstrap" || required === "users.manage" });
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
        permissions.includes("users.manage") ? clientApi(server, "/databases?include=password") : null,
      ]);

      const metaTimed = metaRes.status === "fulfilled" ? metaRes.value : null;
      const usageTimed = usageRes.status === "fulfilled" ? usageRes.value : null;
      const res = NextResponse.json({
        meta: metaTimed?.data ?? null,
        usage: usageTimed?.data ?? null,
        latencyMs: usageTimed?.latencyMs ?? metaTimed?.latencyMs ?? null,
        logs: logsRes.status === "fulfilled" ? logsRes.value || [] : [],
        files: filesRes.status === "fulfilled" ? filesRes.value?.data || [] : null,
        plugins: pluginsRes.status === "fulfilled" ? pluginsRes.value?.data || [] : null,
        backups: backupsRes.status === "fulfilled" ? backupsRes.value?.data || [] : null,
        startup: startupRes.status === "fulfilled" ? startupRes.value || null : null,
        schedules: schedulesRes.status === "fulfilled" ? schedulesRes.value?.data || [] : null,
        activity: activityRes.status === "fulfilled" ? activityRes.value?.data || null : null,
        subusers: subusersRes.status === "fulfilled" ? subusersRes.value?.data || null : null,
        databases: databasesRes.status === "fulfilled" ? databasesRes.value?.data || null : null,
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
        meta: metaTimed.data,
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
      const data = await clientApi(server, "/databases?include=password");
      return NextResponse.json({ databases: data?.data || null });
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
      return NextResponse.json({ items: data?.data || null, pagination: data?.meta?.pagination || null });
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

  try {
    const body = (await request.json()) as Record<string, unknown>;
    const op = String(body.op || "");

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
      deleteBackup: "backups.create",
      restoreBackup: "backups.create",
      toggleBackupLock: "backups.create",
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

    const { server } = await access(id, required, { fresh: true });
    if (!server.token) {
      return NextResponse.json({ error: "Provider API unavailable" }, { status: 400 });
    }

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
      default:
        return NextResponse.json({ error: "Unsupported operation" }, { status: 400 });
    }
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : "Operation failed";
    const status = err instanceof InvalidPath ? 400 : rawMsg === "Access denied" ? 403 : 500;
    return NextResponse.json({ error: readablePanelError(err, "Operation failed") }, { status });
  }
}
