import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

vi.mock("server-only", () => ({}));
const hosting = vi.hoisted(() => ({
  access: vi.fn(), clientApi: vi.fn(), clientApiText: vi.fn(), clientApiRequest: vi.fn(),
  clientAccountApiRequest: vi.fn(), validateRemoteHttpsUrl: vi.fn((u: string) => u),
  timedClientGet: vi.fn(), readLatestConsoleLogs: vi.fn(), sealAccessCookie: vi.fn(),
  accessCookieName: vi.fn(),
}));
const network = vi.hoisted(() => ({
  remoteHttpsFetch: vi.fn(),
  readLimitedBody: vi.fn(),
}));
vi.mock("@/lib/hosting", () => hosting);
vi.mock("@/lib/panel-network", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/panel-network")>();
  return {
    ...actual,
    remoteHttpsFetch: network.remoteHttpsFetch,
    readLimitedBody: network.readLimitedBody,
  };
});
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
  ["players", "files.view"], ["motd", "files.view"], ["worldSettings", "files.view"], ["serverIcon", "files.view"],
  ["backups", "backups.view"], ["backupDownload", "backups.view"], ["backupDetails", "backups.view"],
  ["startup", "users.manage"], ["subusers", "users.manage"], ["permissions", "users.manage"],
  ["account", "users.manage"], ["twoFactorSetup", "users.manage"], ["versionCatalog", "users.manage"],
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
  hosting.access.mockResolvedValue({ server: { token: "test", source: "connected" }, role: "owner", userId: "customer" });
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

