import { NextResponse } from "next/server";
import {
  access,
  accessCookieName,
  clientApi,
  clientApiRequest,
  clientApiText,
  readLatestConsoleLogs,
  sealAccessCookie,
  timedClientGet,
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
  plugins: "files.view",
  backups: "backups.view",
  backupDownload: "backups.view",
  subusers: "users.manage",
  startup: "users.manage",
};

function safePath(raw: unknown): string {
  const value = String(raw || "/").trim();
  if (!value.startsWith("/") || value.split("/").includes("..") || value.includes("\\") || value.includes("\0")) {
    throw new InvalidPath("Invalid path");
  }
  return value;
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
      ] = await Promise.allSettled([
        timedClientGet(server, ""),
        timedClientGet(server, "/resources"),
        permissions.includes("console.view") ? readLatestConsoleLogs(server, 120) : null,
        permissions.includes("files.view") ? clientApi(server, "/files/list?directory=%2F") : null,
        permissions.includes("files.view") ? clientApi(server, "/files/list?directory=%2Fplugins") : null,
        permissions.includes("backups.view") ? clientApi(server, "/backups") : null,
        permissions.includes("users.manage") ? clientApi(server, "/startup") : null,
        clientApi(server, "/schedules"),
        clientApi(server, "/activity"),
        permissions.includes("users.manage") ? clientApi(server, "/users") : null,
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
      return NextResponse.json({ file, content });
    }

    if (view === "plugins") {
      const data = await clientApi(server, "/files/list?directory=%2Fplugins");
      return NextResponse.json({ items: data?.data || [] });
    }

    if (view === "backups") {
      const data = await clientApi(server, "/backups");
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
      const data = await clientApi(server, "/activity");
      return NextResponse.json({ items: data?.data || null });
    }

    if (view === "subusers") {
      const data = await clientApi(server, "/users");
      return NextResponse.json({ subusers: data?.data || null });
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
    const message = err instanceof Error ? err.message : "Request failed";
    return NextResponse.json({ error: message }, { status: err instanceof InvalidPath ? 400 : message === "Access denied" ? 403 : 500 });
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
      installPlugin: "files.edit",
      createBackup: "backups.create",
      deleteBackup: "backups.create",
      updateVariable: "users.manage",
      renameServer: "users.manage",
      setDockerImage: "users.manage",
      reinstallServer: "users.manage",
      createSubuser: "users.manage",
      updateSubuser: "users.manage",
      deleteSubuser: "users.manage",
      createAllocation: "users.manage",
      setPrimaryAllocation: "users.manage",
      deleteAllocation: "users.manage",
      createSchedule: "users.manage",
      executeSchedule: "users.manage",
      deleteSchedule: "users.manage",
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
        const data = await clientApiRequest(server, "POST", "/backups", { name });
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
      default:
        return NextResponse.json({ error: "Unsupported operation" }, { status: 400 });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Operation failed";
    return NextResponse.json({ error: message }, { status: err instanceof InvalidPath ? 400 : message === "Access denied" ? 403 : 500 });
  }
}
