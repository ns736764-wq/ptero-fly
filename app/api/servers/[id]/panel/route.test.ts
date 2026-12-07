import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const hosting = vi.hoisted(() => ({
  access: vi.fn(), clientApi: vi.fn(), clientApiText: vi.fn(), clientApiRequest: vi.fn(),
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
  ["overview", "server.view"], ["bootstrap", "server.view"], ["schedules", "server.view"],
  ["activity", "server.view"], ["network", "server.view"], ["logs", "console.view"],
  ["files", "files.view"], ["fileContent", "files.view"], ["plugins", "files.view"],
  ["backups", "backups.view"], ["backupDownload", "backups.view"],
  ["startup", "users.manage"], ["subusers", "users.manage"],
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
