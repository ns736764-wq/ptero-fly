import { NextResponse } from "next/server";
import { access, readLatestConsoleLogs, timedClientGet } from "@/lib/hosting";

export const dynamic = "force-dynamic";

type ResourcesPayload = {
  attributes?: {
    current_state?: string;
    resources?: {
      cpu_absolute?: number;
      memory_bytes?: number;
      disk_bytes?: number;
      network_rx_bytes?: number;
      network_tx_bytes?: number;
      uptime?: number;
    };
  };
};

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!/^[a-z0-9-]+$/.test(id)) {
    return NextResponse.json({ error: "Invalid server ID" }, { status: 400 });
  }

  try {
    const { server } = await access(id, "server.view");
    if (!server.token) {
      return NextResponse.json({ error: "Provider-only server" }, { status: 404 });
    }

    const url = new URL(request.url);
    const includeLogs = url.searchParams.get("logs") === "1";

    const [resourcesRes, logs] = await Promise.all([
      timedClientGet(server, "/resources"),
      includeLogs ? readLatestConsoleLogs(server, 120) : Promise.resolve(null),
    ]);

    const payload = resourcesRes.data as ResourcesPayload | null;
    if (!payload?.attributes) {
      return NextResponse.json({ error: "Telemetry unavailable" }, { status: 502 });
    }

    const res = payload.attributes.resources;
    return NextResponse.json({
      state: payload.attributes.current_state || "unknown",
      cpu: res?.cpu_absolute ?? 0,
      memoryBytes: res?.memory_bytes ?? 0,
      diskBytes: res?.disk_bytes ?? 0,
      rxBytes: res?.network_rx_bytes ?? 0,
      txBytes: res?.network_tx_bytes ?? 0,
      uptime: res?.uptime ?? 0,
      latencyMs: resourcesRes.latencyMs,
      logs,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    });
  } catch {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }
}
