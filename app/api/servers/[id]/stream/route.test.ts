import { beforeEach, expect, it, vi } from "vitest";
import { GET as stream } from "./route";
import { GET as credentials } from "../websocket/route";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
  access: vi.fn(), clientApi: vi.fn(), timedClientGet: vi.fn(), wingsWebSocket: vi.fn(),
}));
vi.mock("@/lib/hosting", () => mocks);
vi.mock("@/lib/panel-network", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/panel-network")>();
  return { ...actual, wingsWebSocket: mocks.wingsWebSocket };
});

const context = { params: Promise.resolve({ id: "sample" }) };
const server = { token: "ptlc_sample", panel: "https://panel.example" };
beforeEach(() => vi.resetAllMocks());

it("requires owner (users.manage) permission before issuing a Wings credential", async () => {
  mocks.access.mockRejectedValue(new Error("Access denied"));
  const response = await credentials(new Request("https://app.example"), context);
  expect(mocks.access).toHaveBeenCalledWith("sample", "users.manage", { fresh: true });
  expect(response.status).toBe(403);
  expect(mocks.clientApi).not.toHaveBeenCalled();
});

it("rejects unencrypted ws:// Wings socket URLs before returning a token", async () => {
  mocks.access.mockResolvedValue({ server, role: "owner", userId: "customer" });
  mocks.clientApi.mockResolvedValue({ data: { socket: "ws://wings.example/ws", token: "private-jwt" } });
  const response = await credentials(new Request("https://app.example"), context);
  expect(response.status).toBe(502);
});

it("streams console lines to viewers and ends the SSE response for reconnection on a Wings drop", async () => {
  mocks.access.mockResolvedValue({ server, role: "viewer" });
  mocks.clientApi.mockResolvedValue({ data: { socket: "wss://wings.example", token: "private-jwt" } });
  const socket = Object.assign(new EventTarget(), { readyState: 1, close: vi.fn(), send: vi.fn() });
  mocks.wingsWebSocket.mockReturnValue(socket);
  const response = await stream(new Request("https://app.example"), context);
  const reader = response.body!.getReader();
  await vi.waitFor(() => expect(mocks.wingsWebSocket).toHaveBeenCalledWith("wss://wings.example", server.panel));
  socket.dispatchEvent(new Event("open"));
  expect(socket.send).toHaveBeenCalledWith(JSON.stringify({ event: "auth", args: ["private-jwt"] }));
  for (const frame of [{ event: "auth success" }, { event: "console output", args: ["Ready"] }]) {
    socket.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(frame) }));
  }
  socket.dispatchEvent(new Event("close"));
  const decode = new TextDecoder();
  expect(decode.decode((await reader.read()).value)).toContain('"mode":"websocket"');
  expect(decode.decode((await reader.read()).value)).toBe('data: {"type":"console","line":"Ready"}\n\n');
  expect((await reader.read()).done).toBe(true);
  expect(mocks.timedClientGet).not.toHaveBeenCalled();
});
