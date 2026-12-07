import "server-only";
import { createClient } from "./supabase/server";
import { rolePermissions, type Role, type Permission } from "./permissions";

export type Server = {
  name: string; panel: string; identifier: string; token?: string;
  address?: string; plan?: string; renewal?: string; version?: string; sftp?: string;
};

export function inventory(): Record<string, Server> {
  const records = JSON.parse(process.env.PTERO_SERVERS_JSON || "{}");
  for (const [id, item] of Object.entries(records) as [string, Server][]) {
    const panel = new URL(item.panel);
    if (!/^[a-z0-9-]+$/.test(id) || panel.protocol !== "https:" || panel.username || panel.password ||
        !/^[a-zA-Z0-9-]+$/.test(item.identifier) || !item.name) throw Error("Invalid hosting configuration");
  }
  return records;
}

export async function memberships() {
  const db = await createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { user: null, rows: [] };
  const { data, error } = await db.from("server_members").select("server_id,role").eq("user_id", user.id);
  if (error) throw Error("Membership service unavailable");
  return { user, rows: data as {server_id: string; role: Role}[] };
}

export async function access(id: string, required: Permission) {
  const { rows } = await memberships();
  const member = rows.find(row => row.server_id === id);
  if (!member || !rolePermissions[member.role]?.includes(required)) throw Error("Access denied");
  const servers = inventory();
  if (!Object.hasOwn(servers, id)) throw Error("Server unavailable");
  return {server: servers[id], role: member.role};
}

export async function clientApi(server: Server, path: string, body?: object) {
  if (!server.token) throw Error("Provider API unavailable");
  const url = new URL("/api/client/servers/" + server.identifier + path, server.panel);
  const response = await fetch(url, {
    method: body ? "POST" : "GET", cache: "no-store", redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: { Authorization: "Bearer " + server.token, Accept: "application/json", "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!response.ok) throw Error("Provider request failed");
  return response.status === 204 ? null : response.json();
}
