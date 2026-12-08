import { afterEach, expect, it, vi } from "vitest";
import { publicLookup, readLimitedBody, ResponseTooLargeError, validatePanelUrl, validateWingsSocketUrl } from "./panel-network";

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

it("enforces streaming byte limits in readLimitedBody", async () => {
  const oversizedHeader = new Response("ok", { headers: { "content-length": "9999" } });
  await expect(readLimitedBody(oversizedHeader, 100)).rejects.toThrow(ResponseTooLargeError);

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(60));
      controller.enqueue(new Uint8Array(60));
      controller.close();
    },
  });
  const oversizedStream = new Response(stream);
  await expect(readLimitedBody(oversizedStream, 100)).rejects.toThrow(ResponseTooLargeError);

  const okStream = new Response("hello");
  const buf = await readLimitedBody(okStream, 100);
  expect(buf.toString("utf8")).toBe("hello");
});

it("requires wss:// for Wings WebSocket URLs", () => {
  expect(() => validateWingsSocketUrl("ws://wings.example/ws")).toThrow("Invalid Wings URL");
  expect(() => validateWingsSocketUrl("wss://127.0.0.1/ws")).toThrow("Invalid hosting configuration");
  expect(validateWingsSocketUrl("wss://wings.example/ws")).toBe("wss://wings.example/ws");
});