it("disallows API key creation/deletion on Sky-Panel and supports 2FA + SSH fallbacks", async () => {
  hosting.access.mockResolvedValue({ server: { token: "test", source: "connected" }, role: "owner", userId: "customer" });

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

it("handles playerCommand, saveMotd, uploadServerIcon, and installServerJar", async () => {
  hosting.access.mockResolvedValue({ server: { token: "test" }, role: "owner", userId: "customer" });

  // playerCommand rejects invalid username
  const badPlayer = await POST(
    new Request(url, { method: "POST", body: JSON.stringify({ op: "playerCommand", action: "kick", target: "bad name!" }) }),
    context
  );
  expect(badPlayer.status).toBe(400);

  // playerCommand sends formatted console command
  hosting.clientApiRequest.mockResolvedValueOnce(null);
  const kickRes = await POST(
    new Request(url, {
      method: "POST",
      body: JSON.stringify({ op: "playerCommand", action: "kick", target: "Steve", reason: "AFK" }),
    }),
    context
  );
  expect(kickRes.status).toBe(200);
  expect(hosting.clientApiRequest).toHaveBeenCalledWith(expect.anything(), "POST", "/command", {
    command: "kick Steve AFK",
  });

  // saveMotd updates motd= line in server.properties
  hosting.clientApiText.mockResolvedValueOnce("max-players=20\nmotd=Old\ndifficulty=normal");
  hosting.clientApiRequest.mockResolvedValueOnce(null);
  const motdRes = await POST(
    new Request(url, { method: "POST", body: JSON.stringify({ op: "saveMotd", motd: "§bWelcome" }) }),
    context
  );
  expect(motdRes.status).toBe(200);
  expect(hosting.clientApiRequest).toHaveBeenCalledWith(
    expect.anything(),
    "POST",
    "/files/write?file=%2Fserver.properties",
    "max-players=20\nmotd=§bWelcome\ndifficulty=normal",
    "text/plain"
  );

  // uploadServerIcon rejects non-64x64 PNG
  const badPng = Buffer.alloc(32);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(badPng, 0);
  badPng.writeUInt32BE(32, 16);
  badPng.writeUInt32BE(32, 20);
  const badIconRes = await POST(
    new Request(url, { method: "POST", body: JSON.stringify({ op: "uploadServerIcon", pngBase64: badPng.toString("base64") }) }),
    context
  );
  expect(badIconRes.status).toBe(400);

  // uploadServerIcon uploads valid 64x64 PNG to Wings signed URL
  const goodPng = Buffer.alloc(32);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(goodPng, 0);
  goodPng.writeUInt32BE(64, 16);
  goodPng.writeUInt32BE(64, 20);
  hosting.clientApi.mockResolvedValueOnce({ attributes: { url: "https://node.example/upload/token" } });
  network.remoteHttpsFetch.mockResolvedValueOnce(new Response("ok", { status: 200 }));
  const okIconRes = await POST(
    new Request(url, {
      method: "POST",
      body: JSON.stringify({ op: "uploadServerIcon", pngBase64: `data:image/png;base64,${goodPng.toString("base64")}` }),
    }),
    context
  );
  expect(okIconRes.status).toBe(200);
  expect(network.remoteHttpsFetch).toHaveBeenCalledWith(
    "https://node.example/upload/token?directory=%2F",
    expect.objectContaining({ method: "POST" })
  );

  // installServerJar pulls jar into /server.jar
  hosting.clientApiRequest.mockResolvedValueOnce(null);
  const jarRes = await POST(
    new Request(url, {
      method: "POST",
      body: JSON.stringify({
        op: "installServerJar",
        url: "https://api.papermc.io/v2/projects/paper/versions/1.21.4/builds/1/downloads/paper-1.21.4-1.jar",
        filename: "server.jar",
      }),
    }),
    context
  );
  expect(jarRes.status).toBe(200);
  expect(hosting.clientApiRequest).toHaveBeenCalledWith(
    expect.anything(),
    "POST",
    "/files/pull",
    {
      url: "https://api.papermc.io/v2/projects/paper/versions/1.21.4/builds/1/downloads/paper-1.21.4-1.jar",
      directory: "/",
      filename: "server.jar",
      use_header: false,
      foreground: true,
    },
    "application/json",
    30000
  );
});

it("separates destructive backup permissions from operator creation", async () => {
  for (const [op, perm] of [
    ["deleteBackup", "backups.delete"],
    ["restoreBackup", "backups.restore"],
    ["toggleBackupLock", "backups.lock"],
  ] as const) {
    hosting.clientApiRequest.mockClear();
    hosting.access.mockRejectedValueOnce(new Error("Access denied"));
    const denied = await POST(
      new Request(url, { method: "POST", body: JSON.stringify({ op, uuid: "b-1" }) }),
      context
    );
    expect(denied.status).toBe(403);
    expect(hosting.access).toHaveBeenCalledWith("test", perm, { fresh: true });
    expect(hosting.clientApiRequest).not.toHaveBeenCalled();

    hosting.access.mockResolvedValueOnce({ server: { token: "test" }, role: "owner", userId: "customer" });
    hosting.clientApiRequest.mockResolvedValueOnce({ ok: true });
    const allowed = await POST(
      new Request(url, { method: "POST", body: JSON.stringify({ op, uuid: "b-1" }) }),
      context
    );
    expect(allowed.status).toBe(200);
  }
});

it("omits database passwords from list views and reveals them only on demand", async () => {
  hosting.access.mockResolvedValue({ server: { token: "test" }, role: "owner", userId: "customer" });
  hosting.clientApi.mockResolvedValueOnce({
    data: [{ attributes: { id: "db-1", name: "main", relationships: { password: { attributes: { password: "secret" } } } } }],
  });

  const listRes = await GET(new Request(url + "?view=databases"), context);
  expect(listRes.status).toBe(200);
  expect(hosting.clientApi).toHaveBeenCalledWith(expect.anything(), "/databases");
  const listJson = (await listRes.json()) as { databases: Array<{ attributes: { relationships?: Record<string, unknown> } }> };
  expect(listJson.databases[0].attributes.relationships?.password).toBeUndefined();

  hosting.clientApi.mockResolvedValueOnce({
    data: [{ attributes: { id: "db-1", relationships: { password: { attributes: { password: "secret" } } } } }],
  });
  const revealRes = await GET(new Request(url + "?view=databasePassword&databaseId=db-1"), context);
  expect(revealRes.status).toBe(200);
  expect(await revealRes.json()).toEqual({ databaseId: "db-1", password: "secret" });
});

it("strips startup variables, actor emails, and IPs from viewer responses", async () => {
  hosting.access.mockResolvedValue({ server: { token: "test" }, role: "viewer", userId: "customer" });
  hosting.timedClientGet.mockResolvedValue({
    data: {
      attributes: {
        name: "Survival",
        invocation: "java -jar server.jar",
        relationships: { variables: { data: [{ attributes: { env_variable: "SECRET" } }] }, allocations: { data: [] } },
      },
    },
    latencyMs: 5,
  });
  const overviewRes = await GET(new Request(url + "?view=overview"), context);
  const overviewJson = (await overviewRes.json()) as { meta: { attributes: Record<string, unknown> } };
  expect(overviewJson.meta.attributes.invocation).toBeUndefined();
  expect((overviewJson.meta.attributes.relationships as Record<string, unknown>).variables).toBeUndefined();

  hosting.clientApi.mockResolvedValueOnce({
    data: [
      {
        attributes: {
          event: "server:power.start",
          ip: "203.0.113.5",
          relationships: { actor: { attributes: { username: "admin", email: "admin@example.com" } } },
        },
      },
    ],
  });
  const activityRes = await GET(new Request(url + "?view=activity"), context);
  const activityJson = (await activityRes.json()) as {
    items: Array<{ attributes: { ip?: string; relationships: { actor: { attributes: { email?: string; username?: string } } } } }>;
  };
  expect(activityJson.items[0].attributes.ip).toBeUndefined();
  expect(activityJson.items[0].attributes.relationships.actor.attributes.email).toBeUndefined();
  expect(activityJson.items[0].attributes.relationships.actor.attributes.username).toBe("admin");
});

it("restricts account-wide views and mutations to connected panels", async () => {
  hosting.access.mockResolvedValue({ server: { token: "test", source: "env" }, role: "owner", userId: "customer" });
  const envAccount = await GET(new Request(url + "?view=account"), context);
  expect(envAccount.status).toBe(403);

  const envSsh = await POST(
    new Request(url, { method: "POST", body: JSON.stringify({ op: "addSshKey", name: "k", public_key: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAtest" }) }),
    context
  );
  expect(envSsh.status).toBe(403);
  expect(hosting.clientAccountApiRequest).not.toHaveBeenCalled();

  hosting.access.mockResolvedValue({ server: { token: "test", source: "connected" }, role: "owner", userId: "customer" });
  hosting.clientAccountApiRequest
    .mockResolvedValueOnce({ attributes: { email: "owner@example.com" } })
    .mockResolvedValueOnce({ data: [] })
    .mockResolvedValueOnce({ data: [] });
  const connectedAccount = await GET(new Request(url + "?view=account"), context);
  expect(connectedAccount.status).toBe(200);
});

it("routes icon download, remote image import, and icon upload through remoteHttpsFetch", async () => {
  hosting.access.mockResolvedValue({ server: { token: "test" }, role: "owner", userId: "customer" });

  hosting.clientApi.mockResolvedValueOnce({ attributes: { url: "https://wings.example/dl" } });
  network.remoteHttpsFetch.mockResolvedValueOnce(new Response("png", { status: 200 }));
  network.readLimitedBody.mockResolvedValueOnce(Buffer.from("png-bytes"));
  const iconRes = await GET(new Request(url + "?view=serverIconImage"), context);
  expect(iconRes.status).toBe(200);
  expect(network.remoteHttpsFetch).toHaveBeenCalledWith("https://wings.example/dl", expect.any(Object));
  expect(network.readLimitedBody).toHaveBeenCalled();

  network.remoteHttpsFetch.mockResolvedValueOnce(
    new Response("img", { status: 200, headers: { "content-type": "image/png" } })
  );
  network.readLimitedBody.mockResolvedValueOnce(Buffer.from("img-bytes"));
  const remoteRes = await GET(new Request(url + "?view=fetchRemoteImage&imageUrl=https://cdn.example/a.png"), context);
  expect(remoteRes.status).toBe(200);
  expect(network.remoteHttpsFetch).toHaveBeenCalledWith("https://cdn.example/a.png", expect.any(Object));

  const png = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);
  png.writeUInt32BE(64, 16);
  png.writeUInt32BE(64, 20);
  hosting.clientApi.mockResolvedValueOnce({ attributes: { url: "https://wings.example/upload?token=abc" } });
  network.remoteHttpsFetch.mockResolvedValueOnce(new Response(null, { status: 200 }));
  const uploadRes = await POST(
    new Request(url, { method: "POST", body: JSON.stringify({ op: "uploadServerIcon", pngBase64: png.toString("base64") }) }),
    context
  );
  expect(uploadRes.status).toBe(200);
  expect(network.remoteHttpsFetch).toHaveBeenCalledWith(
    "https://wings.example/upload?token=abc&directory=%2F",
    expect.objectContaining({ method: "POST" })
  );
});

it("reads and updates server.properties world settings while preserving unrelated keys", async () => {
  hosting.access.mockResolvedValue({ server: { token: "test" }, role: "owner", userId: "customer" });
  hosting.clientApiText.mockResolvedValueOnce(
    "#Minecraft server properties\nlevel-name=survival_world\nlevel-type=minecraft\\:normal\ngamemode=1\ndifficulty=3\npvp=true\nview-distance=12\nmotd=Keep me\n"
  );

  const getRes = await GET(new Request(url + "?view=worldSettings"), context);
  expect(getRes.status).toBe(200);
  const getJson = (await getRes.json()) as { settings: Record<string, unknown> };
  expect(getJson.settings).toMatchObject({
    "level-name": "survival_world",
    "level-type": "minecraft:normal",
    gamemode: "creative",
    difficulty: "hard",
    pvp: true,
    "view-distance": 12,
  });

  const badRes = await POST(
    new Request(url, {
      method: "POST",
      body: JSON.stringify({ op: "saveWorldSettings", settings: { ...getJson.settings, difficulty: "extreme" } }),
    }),
    context
  );
  expect(badRes.status).toBe(400);
  expect(hosting.clientApiRequest).not.toHaveBeenCalled();

  hosting.clientApiText.mockResolvedValueOnce(
    "#Minecraft server properties\nlevel-name=survival_world\ngamemode=survival\ndifficulty=hard\npvp=true\nmotd=Keep me"
  );
  hosting.clientApiRequest.mockResolvedValueOnce(null);

  const saveRes = await POST(
    new Request(url, {
      method: "POST",
      body: JSON.stringify({
        op: "saveWorldSettings",
        settings: { ...getJson.settings, difficulty: "normal", pvp: false, "view-distance": 14 },
      }),
    }),
    context
  );
  expect(saveRes.status).toBe(200);
  const [, , writePath, writtenText] = hosting.clientApiRequest.mock.calls[0] as [unknown, string, string, string];
  expect(writePath).toBe("/files/write?file=%2Fserver.properties");
  expect(writtenText).toContain("#Minecraft server properties");
  expect(writtenText).toContain("motd=Keep me");
  expect(writtenText).toContain("difficulty=normal");
  expect(writtenText).toContain("pvp=false");
  expect(writtenText).toContain("view-distance=14");
});
