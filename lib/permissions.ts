export const permissions = [
  "server.view", "console.view", "console.send", "power.start", "power.restart", "power.stop",
  "files.view", "files.edit", "backups.view", "backups.create", "backups.delete", "backups.restore", "backups.lock", "users.manage",
] as const;

export type Permission = (typeof permissions)[number];
export type Role = "owner" | "operator" | "viewer";

export const rolePermissions: Record<Role, Permission[]> = {
  owner: [...permissions],
  operator: ["server.view", "console.view", "console.send", "power.start", "power.restart", "files.view", "backups.view", "backups.create"],
  viewer: ["server.view", "console.view", "files.view", "backups.view"],
};

export function hasPermission(userPermissions: readonly string[], required: Permission) {
  return userPermissions.includes(required);
}
