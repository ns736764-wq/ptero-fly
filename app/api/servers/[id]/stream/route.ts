import { WebSocket } from "undici";
import { access, clientApi, timedClientGet } from "@/lib/hosting";
import { wingsWebSocket } from "@/lib/panel-network";

export const dynamic = "force-dynamic";
export const maxDuration = 290;

function stripAnsi(input: string) {
  return input.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "").replace(/\r/g, "");
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!/^[a-z0-9-]+$/.test(id)) {
    return new Response("Invalid server ID", { status: 400 });
  }

  let server;
  try {
    const res = await access(id, "console.view", { fresh: true });
    server = res.server;
    if (!server.token) return new Response("Provider-only server", { status: 404 });
  } catch {
    return new Response("Access denied", { status: 403 });
  }

  const encoder = new TextEncoder();

  let cancelStream: (() => void) | undefined;
  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      let polling = false;
      let authTimeout: ReturnType<typeof setTimeout> | undefined;
      let wingsSocket: WebSocket | null = null;
      let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
      let keepAliveTimer: ReturnType<typeof setInterval> | null = null;
      let accessCheckTimer: ReturnType<typeof setInterval> | null = null;

      const send = (payload: Record<string, unknown>) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          cleanup();
        }
      };

      const cleanup = () => {
        if (closed) return;
        closed = true;
        request.signal.removeEventListener("abort", cleanup);
        clearTimeout(authTimeout);
        if (fallbackTimer) clearTimeout(fallbackTimer);
        if (keepAliveTimer) clearInterval(keepAliveTimer);
        if (accessCheckTimer) clearInterval(accessCheckTimer);
        if (wingsSocket && wingsSocket.readyState <= WebSocket.OPEN) {
          try {
            wingsSocket.close();
          } catch {}
        }
        try {
          controller.close();
        } catch {}
      };

      cancelStream = cleanup;
      if (request.signal.aborted) return cleanup();
      request.signal.addEventListener("abort", cleanup, { once: true });

      keepAliveTimer = setInterval(() => {
        if (!closed) {
          try {
            controller.enqueue(encoder.encode(": ping\n\n"));
          } catch {
            cleanup();
          }
        }
      }, 15000);

      accessCheckTimer = setInterval(() => {
        if (closed) return;
        void access(id, "console.view", { fresh: true }).catch(() => {
          if (!closed) {
            send({ type: "error", message: "Access revoked" });
            cleanup();
          }
        });
      }, 30000);

      const startFastPollFallback = async () => {
        if (closed || polling) return;
        polling = true;
        send({ type: "mode", mode: "poll" });
        let delayMs = 250;
        const tick = async () => {
          if (closed) return;
          const res = await timedClientGet(server, "/resources");
          const attrs = (res.data as { attributes?: { current_state?: string; resources?: Record<string, number> } } | null)?.attributes;
          if (attrs && !closed) {
            delayMs = 250;
            const r = attrs.resources || {};
            send({
              type: "stats",
              state: attrs.current_state || "unknown",
              cpu: r.cpu_absolute ?? 0,
              memoryBytes: r.memory_bytes ?? 0,
              diskBytes: r.disk_bytes ?? 0,
              rxBytes: r.network_rx_bytes ?? 0,
              txBytes: r.network_tx_bytes ?? 0,
              uptime: r.uptime ?? 0,
              latencyMs: res.latencyMs,
            });
          } else if (!res.data) {
            delayMs = Math.min(delayMs * 2, 2000);
          }
          if (!closed) {
            fallbackTimer = setTimeout(() => void tick(), delayMs);
          }
        };
        void tick();
      };

      try {
        const wsCreds = (await clientApi(server, "/websocket").catch(() => null)) as {
          data?: { token?: string; socket?: string };
        } | null;

        if (closed) return;
        if (!wsCreds?.data?.token || !wsCreds?.data?.socket) {
          await startFastPollFallback();
          return;
        }

        wingsSocket = wingsWebSocket(wsCreds.data.socket, server.panel);
        let authed = false;

        authTimeout = setTimeout(() => {
          if (!authed && !closed) {
            try {
              wingsSocket?.close();
            } catch {}
            void startFastPollFallback();
          }
        }, 3500);

        wingsSocket.addEventListener("open", () => {
          wingsSocket?.send(JSON.stringify({ event: "auth", args: [wsCreds.data!.token] }));
        });

        wingsSocket.addEventListener("message", (evt) => {
          if (closed) return;
          try {
            const msg = JSON.parse(String(evt.data)) as { event?: string; args?: string[] };
            if (msg.event === "auth success") {
              authed = true;
              clearTimeout(authTimeout);
              send({ type: "mode", mode: "websocket" });
              wingsSocket?.send(JSON.stringify({ event: "send logs", args: [null] }));
              wingsSocket?.send(JSON.stringify({ event: "send stats", args: [null] }));
            } else if (msg.event === "console output" && msg.args?.[0]) {
              const line = stripAnsi(msg.args[0]);
              if (line.trim()) send({ type: "console", line });
            } else if (msg.event === "status" && msg.args?.[0]) {
              send({ type: "status", state: msg.args[0] });
            } else if (msg.event === "stats" && msg.args?.[0]) {
              const st = JSON.parse(msg.args[0]) as {
                state?: string;
                cpu_absolute?: number;
                memory_bytes?: number;
                disk_bytes?: number;
                uptime?: number;
                network?: { rx_bytes?: number; tx_bytes?: number };
              };
              send({
                type: "stats",
                state: st.state || "running",
                cpu: st.cpu_absolute ?? 0,
                memoryBytes: st.memory_bytes ?? 0,
                diskBytes: st.disk_bytes ?? 0,
                rxBytes: st.network?.rx_bytes ?? 0,
                txBytes: st.network?.tx_bytes ?? 0,
                uptime: st.uptime ?? 0,
              });
            } else if (msg.event === "token expiring") {
              void clientApi(server, "/websocket")
                .then((next) => {
                  const nextToken = (next as { data?: { token?: string } } | null)?.data?.token;
                  if (nextToken && wingsSocket?.readyState === WebSocket.OPEN) {
                    wingsSocket.send(JSON.stringify({ event: "auth", args: [nextToken] }));
                  }
                })
                .catch(() => {});
            }
          } catch {
            // Ignore malformed Wings frames
          }
        });

        wingsSocket.addEventListener("close", () => {
          clearTimeout(authTimeout);
          if (authed) cleanup(); // EventSource reconnects and resumes console output.
          else void startFastPollFallback();
        });

        wingsSocket.addEventListener("error", () => {
          clearTimeout(authTimeout);
          if (!closed && !authed) {
            void startFastPollFallback();
          }
        });
      } catch {
        await startFastPollFallback();
      }
    },
    cancel() { cancelStream?.(); },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
