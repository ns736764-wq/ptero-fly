import { NextResponse } from "next/server";
import { access, clientApi } from "@/lib/hosting";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!/^[a-z0-9-]+$/.test(id)) {
    return NextResponse.json({ error: "Invalid server ID" }, { status: 400 });
  }

  try {
    const { server } = await access(id, "console.send", { fresh: true });
    if (!server.token) {
      return NextResponse.json({ error: "Provider-only server" }, { status: 404 });
    }

    const res = (await clientApi(server, "/websocket")) as {
      data?: { token?: string; socket?: string };
    } | null;

    if (!res?.data?.token || !res?.data?.socket) {
      return NextResponse.json({ error: "WebSocket unavailable" }, { status: 502 });
    }

    return NextResponse.json({
      token: res.data.token,
      socket: res.data.socket,
      panel: server.panel,
    });
  } catch {
    return NextResponse.json({ error: "Access denied" }, { status: 403 });
  }
}
