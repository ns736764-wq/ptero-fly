import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const hosting = vi.hoisted(() => ({
  access: vi.fn(), clientApi: vi.fn(), clientApiText: vi.fn(), clientApiRequest: vi.fn(),
  clientAccountApiRequest: vi.fn(), validateRemoteHttpsUrl: vi.fn((u: string) => u),
  timedClientGet: vi.fn(), readLatestConsoleLogs: vi.fn(), sealAccessCookie: vi.fn(),
  accessCookieName: vi.fn(),
}));
vi.mock("@/lib/hosting", () => hosting);
const context = { params: Promise.resolve({ id: "test" }) };
const url = "https://app.example/api/servers/test/panel";

beforeEach(() => {
  vi.resetAllMocks();
  hosting.access.mockResolvedValue({ server: { token: "test" }, role: "viewer", userId: "customer" });
});

it.each([
  ["overview", "server.view"], ["bootstrap", "server.view"], ["schedules", "server.view"], ["scheduleDetails", "server.view"],
  ["activity", "server.view"], ["network", "server.view"], ["logs", "console.view"],
  ["files", "files.view"], ["fileContent", "files.view"], ["plugins", "files.view"],
  ["backups", "backups.view"], ["backupDownload", "backups.view"], ["backupDetails", "backups.view"],
  ["startup", "users.manage"], ["subusers", "users.manage"], ["permissions", "users.manage"],
  ["account", "users.manage"], ["twoFactorSetup", "users.manage"],
])("authorizes %s before retrieving provider data", async (view, permission) => {
  hosting.access.mockRejectedValue(new Error("Access denied"));
  expect((await GET(new Request(url + "?view=" + view), context)).status).toBe(403);
  expect(hosting.access).toHaveBeenCalledWith("test", permission, expect.anything());
  expect(hosting.clientApi).not.toHaveBeenCalled();
});

it("omits management data from viewer bootstrap", async () => {
  hosting.timedClientGet.mockResolvedValue({ data: {}, latencyMs: 1 });
  const response = await GET(new Request(url + "?view=bootstrap"), context);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ startup: null, subusers: null });
  expect(hosting.clientApi.mock.calls.map(([, path]) => path)).not.toContain("/startup");
  expect(hosting.clientApi.mock.calls.map(([, path]) => path)).not.toContain("/users");
  expect(response.headers.get("Set-Cookie")).toBeNull();
});

it.each([".", "..", "a/b", "a\\b", "a\0b"])("rejects invalid entry %j before any mutation", async (name) => {
  for (const body of [
    { op: "renameFile", from: name, to: "ok" },
    { op: "renameFile", from: "ok", to: name },
    { op: "deleteFiles", files: ["ok", name] },
  ]) {
    const response = await POST(new Request(url, { method: "POST", body: JSON.stringify(body) }), context);
    expect(response.status).toBe(400);
    expect(hosting.access).toHaveBeenCalledWith("test", "files.edit", { fresh: true });
    expect(hosting.clientApiRequest).not.toHaveBeenCalled();
  }
});

it.each(["/foo\\bar", "/foo\0bar"])("rejects invalid directory %j", async (dir) => {
  const response = await GET(new Request(url + "?view=files&dir=" + encodeURIComponent(dir)), context);
  expect(response.status).toBe(400);
  expect(hosting.clientApi).not.toHaveBeenCalled();
});

it("aggregates all backup pages and sorts in-progress and newest backups first", async () => {
  hosting.clientApi
    .mockResolvedValueOnce({
      data: [
        { attributes: { uuid: "old-1", name: "Old Manual", created_at: "2026-12-01T10:00:00Z", completed_at: "2026-12-01T10:05:00Z", is_successful: true } },
      ],
      meta: { pagination: { total_pages: 2 } },
    })
    .mockResolvedValueOnce({
      data: [
        { attributes: { uuid: "sched-2", name: "Backup at 2026-12-07 02:00", created_at: "2026-12-07T02:00:00Z", completed_at: "2026-12-07T02:04:00Z", is_successful: true } },
        { attributes: { uuid: "run-3", name: "Live Snap", created_at: "2026-12-07T03:00:00Z", completed_at: null } },
        { attributes: { uuid: "old-1", name: "Duplicate Page Entry", created_at: "2026-12-01T10:00:00Z", completed_at: "2026-12-01T10:05:00Z" } },
      ],
    });

  const response = await GET(new Request(url + "?view=backups"), context);
  expect(response.status).toBe(200);
  const body = (await response.json()) as { items: Array<{ attributes: { uuid: string } }> };
  expect(hosting.clientApi).toHaveBeenCalledWith(expect.anything(), "/backups?per_page=50&page=1");
  expect(hosting.clientApi).toHaveBeenCalledWith(expect.anything(), "/backups?per_page=50&page=2");
  expect(body.items.map((item) => item.attributes.uuid)).toEqual(["run-3", "sched-2", "old-1"]);
});

