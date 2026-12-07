import { describe, expect, it } from "vitest";
import { hasPermission, rolePermissions } from "./permissions";

describe("role permissions", () => {
  it("keeps viewers read-only", () => {
    expect(hasPermission(rolePermissions.viewer, "console.view")).toBe(true);
    expect(hasPermission(rolePermissions.viewer, "console.send")).toBe(false);
    expect(hasPermission(rolePermissions.viewer, "power.stop")).toBe(false);
  });

  it("does not let operators stop the server or edit files", () => {
    expect(hasPermission(rolePermissions.operator, "power.restart")).toBe(true);
    expect(hasPermission(rolePermissions.operator, "power.stop")).toBe(false);
    expect(hasPermission(rolePermissions.operator, "files.edit")).toBe(false);
  });

  it("grants owners every declared permission", () => {
    expect(rolePermissions.owner).toHaveLength(11);
  });
});
