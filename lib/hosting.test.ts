import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { accounts } = vi.hoisted(() => ({ accounts: vi.fn() }));
vi.mock("./supabase/server", () => ({ createClient: accounts }));
import { access, clientApi, discoverPterodactylServers, slugifyServerId, validatePanelUrl } from "./hosting";

const purchase = { name: "Test purchase", panel: "https://example.invalid", identifier: "abc123" };
function viewer() {
  vi.stubEnv("PTERO_SERVERS_JSON", JSON.stringify({ purchased: purchase, another: purchase }));
  accounts.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: { id: "customer" } } }) },
    from: () => ({ select: () => ({ eq: () => ({data:[{server_id:"purchased",role:"viewer"}]}) }) })
  });
}
afterEach(() => {vi.unstubAllEnvs();vi.unstubAllGlobals();});
it("checks membership of the requested purchase", async () => {
  viewer();
  await expect(access("another","server.view")).rejects.toThrow("Access denied");
  await expect(access("purchased","server.view")).resolves.toMatchObject({role:"viewer"});
});
it("denies viewer control on an assigned purchase", async () => {
  viewer();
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
