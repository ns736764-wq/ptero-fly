import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { accounts } = vi.hoisted(() => ({ accounts: vi.fn() }));
vi.mock("./supabase/server", () => ({ createClient: accounts }));
import { access, clientApi } from "./hosting";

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
