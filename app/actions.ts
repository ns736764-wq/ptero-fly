"use server";
import { cookies, headers } from "next/headers";
import { encryptToken } from "@/lib/token-storage";
import { redirect } from "next/navigation";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { access, accessCookieName, clientApi, discoverPterodactylServers, invalidateServerCache, requireVerifiedMfaUser } from "@/lib/hosting";
import { recordAuditEvent } from "@/lib/audit";
import type { Permission } from "@/lib/permissions";

async function requestOrigin(): Promise<string> {
  const h = await headers();
  const host = (h.get("x-forwarded-host") || h.get("host") || "").split(",")[0].trim();
  const proto = (h.get("x-forwarded-proto") || "https").split(",")[0].trim() === "http" ? "http" : "https";
  if (/^[a-zA-Z0-9.-]+(:\d+)?$/.test(host)) {
    return `${proto}://${host}`;
  }
  return process.env.NEXT_PUBLIC_SITE_URL || "https://sky-panel-ptreodactyl.vercel.app";
}

export async function login(form: FormData) {
  const db = await createClient();
  const { error } = await db.auth.signInWithPassword({
    email: String(form.get("email") || "").trim(),
    password: String(form.get("password") || ""),
  });
  redirect(error ? "/?message=signin" : "/");
}

export async function signup(form: FormData) {
  const email = String(form.get("email") || "").trim();
  const password = String(form.get("password") || "");
  const confirmPassword = String(form.get("confirmPassword") || "");
  if (!email || !email.includes("@") || password.length < 8 || password !== confirmPassword) {
    redirect("/?mode=signup&message=signup_failed");
  }
  const db = await createClient();
  const origin = await requestOrigin();
  const { data, error } = await db.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${origin}/auth/confirm`,
    },
  });
  if (error) {
    redirect("/?mode=signup&message=signup_failed");
  }
  if (!data.session) {
    redirect("/?message=signup_check_email");
  }
  redirect("/");
}

export async function logout() {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (user) invalidateServerCache(user.id);
  const store = await cookies();
  for (const { name } of store.getAll()) {
    if (name.startsWith("ptero_fast_")) store.delete(name);
  }
  await db.auth.signOut();
  redirect("/");
}

const actions: Record<string, Permission> = {
  start: "power.start",
  stop: "power.stop",
  restart: "power.restart",
  command: "console.send",
  backup: "backups.create",
  member: "users.manage",
};

const allowedReturnTabs = new Set(["home", "terminal", "status", "backups", "users"]);

export async function operate(form: FormData) {
  const id = String(form.get("id"));
  const action = String(form.get("action"));
  const rawTab = String(form.get("returnTab") || "terminal");
  const returnTab = allowedReturnTabs.has(rawTab) ? rawTab : "terminal";
  let success = false;
  let actorId: string | null = null;
  try {
    if (!Object.hasOwn(actions, action)) throw Error();
    const { server, userId } = await access(id, actions[action], { fresh: true });
    actorId = userId;
    if (action === "member") {
      const db = await createClient();
      const { error } = await db.rpc("set_server_member", {
        s: id,
        target: String(form.get("target")),
        new_role: String(form.get("role")),
      });
      if (error) throw error;
      invalidateServerCache(String(form.get("target")), id);
    } else if (action === "command") {
      const command = String(form.get("command") || "").trim();
      if (!command || command.length > 512 || /[\r\n]/.test(command)) throw Error();
      await clientApi(server, "/command", { command });
    } else if (action === "backup") {
      await clientApi(server, "/backups", { name: "Manual backup" });
    } else {
      await clientApi(server, "/power", { signal: action });
    }
    success = true;
    recordAuditEvent({ actorId, serverId: id, operation: `action:${action}`, outcome: "success" });
  } catch {
    recordAuditEvent({ actorId, serverId: id, operation: `action:${action}`, outcome: actorId ? "error" : "denied" });
  }
  redirect(
    "/?server=" +
      encodeURIComponent(id) +
      "&tab=" +
      encodeURIComponent(returnTab) +
      "&message=" +
      (success ? "accepted" : "failed")
  );
}

export async function connectServer(form: FormData) {
  const db = await createClient();
  let user;
  try {
    user = await requireVerifiedMfaUser(db);
  } catch (err) {
    const msg = err instanceof Error && err.message === "MFA verification required" ? "mfa_required" : "signin";
    recordAuditEvent({ actorId: null, serverId: null, operation: "connectServer", outcome: "denied" });
    redirect(`/?message=${msg}`);
  }

  let targetId = "";
  let totalCount = 0;
  try {
    const panel = String(form.get("panel") || "");
    const token = String(form.get("token") || "");
    const servers = await discoverPterodactylServers(panel, token);
    totalCount = servers.length;
    targetId = servers[0].id;

    const writeDb = (typeof createServiceClient === "function" ? createServiceClient() : null) ?? db;
    const { error } = await writeDb.from("connected_servers").upsert(
      servers.map((s) => ({
        id: s.id,
        user_id: user.id,
        name: s.name,
        panel: s.panel,
        identifier: s.identifier,
        token: encryptToken(s.token, { userId: user.id, id: s.id, panel: s.panel, identifier: s.identifier }),
        address: s.address,
        sftp: s.sftp,
      })),
      { onConflict: "user_id,id" }
    );
    if (error) throw error;
    invalidateServerCache(user.id);
    recordAuditEvent({ actorId: user.id, serverId: targetId, operation: "connectServer", outcome: "success" });
  } catch (err) {
    console.error("connectServer failed:", err instanceof Error ? err.message : "unknown error");
    recordAuditEvent({ actorId: user.id, serverId: targetId || null, operation: "connectServer", outcome: "error" });
    redirect("/?tab=add&message=connect_failed");
  }

  const nextTab = totalCount > 1 ? "home" : "terminal";
  redirect("/?server=" + encodeURIComponent(targetId) + "&tab=" + nextTab + "&message=connected");
}

export async function disconnectServer(form: FormData) {
  const db = await createClient();
  let user;
  try {
    user = await requireVerifiedMfaUser(db);
  } catch (err) {
    const msg = err instanceof Error && err.message === "MFA verification required" ? "mfa_required" : "signin";
    recordAuditEvent({ actorId: null, serverId: null, operation: "disconnectServer", outcome: "denied" });
    redirect(`/?message=${msg}`);
  }

  const id = String(form.get("id") || "").trim();
  const writeDb = (typeof createServiceClient === "function" ? createServiceClient() : null) ?? db;
  const { error } = await writeDb.from("connected_servers").delete().eq("user_id", user.id).eq("id", id);
  (await cookies()).delete(accessCookieName(id));
  invalidateServerCache(user.id, id);
  recordAuditEvent({
    actorId: user.id,
    serverId: id || null,
    operation: "disconnectServer",
    outcome: error ? "error" : "success",
  });
  redirect(error ? `/?server=${encodeURIComponent(id)}&tab=settings&message=failed` : "/?tab=home&message=disconnected");
}
