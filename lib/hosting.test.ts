import { afterEach, expect, it, vi } from "vitest";
vi.mock("undici", async (importOriginal) => ({
  ...await importOriginal<typeof import("undici")>(),
  fetch: (...args: Parameters<typeof fetch>) => fetch(...args),
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("server-only", () => ({}));
const { accounts } = vi.hoisted(() => ({ accounts: vi.fn() }));
vi.mock("./supabase/server", () => ({ createClient: accounts, createServiceClient: () => null }));
import { access, clientApi, discoverPterodactylServers, invalidateServerCache, sealAccessCookie, slugifyServerId, validatePanelUrl } from "./hosting";

const purchase = { name: "Test purchase", panel: "https://example.invalid", identifier: "abc123" };
function member(role = "viewer", opts?: { factors?: Array<{ status: string }>; aal?: string; claimsError?: boolean }) {
  vi.stubEnv("PTERO_SERVERS_JSON", JSON.stringify({ purchased: purchase, another: purchase }));
  accounts.mockResolvedValue({
    auth: {
      getUser: async () => ({
        data: { user: { id: "customer", factors: opts?.factors ?? [] } },
      }),
      getClaims: async () =>
        opts?.claimsError
          ? { data: null, error: new Error("claims error") }
          : { data: { claims: { sub: "customer", aal: opts?.aal ?? "aal1" } }, error: null },
    },
    from: () => ({ select: () => ({ eq: () => ({data:[{server_id:"purchased",role}]}) }) })
  });
}
afterEach(() => {
  invalidateServerCache("customer");
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("checks membership of the requested purchase", async () => {
  member();
  await expect(access("another","server.view")).rejects.toThrow("Access denied");
  await expect(access("purchased","server.view")).resolves.toMatchObject({role:"viewer"});
});
it("denies viewer control on an assigned purchase", async () => {
  member();
  await expect(access("purchased","power.start")).rejects.toThrow("Access denied");
});
it("keeps provider-only purchases disconnected from the API",async () => {
  const fetcher=vi.fn();
  vi.stubGlobal("fetch",fetcher);
  await expect(clientApi(purchase,"/resources")).rejects.toThrow("unavailable");
  expect(fetcher).not.toHaveBeenCalled();
});
it("validates panel URLs and server slugs", () => {
  expect(validatePanelUrl("https://panel.heavycore.in/server/abc")).toBe("https://panel.heavycore.in");
  expect(() => validatePanelUrl("http://panel.heavycore.in")).toThrow("Invalid hosting configuration");
  expect(() => validatePanelUrl("https://user:pass@panel.heavycore.in")).toThrow("Invalid hosting configuration");
  expect(slugifyServerId("D8ECE067")).toBe("d8ece067");
});
it("discovers servers using only Panel URL and Client API Key", async () => {
  const fetcher = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({
      data: [
        {
          attributes: {
            identifier: "d8ece067",
            name: "CloudSMP Survival",
            sftp_details: { ip: "p1.heavycore.in", port: 2022 },
            relationships: {
              allocations: {
                data: [{ attributes: { ip: "p1.heavycore.in", port: 25513, is_default: true } }],
              },
            },
          },
        },
      ],
    }),
  });
  vi.stubGlobal("fetch", fetcher);
  const found = await discoverPterodactylServers("https://panel.heavycore.in", "ptlc_test_key");
  expect(found).toEqual([
    {
      id: "d8ece067",
      name: "CloudSMP Survival",
      panel: "https://panel.heavycore.in",
      identifier: "d8ece067",
      token: "ptlc_test_key",
      address: "p1.heavycore.in:25513",
      sftp: "p1.heavycore.in:2022",
    },
  ]);
});

it("rechecks a cached owner's current membership for sensitive operations", async () => {
  member("owner");
  await expect(access("purchased", "console.send")).resolves.toMatchObject({ role: "owner" });
  member("viewer");
  await expect(access("purchased", "console.send", { fresh: true })).rejects.toThrow("Access denied");
});

it("disables fast cookies without a strong server secret", () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "a".repeat(64));
  for (const secret of ["", "x".repeat(31)]) {
    vi.stubEnv("PTERO_COOKIE_SECRET", secret);
    expect(sealAccessCookie("customer", "purchased", purchase, "viewer")).toBeNull();
  }
  vi.stubEnv("PTERO_COOKIE_SECRET", "x".repeat(32));
  expect(sealAccessCookie("customer", "purchased", purchase, "viewer")).toBeTypeOf("string");
  expect(sealAccessCookie("customer", "purchased", { ...purchase, source: "connected" }, "owner")).toBeNull();
});

it("enforces MFA assurance and fails closed when assurance cannot be verified", async () => {
  member("owner", { factors: [{ status: "verified" }], aal: "aal1" });
  await expect(access("purchased", "server.view")).rejects.toThrow("Access denied");

  member("owner", { factors: [{ status: "verified" }], claimsError: true });
  await expect(access("purchased", "server.view")).rejects.toThrow("Access denied");

  member("owner", { factors: [{ status: "verified" }], aal: "aal2" });
  await expect(access("purchased", "server.view")).resolves.toMatchObject({ role: "owner" });
});
