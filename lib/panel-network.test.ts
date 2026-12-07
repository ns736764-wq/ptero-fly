import { afterEach, expect, it, vi } from "vitest";
import { publicLookup, validatePanelUrl } from "./panel-network";

vi.mock("server-only", () => ({}));
const { lookup } = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock("node:dns/promises", () => ({ lookup }));
afterEach(() => vi.clearAllMocks());

it.each([
  "localhost.", "panel.localhost", "127.0.0.2", "10.255.255.255", "172.31.255.255",
  "192.168.3.4", "169.254.169.254", "[::1]", "[fe80::2]", "[fd00::3]",
  "[::ffff:192.168.1.1]", "panel.local.", "panel.internal",
])("rejects non-public panel host %s", (host) => {
  expect(() => validatePanelUrl("https://" + host)).toThrow("Invalid hosting configuration");
});

it("rejects the complete DNS answer if any address is private", async () => {
  lookup.mockResolvedValue([
    { address: "93.184.216.34", family: 4 }, { address: "10.0.0.1", family: 4 },
  ]);
  const result = new Promise((resolve, reject) => {
    publicLookup("panel.example", { all: true }, (error, addresses) => error ? reject(error) : resolve(addresses));
  });
  await expect(result).rejects.toThrow("Invalid hosting configuration");
});