it("passes ignored files and lock flag when creating a backup", async () => {
  hosting.access.mockResolvedValue({ server: { token: "test" }, role: "operator", userId: "customer" });
  hosting.clientApiRequest.mockResolvedValue({ attributes: { uuid: "new-1" } });

  const response = await POST(
    new Request(url, {
      method: "POST",
      body: JSON.stringify({ op: "createBackup", name: "Nightly", ignored: "cache/", locked: true }),
    }),
    context
  );
  expect(response.status).toBe(200);
  expect(hosting.clientApiRequest).toHaveBeenCalledWith(expect.anything(), "POST", "/backups", {
    name: "Nightly",
    ignored: "cache/",
    is_locked: true,
  });
});

it("validates chmodFiles octal modes and forwards valid payload", async () => {
  hosting.access.mockResolvedValue({ server: { token: "test" }, role: "operator", userId: "customer" });

  const bad = await POST(
    new Request(url, {
      method: "POST",
      body: JSON.stringify({ op: "chmodFiles", root: "/", files: [{ file: "start.sh", mode: "999" }] }),
    }),
    context
  );
  expect(bad.status).toBe(400);
  expect(hosting.clientApiRequest).not.toHaveBeenCalled();

  const good = await POST(
    new Request(url, {
      method: "POST",
      body: JSON.stringify({ op: "chmodFiles", root: "/", files: [{ file: "start.sh", mode: "755" }] }),
    }),
    context
  );
  expect(good.status).toBe(200);
  expect(hosting.clientApiRequest).toHaveBeenCalledWith(expect.anything(), "POST", "/files/chmod", {
    root: "/",
    files: [{ file: "start.sh", mode: "0755" }],
  });
});

it("validates pullFile URLs and supports SSH key add/remove under account ops", async () => {
  hosting.access.mockResolvedValue({ server: { token: "test" }, role: "owner", userId: "customer" });
  hosting.validateRemoteHttpsUrl.mockImplementationOnce(() => {
    throw new Error("Blocked");
  });

  const blocked = await POST(
    new Request(url, {
      method: "POST",
      body: JSON.stringify({ op: "pullFile", directory: "/", url: "http://127.0.0.1/bad.zip" }),
    }),
    context
  );
  expect(blocked.status).toBe(400);

  await POST(
    new Request(url, {
      method: "POST",
      body: JSON.stringify({
        op: "addSshKey",
        name: "Laptop",
        public_key: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMockKeyDataHere",
      }),
    }),
    context
  );
  expect(hosting.clientAccountApiRequest).toHaveBeenCalledWith(expect.anything(), "POST", "/account/ssh-keys", {
    name: "Laptop",
    public_key: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMockKeyDataHere",
  });

  await POST(
    new Request(url, {
      method: "POST",
      body: JSON.stringify({ op: "deleteSshKey", fingerprint: "AbCdEf123456" }),
    }),
    context
  );
  expect(hosting.clientAccountApiRequest).toHaveBeenCalledWith(expect.anything(), "POST", "/account/ssh-keys/remove", {
    fingerprint: "AbCdEf123456",
  });
});

it("disallows API key creation/deletion on Ptero-Fly and supports 2FA + SSH fallbacks", async () => {
  hosting.access.mockResolvedValue({ server: { token: "test" }, role: "owner", userId: "customer" });

  for (const op of ["createApiKey", "deleteApiKey"]) {
    const res = await POST(new Request(url, { method: "POST", body: JSON.stringify({ op }) }), context);
    expect(res.status).toBe(400);
    expect(hosting.clientAccountApiRequest).not.toHaveBeenCalled();
  }

  hosting.clientAccountApiRequest
    .mockResolvedValueOnce({ attributes: { username: "ns736764" } })
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ data: [] });

  const acctRes = await GET(new Request(url + "?view=account"), context);
  expect(acctRes.status).toBe(200);
  expect(hosting.clientAccountApiRequest.mock.calls.map(([, , path]) => path)).not.toContain("/account/api-keys");

  hosting.clientAccountApiRequest
    .mockRejectedValueOnce(new Error("MethodNotAllowedHttpException"))
    .mockResolvedValueOnce(null);
  const disableRes = await POST(
    new Request(url, { method: "POST", body: JSON.stringify({ op: "disableTwoFactor", password: "secret" }) }),
    context
  );
  expect(disableRes.status).toBe(200);
  expect(hosting.clientAccountApiRequest).toHaveBeenCalledWith(expect.anything(), "DELETE", "/account/two-factor", {
    password: "secret",
  });

  hosting.clientAccountApiRequest
    .mockRejectedValueOnce(new Error("404 NotFoundHttpException"))
    .mockResolvedValueOnce(null);
  const delSshRes = await POST(
    new Request(url, { method: "POST", body: JSON.stringify({ op: "deleteSshKey", fingerprint: "AbCdEf123456" }) }),
    context
  );
  expect(delSshRes.status).toBe(200);
  expect(hosting.clientAccountApiRequest).toHaveBeenCalledWith(
    expect.anything(),
    "DELETE",
    "/account/ssh-keys/AbCdEf123456"
  );
});
