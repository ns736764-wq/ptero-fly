import { NextResponse } from "next/server";
import { access, clientApi } from "@/lib/hosting";
import { validateWingsSocketUrl } from "@/lib/panel-network";
import { recordAuditEvent } from "@/lib/audit";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!/^[a-z0-9-]+$/.test(id)) {
    return NextResponse.json({ error: "Invalid server ID" }, { status: 400 });
  }

  let actorId: string | null = null;
  try {
    const { server, userId } = await access(id, "users.manage", { fresh: true });
    actorId = userId;
    if (!server.token) {
      return NextResponse.json({ error: "Provider-only server" }, { status: 404 });
    }

    const res = (await clientApi(server, "/websocket")) as {
      data?: { token?: string; socket?: string };
    } | null;

    if (!res?.data?.token || !res?.data?.socket) {
      recordAuditEvent({ actorId, serverId: id, operation: "websocketToken", outcome: "error" });
      return NextResponse.json({ error: "WebSocket unavailable" }, { status: 502 });
    }

    let socketUrl: string;
    try {
      socketUrl = validateWingsSocketUrl(res.data.socket);
    } catch {
      recordAuditEvent({ actorId, serverId: id, operation: "websocketToken", outcome: "error" });
      return NextResponse.json({ error: "Insecure WebSocket endpoint" }, { status: 502 });
    }

    recordAuditEvent({ actorId, serverId: id, operation: "websocketToken", outcome: "success" });
    return NextResponse.json({
      token: res.data.token,
      socket: socketUrl,
      panel: server.panel,
    });
  } catch {
    recordAuditEvent({ actorId, serverId: id, operation: "websocketToken", outcome: "denied" });
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }
}
