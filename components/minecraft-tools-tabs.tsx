"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Ban,
  Crown,
  Download,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  Palette,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserMinus,
  UserPlus,
} from "lucide-react";
import type { PanelPostFn } from "./ptero-tabs";
import { Badge, Button, Panel } from "./ui";
import { formatFileSize, type ProviderItem, type StartupData } from "./workspace-views";

export type PlayersSnapshot = {
  whitelist: Array<{ uuid?: string; name: string }>;
  ops: Array<{ uuid?: string; name: string; level?: number }>;
  bannedPlayers: Array<{ uuid?: string; name: string; reason?: string; source?: string }>;
  bannedIps: Array<{ ip: string; reason?: string; source?: string }>;
  whitelistEnabled: boolean;
  onlineMode: boolean;
  maxPlayers: number;
  onlinePlayers: string[];
};

export function InteractivePlayersTab({
  data,
  loading,
  canCommand,
  onRefresh,
  onPost,
}: {
  data: PlayersSnapshot | null;
  loading: boolean;
  canCommand: boolean;
  onRefresh: () => void;
  onPost: PanelPostFn;
}) {
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");
  const [gamemode, setGamemode] = useState<"survival" | "creative" | "adventure" | "spectator">("survival");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [section, setSection] = useState<"online" | "ops" | "whitelist" | "banned">("online");

  async function runAction(action: string, playerTarget?: string, extra?: Record<string, unknown>) {
    const resolved = (playerTarget ?? target).trim();
    if (!["whitelist-on", "whitelist-off"].includes(action) && !resolved) {
      setMsg({ text: "Enter a Minecraft username or IP first.", tone: "err" });
      return;
    }
    setBusy(true);
    setMsg(null);
    const res = await onPost({
      op: "playerCommand",
      action,
      target: resolved,
      reason: reason.trim(),
      ...extra,
    });
    setBusy(false);
    if (res.ok) {
      setMsg({ text: `Executed /${String(res.command || action)}`, tone: "ok" });
      setTimeout(() => onRefresh(), 800);
    } else {
      setMsg({ text: res.error || "Command failed. Make sure the server is online.", tone: "err" });
    }
  }

  async function syncOnline() {
    setBusy(true);
    setMsg(null);
    const res = await onPost({ op: "command", command: "list" });
    setBusy(false);
    if (res.ok) {
      setMsg({ text: "Sent /list to server console. Refreshing player list…", tone: "ok" });
      setTimeout(() => onRefresh(), 900);
    } else {
      setMsg({ text: res.error || "Could not send /list (is server running?)", tone: "err" });
    }
  }

  const online = data?.onlinePlayers || [];
  const ops = data?.ops || [];
  const whitelist = data?.whitelist || [];
  const bannedPlayers = data?.bannedPlayers || [];
  const bannedIps = data?.bannedIps || [];

  return (
    <div className="space-y-4">
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23283b] pb-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/30 bg-orange-500/15 text-orange-300">
              <UserCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-lg font-semibold text-white">Player Management</h1>
              <p className="text-xs text-slate-400">
                Manage online players, operators, whitelist, bans, and gamemodes via Panel Console &amp; JSON lists
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data && (
              <Badge tone={data.whitelistEnabled ? "green" : "neutral"}>
                Whitelist: {data.whitelistEnabled ? "ON" : "OFF"}
              </Badge>
            )}
            {canCommand && (
              <Button type="button" variant="default" size="sm" disabled={busy} onClick={() => void syncOnline()}>
                <RefreshCw className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
                <span>Scan Online (/list)</span>
              </Button>
            )}
            <Button type="button" variant="default" size="sm" onClick={onRefresh} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
              <span>Refresh</span>
            </Button>
          </div>
        </div>

        {canCommand && (
          <div className="mt-4 space-y-3 rounded-xl border border-[#23283b] bg-[#090b12]/90 p-3.5">
            <div className="grid gap-2 sm:grid-cols-12">
              <input
                aria-label="Minecraft username or IP"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="Username (e.g. Notch) or IP"
                className="h-9 rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 sm:col-span-4"
              />
              <input
                aria-label="Optional kick or ban reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Optional reason (for kick/ban)"
                className="h-9 rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-sm text-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 sm:col-span-5"
              />
              <div className="flex gap-1.5 sm:col-span-3">
                <select
                  aria-label="Gamemode"
                  value={gamemode}
                  onChange={(e) => setGamemode(e.target.value as typeof gamemode)}
                  className="h-9 flex-1 rounded-lg border border-[#272d40] bg-[#07090f] px-2 text-xs text-white"
                >
                  <option value="survival">Survival</option>
                  <option value="creative">Creative</option>
                  <option value="adventure">Adventure</option>
                  <option value="spectator">Spectator</option>
                </select>
                <Button type="button" variant="default" size="sm" disabled={busy} onClick={() => void runAction("gamemode", undefined, { gamemode })}>
                  Set GM
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button type="button" variant="teal" size="sm" disabled={busy} onClick={() => void runAction("op")}>
                <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                <span>OP</span>
              </Button>
              <Button type="button" variant="default" size="sm" disabled={busy} onClick={() => void runAction("deop")}>
                <span>De-OP</span>
              </Button>
              <Button type="button" variant="default" size="sm" disabled={busy} onClick={() => void runAction("whitelist-add")}>
                <UserPlus className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                <span>Whitelist</span>
              </Button>
              <Button type="button" variant="default" size="sm" disabled={busy} onClick={() => void runAction("whitelist-remove")}>
                <UserMinus className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                <span>Unwhitelist</span>
              </Button>
              <Button type="button" variant="amber" size="sm" disabled={busy} onClick={() => void runAction("kick")}>
                <span>Kick</span>
              </Button>
              <Button type="button" variant="danger" size="sm" disabled={busy} onClick={() => void runAction("ban")}>
                <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ban</span>
              </Button>
              <Button type="button" variant="default" size="sm" disabled={busy} onClick={() => void runAction("pardon")}>
                <span>Unban</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => void runAction(data?.whitelistEnabled ? "whitelist-off" : "whitelist-on")}
              >
                {data?.whitelistEnabled ? "Disable Whitelist" : "Enable Whitelist"}
              </Button>
            </div>
          </div>
        )}

        {msg && (
          <p className={`mt-3 text-xs ${msg.tone === "err" ? "text-rose-300" : "text-orange-300"}`}>
            {msg.text}
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-1.5">
          {(
            [
              { id: "online", label: `Online (${online.length}/${data?.maxPlayers ?? 20})` },
              { id: "ops", label: `Operators (${ops.length})` },
              { id: "whitelist", label: `Whitelist (${whitelist.length})` },
              { id: "banned", label: `Banned (${bannedPlayers.length + bannedIps.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id)}
              className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${
                section === t.id
                  ? "border-orange-500/60 bg-orange-500/20 text-orange-200"
                  : "border-[#272d40] bg-[#090b12] text-slate-400 hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading && !data ? (
          <div className="mt-4 flex items-center justify-center gap-2 py-8 text-sm text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-orange-300" aria-hidden="true" />
            <span>Loading player records…</span>
          </div>
        ) : (
          <div className="mt-3 divide-y divide-[#1f2436] overflow-hidden rounded-xl border border-[#23283b] bg-[#090b12]/90">
            {section === "online" &&
              (online.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">
                  No online players detected yet. Click &ldquo;Scan Online (/list)&rdquo; while the server is running.
                </p>
              ) : (
                online.map((name) => (
                  <div key={name} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                    <div className="flex items-center gap-2.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`https://mc-heads.net/avatar/${encodeURIComponent(name)}/32`} alt="" className="h-7 w-7 rounded bg-[#141926]" />
                      <span className="font-mono font-medium text-white">{name}</span>
                      <Badge tone="green">Online</Badge>
                    </div>
                    {canCommand && (
                      <div className="flex items-center gap-1.5">
                        <Button type="button" variant="ghost" size="sm" onClick={() => setTarget(name)}>Select</Button>
                        <Button type="button" variant="amber" size="sm" disabled={busy} onClick={() => void runAction("kick", name)}>Kick</Button>
                        <Button type="button" variant="danger" size="sm" disabled={busy} onClick={() => void runAction("ban", name)}>Ban</Button>
                      </div>
                    )}
                  </div>
                ))
              ))}

            {section === "ops" &&
              (ops.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">No operators in ops.json.</p>
              ) : (
                ops.map((p) => (
                  <div key={p.uuid || p.name} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                    <div className="flex items-center gap-2.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`https://mc-heads.net/avatar/${encodeURIComponent(p.name)}/32`} alt="" className="h-7 w-7 rounded bg-[#141926]" />
                      <div>
                        <p className="font-mono font-medium text-white">{p.name}</p>
                        {p.uuid && <p className="font-mono text-[11px] text-slate-500">{p.uuid}</p>}
                      </div>
                      <Badge tone="purple">Level {p.level ?? 4}</Badge>
                    </div>
                    {canCommand && (
                      <Button type="button" variant="danger" size="sm" disabled={busy} onClick={() => void runAction("deop", p.name)}>
                        De-OP
                      </Button>
                    )}
                  </div>
                ))
              ))}

            {section === "whitelist" &&
              (whitelist.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">Whitelist is empty (whitelist.json).</p>
              ) : (
                whitelist.map((p) => (
                  <div key={p.uuid || p.name} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                    <div className="flex items-center gap-2.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`https://mc-heads.net/avatar/${encodeURIComponent(p.name)}/32`} alt="" className="h-7 w-7 rounded bg-[#141926]" />
                      <span className="font-mono font-medium text-white">{p.name}</span>
                    </div>
                    {canCommand && (
                      <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void runAction("whitelist-remove", p.name)}>
                        Remove
                      </Button>
                    )}
                  </div>
                ))
              ))}

            {section === "banned" &&
              (bannedPlayers.length === 0 && bannedIps.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-400">No banned players or IPs.</p>
              ) : (
                <>
                  {bannedPlayers.map((b) => (
                    <div key={b.uuid || b.name} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                      <div>
                        <p className="font-mono font-medium text-white">{b.name}</p>
                        <p className="text-xs text-slate-400">{b.reason || "Banned by operator"}</p>
                      </div>
                      {canCommand && (
                        <Button type="button" variant="default" size="sm" disabled={busy} onClick={() => void runAction("pardon", b.name)}>
                          Unban
                        </Button>
                      )}
                    </div>
                  ))}
                  {bannedIps.map((b) => (
                    <div key={b.ip} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
                      <div>
                        <p className="font-mono font-medium text-rose-300">{b.ip}</p>
                        <p className="text-xs text-slate-400">{b.reason || "IP Ban"}</p>
                      </div>
                      {canCommand && (
                        <Button type="button" variant="default" size="sm" disabled={busy} onClick={() => void runAction("pardon-ip", b.ip)}>
                          Unban IP
                        </Button>
                      )}
                    </div>
                  ))}
                </>
              ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

const MC_COLORS: Array<{ code: string; name: string; hex: string }> = [
  { code: "0", name: "Black", hex: "#000000" },
  { code: "1", name: "Dark Blue", hex: "#0000AA" },
  { code: "2", name: "Dark Green", hex: "#00AA00" },
  { code: "3", name: "Dark Aqua", hex: "#00AAAA" },
  { code: "4", name: "Dark Red", hex: "#AA0000" },
  { code: "5", name: "Dark Purple", hex: "#AA00AA" },
  { code: "6", name: "Gold", hex: "#FFAA00" },
  { code: "7", name: "Gray", hex: "#AAAAAA" },
  { code: "8", name: "Dark Gray", hex: "#555555" },
  { code: "9", name: "Blue", hex: "#5555FF" },
  { code: "a", name: "Green", hex: "#55FF55" },
  { code: "b", name: "Aqua", hex: "#55FFFF" },
  { code: "c", name: "Red", hex: "#FF5555" },
  { code: "d", name: "Light Purple", hex: "#FF55FF" },
  { code: "e", name: "Yellow", hex: "#FFFF55" },
  { code: "f", name: "White", hex: "#FFFFFF" },
];

const MC_COLOR_MAP = Object.fromEntries(MC_COLORS.map((c) => [c.code, c.hex]));

function renderFormattedMotd(raw: string): Array<{ text: string; color: string; bold: boolean; italic: boolean; underline: boolean; strike: boolean }> {
  const normalized = raw.replace(/\\u00a7/gi, "§").replace(/&([0-9a-fk-or])/gi, "§$1");
  const segments: Array<{ text: string; color: string; bold: boolean; italic: boolean; underline: boolean; strike: boolean }> = [];
  let color = "#AAAAAA";
  let bold = false;
  let italic = false;
  let underline = false;
  let strike = false;
  let buffer = "";

  for (let i = 0; i < normalized.length; i += 1) {
    if (normalized[i] === "§" && i + 1 < normalized.length) {
      if (buffer) {
        segments.push({ text: buffer, color, bold, italic, underline, strike });
        buffer = "";
      }
      const code = normalized[i + 1].toLowerCase();
      i += 1;
      if (MC_COLOR_MAP[code]) {
        color = MC_COLOR_MAP[code];
        bold = false;
        italic = false;
        underline = false;
        strike = false;
      } else if (code === "l") bold = true;
      else if (code === "o") italic = true;
      else if (code === "n") underline = true;
      else if (code === "m") strike = true;
      else if (code === "r") {
        color = "#AAAAAA";
        bold = false;
        italic = false;
        underline = false;
        strike = false;
      }
    } else {
      buffer += normalized[i];
    }
  }
  if (buffer) segments.push({ text: buffer, color, bold, italic, underline, strike });
  return segments;
}

export function InteractiveMotdTab({
  serverId,
  serverName,
  initialMotd,
  maxPlayers,
  loading,
  canEdit,
  onRefresh,
  onPost,
}: {
  serverId: string;
  serverName: string;
  initialMotd: string | null;
  maxPlayers?: number;
  loading: boolean;
  canEdit: boolean;
  onRefresh: () => void;
  onPost: PanelPostFn;
}) {
  const [motdDraft, setMotdDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const value = motdDraft ?? initialMotd ?? "";
  const lines = value.split(/\\n|\n/).slice(0, 2);

  function insertCode(code: string) {
    const token = `\\u00A7${code}`;
    const el = inputRef.current;
    if (!el) {
      setMotdDraft(value + token);
      return;
    }
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const next = value.slice(0, start) + token + value.slice(end);
    setMotdDraft(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const cleaned = value.replace(/\r?\n/g, "\\n");
    const res = await onPost({ op: "saveMotd", motd: cleaned });
    setBusy(false);
    if (res.ok) {
      setMsg({ text: "Saved MOTD to server.properties. Restart or reload to apply.", tone: "ok" });
      onRefresh();
    } else {
      setMsg({ text: res.error || "Failed to save MOTD.", tone: "err" });
    }
  }

  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23283b] pb-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/30 bg-orange-500/15 text-orange-300">
            <Palette className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg font-semibold text-white">MOTD Maker</h1>
            <p className="text-xs text-slate-400">
              Design multi-color Minecraft server list MOTDs and save directly to <code className="font-mono">server.properties</code>
            </p>
          </div>
        </div>
        <Button type="button" variant="default" size="sm" onClick={onRefresh} disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>Reload</span>
        </Button>
      </div>

      {/* Live Minecraft Multiplayer List Preview */}
      <div className="mt-4 rounded-xl border border-[#2b3145] bg-[#14151b] p-4 shadow-inner">
        <p className="mb-2 text-[11px] uppercase tracking-wider text-slate-400">Live Minecraft Multiplayer Preview</p>
        <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-[#0d0e13] p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/servers/${encodeURIComponent(serverId)}/panel?view=serverIconImage`}
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
            alt="Server icon"
            className="h-14 w-14 shrink-0 rounded bg-[#181c28] object-cover"
          />
          <div className="min-w-0 flex-1 font-mono text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-semibold text-white">{serverName}</span>
              <span className="text-xs text-slate-400 tabular-nums">0/{maxPlayers ?? 20}</span>
            </div>
            <div className="mt-1 space-y-0.5 leading-snug">
              {(lines.length ? lines : ["A Minecraft Server"]).map((line, i) => (
                <p key={i} className="truncate">
                  {renderFormattedMotd(line).map((seg, idx) => (
                    <span
                      key={idx}
                      style={{ color: seg.color }}
                      className={`${seg.bold ? "font-bold" : ""} ${seg.italic ? "italic" : ""} ${seg.underline ? "underline" : ""} ${seg.strike ? "line-through" : ""}`}
                    >
                      {seg.text}
                    </span>
                  ))}
                </p>
              ))}
            </div>
          </div>
        </div>
      </div>

      <form onSubmit={handleSave} className="mt-4 space-y-3">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {MC_COLORS.map((c) => (
              <button
                key={c.code}
                type="button"
                title={`${c.name} (§${c.code})`}
                aria-label={`Insert ${c.name} color`}
                onClick={() => insertCode(c.code)}
                style={{ backgroundColor: c.hex }}
                className="h-6 w-6 cursor-pointer rounded border border-white/25 transition hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
              />
            ))}
            <span className="mx-1 h-4 w-px bg-[#272d40]" />
            {[
              { code: "l", label: "Bold" },
              { code: "o", label: "Italic" },
              { code: "n", label: "Underline" },
              { code: "r", label: "Reset" },
            ].map((f) => (
              <button
                key={f.code}
                type="button"
                onClick={() => insertCode(f.code)}
                className="cursor-pointer rounded border border-[#272d40] bg-[#121623] px-2 py-1 text-xs text-slate-200 hover:border-orange-500/45"
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="inline-flex items-center gap-1 text-slate-400">
              <Sparkles className="h-3 w-3 text-orange-300" aria-hidden="true" /> Presets:
            </span>
            {[
              { label: "Amber SMP", value: "\\u00A76\\u00A7lCloudSMP \\u00A78| \\u00A77Survival 1.21\\n\\u00A7eJoin now: \\u00A7fNew Season Live!" },
              { label: "Maintenance", value: "\\u00A7c\\u00A7lServer Maintenance\\n\\u00A77We will be back online shortly." },
              { label: "Clean Emerald", value: "\\u00A7a\\u00A7lSurvival Realm \\u00A78• \\u00A7fJava Edition\\n\\u00A77Custom Plugins & Weekly Backups" },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setMotdDraft(p.value)}
                className="cursor-pointer rounded-full border border-[#272d40] bg-[#0b0e17] px-2.5 py-0.5 text-slate-300 hover:border-orange-500/45 hover:text-white"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <textarea
          ref={inputRef}
          rows={3}
          aria-label="Minecraft server MOTD"
          value={value}
          readOnly={!canEdit}
          onChange={(e) => setMotdDraft(e.target.value)}
          placeholder="\\u00A76\\u00A7lMy Minecraft Server\\n\\u00A77Welcome!"
          className="w-full rounded-xl border border-[#272d40] bg-[#07090f] p-3 font-mono text-xs text-white placeholder:text-slate-600 focus:border-orange-500 focus:outline-none"
        />

        {msg && (
          <p className={`text-xs ${msg.tone === "err" ? "text-rose-300" : "text-orange-300"}`}>
            {msg.text}
          </p>
        )}

        {canEdit && (
          <div className="flex justify-end">
            <Button type="submit" variant="teal" size="sm" disabled={busy}>
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{busy ? "Saving…" : "Save MOTD"}</span>
            </Button>
          </div>
        )}
      </form>
    </Panel>
  );
}

export function InteractiveIconTab({
  serverId,
  exists,
  iconSize,
  loading,
  canEdit,
  onRefresh,
  onPost,
}: {
  serverId: string;
  exists: boolean;
  iconSize: number | null;
  loading: boolean;
  canEdit: boolean;
  onRefresh: () => void;
  onPost: PanelPostFn;
}) {
  const [previewPng, setPreviewPng] = useState<string | null>(null);
  const [fitMode, setFitMode] = useState<"cover" | "contain">("cover");
  const [remoteUrl, setRemoteUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [cacheBust, setCacheBust] = useState(0);
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const renderTo64Png = useCallback((src: string, mode: "cover" | "contain") => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, 64, 64);
      const scale = mode === "cover" ? Math.max(64 / img.width, 64 / img.height) : Math.min(64 / img.width, 64 / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, (64 - w) / 2, (64 - h) / 2, w, h);
      setPreviewPng(canvas.toDataURL("image/png"));
    };
    img.onerror = () => setMsg({ text: "Could not decode selected image.", tone: "err" });
    img.src = src;
  }, []);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") renderTo64Png(reader.result, fitMode);
    };
    reader.readAsDataURL(file);
  }

  async function handleImportUrl(e: React.FormEvent) {
    e.preventDefault();
    if (!remoteUrl.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(
        `/api/servers/${encodeURIComponent(serverId)}/panel?view=fetchRemoteImage&imageUrl=${encodeURIComponent(remoteUrl.trim())}`,
        { cache: "no-store" }
      );
      const json = (await res.json()) as { dataUrl?: string; error?: string };
      if (res.ok && json.dataUrl) {
        renderTo64Png(json.dataUrl, fitMode);
      } else {
        setMsg({ text: json.error || "Could not import remote image.", tone: "err" });
      }
    } catch {
      setMsg({ text: "Failed to fetch remote image.", tone: "err" });
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadIcon() {
    if (!previewPng) return;
    setBusy(true);
    setMsg(null);
    const res = await onPost({ op: "uploadServerIcon", pngBase64: previewPng });
    setBusy(false);
    if (res.ok) {
      setCacheBust((n) => n + 1);
      setMsg({ text: "Uploaded 64x64 server-icon.png to server root.", tone: "ok" });
      onRefresh();
    } else {
      setMsg({ text: res.error || "Could not upload server-icon.png", tone: "err" });
    }
  }

  async function handleDeleteIcon() {
    setBusy(true);
    setMsg(null);
    const res = await onPost({ op: "deleteFiles", root: "/", files: ["server-icon.png"] });
    setBusy(false);
    if (res.ok) {
      setPreviewPng(null);
      setCacheBust((n) => n + 1);
      setMsg({ text: "Removed server-icon.png.", tone: "ok" });
      onRefresh();
    } else {
      setMsg({ text: res.error || "Failed to delete server-icon.png", tone: "err" });
    }
  }

  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23283b] pb-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/30 bg-orange-500/15 text-orange-300">
            <ImageIcon className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg font-semibold text-white">Server Icon Importer</h1>
            <p className="text-xs text-slate-400">
              Auto-convert any PNG/JPG/WebP or remote URL to an exact <code className="font-mono">64×64</code> Minecraft <code className="font-mono">server-icon.png</code>
            </p>
          </div>
        </div>
        <Button type="button" variant="default" size="sm" onClick={onRefresh} disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>Refresh</span>
        </Button>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-[#23283b] bg-[#090b12]/90 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-white">Current Live Icon</span>
            <Badge tone={exists ? "green" : "neutral"}>{exists ? `Active (${formatFileSize(iconSize ?? undefined) || "PNG"})` : "Not Set"}</Badge>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-lg border border-[#272d40] bg-[#07090f]">
              {exists ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={`/api/servers/${encodeURIComponent(serverId)}/panel?view=serverIconImage&t=${cacheBust}`}
                  alt="Current server-icon.png"
                  className="h-16 w-16 object-cover"
                />
              ) : (
                <ImageIcon className="h-6 w-6 text-slate-600" aria-hidden="true" />
              )}
            </div>
            {exists && canEdit && (
              <Button type="button" variant="danger" size="sm" disabled={busy} onClick={() => void handleDeleteIcon()}>
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Remove Icon</span>
              </Button>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#23283b] bg-[#090b12]/90 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-white">New 64×64 Preview</span>
            <div className="flex gap-1 text-xs">
              {(["cover", "contain"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setFitMode(m)}
                  className={`cursor-pointer rounded border px-2 py-0.5 capitalize ${
                    fitMode === m ? "border-orange-500/60 bg-orange-500/20 text-orange-200" : "border-[#272d40] text-slate-400"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-lg border border-orange-500/35 bg-[#07090f]">
              {previewPng ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={previewPng} alt="64x64 preview" className="h-16 w-16" />
              ) : (
                <span className="font-mono text-[10px] text-slate-500">64×64</span>
              )}
            </div>
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} aria-label="Choose image file" />
                <Button type="button" variant="default" size="sm" onClick={() => fileRef.current?.click()}>
                  <Upload className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
                  <span>Choose File</span>
                </Button>
                {previewPng && (
                  <Button type="button" variant="teal" size="sm" disabled={busy} onClick={() => void handleUploadIcon()}>
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{busy ? "Uploading…" : "Apply Icon"}</span>
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {canEdit && (
        <form onSubmit={handleImportUrl} className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input
            type="url"
            aria-label="Import icon from HTTPS image URL"
            value={remoteUrl}
            onChange={(e) => setRemoteUrl(e.target.value)}
            placeholder="Or import from HTTPS image URL (https://...)"
            className="h-9 flex-1 rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-xs text-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
          />
          <Button type="submit" variant="default" size="sm" className="h-9" disabled={busy}>
            <Download className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
            <span>Import URL</span>
          </Button>
        </form>
      )}

      {msg && (
        <p className={`mt-3 text-xs ${msg.tone === "err" ? "text-rose-300" : "text-orange-300"}`}>
          {msg.text}
        </p>
      )}
    </Panel>
  );
}

export function InteractiveVersionsTab({
  serverId,
  startup,
  rootFiles,
  loading,
  canManage,
  onRefresh,
  onPost,
}: {
  serverId: string;
  startup: StartupData | null;
  rootFiles: ProviderItem[] | null;
  loading: boolean;
  canManage: boolean;
  onRefresh: () => void;
  onPost: PanelPostFn;
}) {
  const [project, setProject] = useState<"paper" | "purpur" | "folia" | "velocity" | "vanilla">("paper");
  const [versions, setVersions] = useState<string[]>([]);
  const [selectedVersion, setSelectedVersion] = useState("");
  const [buildInfo, setBuildInfo] = useState<string | number | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dockerDraft, setDockerDraft] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "err" } | null>(null);

  const loadCatalog = useCallback(
    async (proj: string, mcVer = "") => {
      setCatalogLoading(true);
      try {
        const res = await fetch(
          `/api/servers/${encodeURIComponent(serverId)}/panel?view=versionCatalog&project=${encodeURIComponent(proj)}${mcVer ? `&mcVersion=${encodeURIComponent(mcVer)}` : ""}`,
          { cache: "no-store" }
        );
        const json = (await res.json()) as {
          versions?: string[];
          selectedVersion?: string | null;
          build?: string | number | null;
          downloadUrl?: string | null;
          error?: string;
        };
        if (res.ok && json.versions) {
          setVersions(json.versions);
          setSelectedVersion(json.selectedVersion || json.versions[0] || "");
          setBuildInfo(json.build ?? null);
          setDownloadUrl(json.downloadUrl ?? null);
        } else {
          setMsg({ text: json.error || "Could not load version catalog.", tone: "err" });
        }
      } catch {
        setMsg({ text: "Failed to query upstream version catalog.", tone: "err" });
      } finally {
        setCatalogLoading(false);
      }
    },
    [serverId]
  );

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/servers/${encodeURIComponent(serverId)}/panel?view=versionCatalog&project=paper`, {
      cache: "no-store",
    })
      .then((res) => res.json().then((json) => ({ ok: res.ok, json })))
      .then(({ ok, json }) => {
        if (cancelled) return;
        const data = json as {
          versions?: string[];
          selectedVersion?: string | null;
          build?: string | number | null;
          downloadUrl?: string | null;
          error?: string;
        };
        if (ok && data.versions) {
          setVersions(data.versions);
          setSelectedVersion(data.selectedVersion || data.versions[0] || "");
          setBuildInfo(data.build ?? null);
          setDownloadUrl(data.downloadUrl ?? null);
        } else {
          setMsg({ text: data.error || "Could not load version catalog.", tone: "err" });
        }
      })
      .catch(() => {
        if (!cancelled) setMsg({ text: "Failed to query upstream version catalog.", tone: "err" });
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [serverId]);

  const dockerImages = startup?.meta?.docker_images ? Object.entries(startup.meta.docker_images) : [];
  const currentImage = dockerDraft ?? startup?.meta?.docker_image ?? "";
  const jarVar = startup?.data?.find((v) => v.attributes.env_variable === "SERVER_JARFILE");
  const jarFilename = jarVar?.attributes.server_value || jarVar?.attributes.default_value || "server.jar";
  const currentJar = rootFiles?.find((f) => f.attributes.name === jarFilename);

  async function handleInstallJar() {
    if (!downloadUrl) return;
    setBusy(true);
    setMsg(null);
    const res = await onPost({ op: "installServerJar", url: downloadUrl, filename: jarFilename });
    if (res.ok) {
      const mcVar = startup?.data?.find((v) => v.attributes.env_variable === "MINECRAFT_VERSION");
      if (mcVar && selectedVersion) {
        await onPost({ op: "updateVariable", key: "MINECRAFT_VERSION", value: selectedVersion });
      }
      setMsg({ text: `Installed ${project} ${selectedVersion} into /${jarFilename}. Restart server to apply.`, tone: "ok" });
      onRefresh();
    } else {
      setMsg({ text: res.error || "Could not install server JAR.", tone: "err" });
    }
    setBusy(false);
  }

  async function handleSaveJava() {
    if (!currentImage) return;
    setBusy(true);
    setMsg(null);
    const res = await onPost({ op: "setDockerImage", dockerImage: currentImage });
    setBusy(false);
    if (res.ok) {
      setMsg({ text: "Updated Java / Docker runtime image.", tone: "ok" });
      onRefresh();
    } else {
      setMsg({ text: res.error || "Failed to update Java image.", tone: "err" });
    }
  }

  return (
    <div className="space-y-4">
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23283b] pb-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/30 bg-orange-500/15 text-orange-300">
              <Layers className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-lg font-semibold text-white">Server Versions &amp; Java</h1>
              <p className="text-xs text-slate-400">
                Switch Paper, Purpur, Folia, Velocity, or Vanilla builds and Java runtimes directly via Panel API
              </p>
            </div>
          </div>
          <Button type="button" variant="default" size="sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-[#23283b] bg-[#090b12]/90 p-3.5 text-xs">
            <p className="text-slate-400">Active Server JAR</p>
            <p className="mt-1 font-mono text-sm font-semibold text-white">/{jarFilename}</p>
            <p className="mt-0.5 text-slate-400">
              {currentJar
                ? `${formatFileSize(currentJar.attributes.size)} · Modified ${currentJar.attributes.modified_at ? new Date(currentJar.attributes.modified_at).toLocaleDateString() : "recently"}`
                : "File info pending"}
            </p>
          </div>
          <div className="rounded-xl border border-[#23283b] bg-[#090b12]/90 p-3.5 text-xs">
            <p className="text-slate-400">Java / Docker Image</p>
            {dockerImages.length > 0 && canManage ? (
              <div className="mt-1.5 flex gap-2">
                <select
                  aria-label="Select Java Docker image"
                  value={currentImage}
                  onChange={(e) => setDockerDraft(e.target.value)}
                  className="h-8 flex-1 rounded-lg border border-[#272d40] bg-[#07090f] px-2 font-mono text-xs text-white"
                >
                  {dockerImages.map(([label, img]) => (
                    <option key={img} value={img}>
                      {label}
                    </option>
                  ))}
                </select>
                <Button type="button" variant="default" size="sm" disabled={busy} onClick={() => void handleSaveJava()}>
                  Apply
                </Button>
              </div>
            ) : (
              <p className="mt-1 truncate font-mono text-xs text-white">{currentImage || "Managed by panel"}</p>
            )}
          </div>
        </div>

        <div className="mt-4 space-y-3 rounded-xl border border-[#23283b] bg-[#090b12]/90 p-4">
          <div className="flex flex-wrap gap-1.5">
            {(["paper", "purpur", "folia", "velocity", "vanilla"] as const).map((proj) => (
              <button
                key={proj}
                type="button"
                onClick={() => {
                  setProject(proj);
                  void loadCatalog(proj);
                }}
                className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium capitalize transition ${
                  project === proj
                    ? "border-orange-500/60 bg-orange-500/20 text-orange-200"
                    : "border-[#272d40] bg-[#07090f] text-slate-400 hover:text-white"
                }`}
              >
                {proj}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <select
              aria-label="Minecraft version"
              value={selectedVersion}
              disabled={catalogLoading || versions.length === 0}
              onChange={(e) => {
                setSelectedVersion(e.target.value);
                void loadCatalog(project, e.target.value);
              }}
              className="h-9 flex-1 rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white"
            >
              {versions.map((v) => (
                <option key={v} value={v}>
                  {project.toUpperCase()} {v}
                </option>
              ))}
            </select>
            {buildInfo && <Badge tone="teal">Build #{buildInfo}</Badge>}
            {canManage && (
              <Button
                type="button"
                variant="teal"
                size="sm"
                className="h-9 px-4"
                disabled={busy || catalogLoading || !downloadUrl}
                onClick={() => void handleInstallJar()}
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{busy ? "Installing…" : `Install ${project} ${selectedVersion}`}</span>
              </Button>
            )}
          </div>
        </div>

        {msg && (
          <p className={`mt-3 text-xs ${msg.tone === "err" ? "text-rose-300" : "text-orange-300"}`}>
            {msg.text}
          </p>
        )}
      </Panel>
    </div>
  );
}

export type WorldSettingsData = {
  "level-name": string;
  "level-seed": string;
  "level-type": string;
  gamemode: string;
  difficulty: string;
  hardcore: boolean;
  pvp: boolean;
  "allow-nether": boolean;
  "generate-structures": boolean;
  "spawn-monsters": boolean;
  "spawn-animals": boolean;
  "spawn-npcs": boolean;
  "allow-flight": boolean;
  "enable-command-block": boolean;
  "force-gamemode": boolean;
  "max-players": number;
  "view-distance": number;
  "simulation-distance": number;
  "spawn-protection": number;
};

const defaultWorldSettings: WorldSettingsData = {
  "level-name": "world",
  "level-seed": "",
  "level-type": "minecraft:normal",
  gamemode: "survival",
  difficulty: "normal",
  hardcore: false,
  pvp: true,
  "allow-nether": true,
  "generate-structures": true,
  "spawn-monsters": true,
  "spawn-animals": true,
  "spawn-npcs": true,
  "allow-flight": false,
  "enable-command-block": false,
  "force-gamemode": false,
  "max-players": 20,
  "view-distance": 10,
  "simulation-distance": 10,
  "spawn-protection": 16,
};

export function InteractiveWorldSettingsTab({
  data,
  loading,
  canEdit,
  onRefresh,
  onPost,
}: {
  data: WorldSettingsData | null;
  loading: boolean;
  canEdit: boolean;
  onRefresh: () => void;
  onPost: PanelPostFn;
}) {
  const [draft, setDraft] = useState<WorldSettingsData | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const form = draft ?? data ?? defaultWorldSettings;

  function updateField<K extends keyof WorldSettingsData>(key: K, value: WorldSettingsData[K]) {
    setDraft((prev) => ({ ...(prev ?? data ?? defaultWorldSettings), [key]: value }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    setBusy(true);
    setMsg(null);
    const res = await onPost({ op: "saveWorldSettings", settings: form });
    setBusy(false);
    if (res.ok) {
      setDraft(null);
      setMsg({ text: "Saved world settings to server.properties. Restart the server to apply.", tone: "ok" });
      onRefresh();
    } else {
      setMsg({ text: res.error || "Failed to save world settings.", tone: "err" });
    }
  }

  const toggleFields: Array<{ key: keyof WorldSettingsData; label: string; hint: string }> = [
    { key: "pvp", label: "PvP Combat", hint: "Allow player-vs-player damage" },
    { key: "hardcore", label: "Hardcore Mode", hint: "Ban or spectate players on death" },
    { key: "allow-nether", label: "Allow Nether", hint: "Enable Nether dimension portals" },
    { key: "generate-structures", label: "Generate Structures", hint: "Villages, temples, strongholds" },
    { key: "spawn-monsters", label: "Spawn Monsters", hint: "Hostile mobs in the world" },
    { key: "spawn-animals", label: "Spawn Animals", hint: "Passive animals and livestock" },
    { key: "spawn-npcs", label: "Spawn Villagers", hint: "Villagers and wandering traders" },
    { key: "allow-flight", label: "Allow Flight", hint: "Prevent flight kicks in survival" },
    { key: "enable-command-block", label: "Command Blocks", hint: "Allow redstone command blocks" },
    { key: "force-gamemode", label: "Force Gamemode", hint: "Reset player gamemode on join" },
  ];

  return (
    <div className="space-y-4">
      <Panel className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/30 bg-orange-500/15 text-orange-300">
              <Globe className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-lg font-semibold text-white">World Settings</h1>
              <p className="text-xs text-slate-400">
                Configure gameplay, world generation, and performance settings in <code className="font-mono">server.properties</code>
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() => {
              setDraft(null);
              onRefresh();
            }}
            disabled={loading || busy}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
        </div>

        <form onSubmit={handleSave} className="mt-5 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block text-xs font-medium text-slate-300">
              Level Name
              <input
                type="text"
                required
                disabled={!canEdit || busy}
                value={form["level-name"]}
                onChange={(e) => updateField("level-name", e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white focus:border-orange-500 focus:outline-none disabled:opacity-60"
              />
            </label>

            <label className="block text-xs font-medium text-slate-300">
              Level Seed
              <input
                type="text"
                disabled={!canEdit || busy}
                placeholder="(random if empty)"
                value={form["level-seed"]}
                onChange={(e) => updateField("level-seed", e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none disabled:opacity-60"
              />
            </label>

            <label className="block text-xs font-medium text-slate-300">
              World Type
              <select
                disabled={!canEdit || busy}
                value={form["level-type"]}
                onChange={(e) => updateField("level-type", e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#272d40] bg-[#07090f] px-3 text-sm text-white focus:border-orange-500 focus:outline-none disabled:opacity-60"
              >
                <option value="minecraft:normal">Normal</option>
                <option value="minecraft:flat">Superflat</option>
                <option value="minecraft:large_biomes">Large Biomes</option>
                <option value="minecraft:amplified">Amplified</option>
                {!["minecraft:normal", "minecraft:flat", "minecraft:large_biomes", "minecraft:amplified"].includes(
                  form["level-type"]
                ) && <option value={form["level-type"]}>{form["level-type"]}</option>}
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-300">
              Default Gamemode
              <select
                disabled={!canEdit || busy}
                value={form.gamemode}
                onChange={(e) => updateField("gamemode", e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#272d40] bg-[#07090f] px-3 text-sm text-white focus:border-orange-500 focus:outline-none disabled:opacity-60"
              >
                <option value="survival">Survival</option>
                <option value="creative">Creative</option>
                <option value="adventure">Adventure</option>
                <option value="spectator">Spectator</option>
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-300">
              Difficulty
              <select
                disabled={!canEdit || busy}
                value={form.difficulty}
                onChange={(e) => updateField("difficulty", e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#272d40] bg-[#07090f] px-3 text-sm text-white focus:border-orange-500 focus:outline-none disabled:opacity-60"
              >
                <option value="peaceful">Peaceful</option>
                <option value="easy">Easy</option>
                <option value="normal">Normal</option>
                <option value="hard">Hard</option>
              </select>
            </label>

            <label className="block text-xs font-medium text-slate-300">
              Max Players (1–10000)
              <input
                type="number"
                min={1}
                max={10000}
                disabled={!canEdit || busy}
                value={form["max-players"]}
                onChange={(e) => updateField("max-players", Number(e.target.value) || 1)}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white focus:border-orange-500 focus:outline-none disabled:opacity-60"
              />
            </label>

            <label className="block text-xs font-medium text-slate-300">
              View Distance (2–32 chunks)
              <input
                type="number"
                min={2}
                max={32}
                disabled={!canEdit || busy}
                value={form["view-distance"]}
                onChange={(e) => updateField("view-distance", Number(e.target.value) || 2)}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white focus:border-orange-500 focus:outline-none disabled:opacity-60"
              />
            </label>

            <label className="block text-xs font-medium text-slate-300">
              Simulation Distance (3–32 chunks)
              <input
                type="number"
                min={3}
                max={32}
                disabled={!canEdit || busy}
                value={form["simulation-distance"]}
                onChange={(e) => updateField("simulation-distance", Number(e.target.value) || 3)}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white focus:border-orange-500 focus:outline-none disabled:opacity-60"
              />
            </label>

            <label className="block text-xs font-medium text-slate-300">
              Spawn Protection Radius (0–64)
              <input
                type="number"
                min={0}
                max={64}
                disabled={!canEdit || busy}
                value={form["spawn-protection"]}
                onChange={(e) => updateField("spawn-protection", Number(e.target.value) || 0)}
                className="mt-1.5 h-10 w-full rounded-xl border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white focus:border-orange-500 focus:outline-none disabled:opacity-60"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {toggleFields.map(({ key, label, hint }) => {
              const checked = Boolean(form[key]);
              return (
                <label
                  key={key}
                  className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-[#23283b] bg-[#090b12]/90 p-3.5"
                >
                  <div>
                    <p className="text-sm font-medium text-white">{label}</p>
                    <p className="text-[11px] text-slate-400">{hint}</p>
                  </div>
                  <input
                    type="checkbox"
                    disabled={!canEdit || busy}
                    checked={checked}
                    onChange={(e) => updateField(key, e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[#272d40] bg-[#07090f] text-orange-500 focus:ring-orange-500/30"
                  />
                </label>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-slate-400">
              {canEdit
                ? "Changes write to server.properties. Restart your server for new world settings to take effect."
                : "Read-only view: files.edit permission is required to modify world settings."}
            </p>
            {canEdit && (
              <Button type="submit" variant="teal" size="sm" className="h-9 px-4" disabled={busy || loading}>
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{busy ? "Saving…" : "Save World Settings"}</span>
              </Button>
            )}
          </div>
        </form>

        {msg && (
          <p className={`mt-3 text-xs ${msg.tone === "err" ? "text-rose-300" : "text-orange-300"}`}>
            {msg.text}
          </p>
        )}
      </Panel>
    </div>
  );
}
