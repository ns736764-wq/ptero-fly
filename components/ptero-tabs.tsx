"use client";

import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowUpLeft,
  CalendarClock,
  ChevronRight,
  Download,
  Edit3,
  FileCode2,
  FilePlus2,
  FileText,
  Folder,
  FolderPlus,
  Loader2,
  Network,
  Package,
  Play,
  Plus,
  RefreshCw,
  Save,
  Settings,
  Shield,
  Sliders,
  Terminal,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { disconnectServer } from "@/app/actions";
import { CopyButton } from "./copy-button";
import { Badge, Button, Panel, type BadgeTone } from "./ui";
import {
  formatFileSize,
  type ActivityItem,
  type AllocationItem,
  type ProviderItem,
  type ScheduleItem,
  type ServerMeta,
  type StartupData,
  type SubuserItem,
} from "./workspace-views";

export type SafeServer = {
  id: string;
  name: string;
  panel: string;
  identifier: string;
  hasToken: boolean;
  address?: string;
  plan?: string;
  renewal?: string;
  version?: string;
  sftp?: string;
  source?: "env" | "connected";
  role: "owner" | "operator" | "viewer";
};

type PanelPostFn = (body: Record<string, unknown>) => Promise<{ ok: boolean; error?: string; [k: string]: unknown }>;

export function InteractiveFilesTab({
  serverId,
  dir,
  items,
  loading,
  canEdit,
  onNavigate,
  onRefresh,
  onPost,
}: {
  serverId: string;
  dir: string;
  items: ProviderItem[] | null;
  loading: boolean;
  canEdit: boolean;
  onNavigate: (nextDir: string) => void;
  onRefresh: () => void;
  onPost: PanelPostFn;
}) {
  const [editingFile, setEditingFile] = useState<{ path: string; content: string } | null>(null);
  const [openingPath, setOpeningPath] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const [showNewFile, setShowNewFile] = useState(false);
  const [renameTarget, setRenameTarget] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const segments = dir === "/" ? [] : dir.split("/").filter(Boolean);
  const parentDir = dir.split("/").slice(0, -1).join("/") || "/";

  async function openFile(filePath: string) {
    setOpeningPath(filePath);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/servers/${encodeURIComponent(serverId)}/panel?view=fileContent&file=${encodeURIComponent(filePath)}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as { content?: string; error?: string };
      if (!res.ok || typeof data.content !== "string") {
        setFeedback(data.error || "Could not open file");
        return;
      }
      setEditingFile({ path: filePath, content: data.content });
    } catch {
      setFeedback("Failed to load file contents.");
    } finally {
      setOpeningPath(null);
    }
  }

  async function handleSaveFile() {
    if (!editingFile) return;
    setSaving(true);
    setFeedback(null);
    const res = await onPost({ op: "writeFile", file: editingFile.path, content: editingFile.content });
    setSaving(false);
    if (res.ok) {
      setFeedback(`Saved ${editingFile.path}`);
      onRefresh();
    } else {
      setFeedback(res.error || "Failed to save file");
    }
  }

  async function handleCreateFolder(e: React.FormEvent) {
    e.preventDefault();
    const name = newFolderName.trim();
    if (!name) return;
    setSaving(true);
    const res = await onPost({ op: "createFolder", root: dir, name });
    setSaving(false);
    if (res.ok) {
      setNewFolderName("");
      setShowNewFolder(false);
      onRefresh();
    } else {
      setFeedback(res.error || "Could not create folder");
    }
  }

  async function handleCreateFile(e: React.FormEvent) {
    e.preventDefault();
    const name = newFileName.trim();
    if (!name) return;
    const path = dir.replace(/\/$/, "") + "/" + name;
    setNewFileName("");
    setShowNewFile(false);
    setEditingFile({ path, content: "" });
  }

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    if (!renameTarget || !renameValue.trim()) return;
    setSaving(true);
    const res = await onPost({ op: "renameFile", root: dir, from: renameTarget, to: renameValue.trim() });
    setSaving(false);
    if (res.ok) {
      setRenameTarget(null);
      setRenameValue("");
      onRefresh();
    } else {
      setFeedback(res.error || "Rename failed");
    }
  }

  async function handleDelete(name: string) {
    setSaving(true);
    const res = await onPost({ op: "deleteFiles", root: dir, files: [name] });
    setSaving(false);
    if (res.ok) onRefresh();
    else setFeedback(res.error || "Delete failed");
  }

  if (editingFile) {
    return (
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23283b] pb-3">
          <div className="flex items-center gap-2">
            <FileCode2 className="h-4 w-4 text-orange-300" aria-hidden="true" />
            <span className="font-mono text-sm font-semibold text-white">{editingFile.path}</span>
          </div>
          <div className="flex items-center gap-2">
            {canEdit && (
              <Button type="button" variant="teal" size="sm" disabled={saving} onClick={() => void handleSaveFile()}>
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{saving ? "Saving…" : "Save File"}</span>
              </Button>
            )}
            <Button type="button" variant="default" size="sm" onClick={() => setEditingFile(null)}>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Close</span>
            </Button>
          </div>
        </div>
        {feedback && <p className="mt-3 text-xs text-orange-300">{feedback}</p>}
        <textarea
          value={editingFile.content}
          onChange={(e) => setEditingFile({ ...editingFile, content: e.target.value })}
          readOnly={!canEdit}
          spellCheck={false}
          className="mt-3 h-[420px] w-full rounded-xl border border-[#272d40] bg-[#07090f] p-4 font-mono text-xs leading-6 text-slate-100 focus:border-orange-500 focus:outline-none scrollbar"
        />
      </Panel>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 font-mono text-sm text-slate-300">
          <button
            type="button"
            onClick={() => onNavigate("/")}
            className="cursor-pointer rounded-md px-2 py-1 text-slate-400 hover:bg-white/[0.05] hover:text-white"
          >
            / home / container
          </button>
          {segments.map((seg, idx) => {
            const target = "/" + segments.slice(0, idx + 1).join("/");
            return (
              <span key={target} className="inline-flex items-center gap-1">
                <ChevronRight className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => onNavigate(target)}
                  className="cursor-pointer rounded-md px-1.5 py-0.5 hover:bg-white/[0.05] hover:text-orange-300"
                >
                  {seg}
                </button>
              </span>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {dir !== "/" && (
            <Button type="button" variant="default" size="sm" onClick={() => onNavigate(parentDir)}>
              <ArrowUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Up</span>
            </Button>
          )}
          <Button type="button" variant="default" size="sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
          {canEdit && (
            <>
              <Button type="button" variant="default" size="sm" onClick={() => setShowNewFolder((v) => !v)}>
                <FolderPlus className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                <span>New Folder</span>
              </Button>
              <Button type="button" variant="teal" size="sm" onClick={() => setShowNewFile((v) => !v)}>
                <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New File</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
          {feedback}
        </div>
      )}

      {showNewFolder && (
        <form onSubmit={handleCreateFolder} className="flex flex-wrap items-center gap-2 rounded-xl border border-[#23283b] bg-[#0e111a]/90 p-3">
          <input
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Folder name (e.g. datapacks)"
            required
            className="h-9 flex-1 rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-sm text-white"
          />
          <Button type="submit" variant="teal" size="sm" disabled={saving}>Create</Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setShowNewFolder(false)}>Cancel</Button>
        </form>
      )}

      {showNewFile && (
        <form onSubmit={handleCreateFile} className="flex flex-wrap items-center gap-2 rounded-xl border border-[#23283b] bg-[#0e111a]/90 p-3">
          <input
            value={newFileName}
            onChange={(e) => setNewFileName(e.target.value)}
            placeholder="File name (e.g. whitelist.json)"
            required
            className="h-9 flex-1 rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white"
          />
          <Button type="submit" variant="teal" size="sm">Open Editor</Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setShowNewFile(false)}>Cancel</Button>
        </form>
      )}

      {renameTarget && (
        <form onSubmit={handleRename} className="flex flex-wrap items-center gap-2 rounded-xl border border-orange-500/35 bg-[#0e111a]/90 p-3">
          <span className="text-xs text-slate-400">Rename <strong className="text-white">{renameTarget}</strong> to:</span>
          <input
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            required
            className="h-9 flex-1 rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white"
          />
          <Button type="submit" variant="teal" size="sm" disabled={saving}>Save</Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setRenameTarget(null)}>Cancel</Button>
        </form>
      )}

      {loading && !items ? (
        <Panel className="flex items-center justify-center gap-2 py-10 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-orange-300" aria-hidden="true" />
          <span>Loading directory…</span>
        </Panel>
      ) : !items || items.length === 0 ? (
        <Panel>
          <p className="text-center text-sm text-slate-400">
            {items ? "This directory is empty." : "Unable to list files for this directory."}
          </p>
        </Panel>
      ) : (
        <div className="space-y-1.5">
          {items.map(({ attributes: a }, index) => {
            const nextPath = dir.replace(/\/$/, "") + "/" + a.name;
            const size = formatFileSize(a.size ?? a.bytes);
            const isFolder = !a.is_file;
            const isJar = Boolean(a.is_file && /\.jar$/i.test(a.name));
            const isEditable = Boolean(
              a.is_file &&
                /\.(yml|yaml|json|properties|toml|txt|log|cfg|conf|sh|sk|md|env|ini|xml|csv)$/i.test(a.name)
            );
            const isOpening = openingPath === nextPath;
            const clickable = isFolder || isEditable;

            return (
              <div
                key={`${a.name}-${index}`}
                role={clickable ? "button" : undefined}
                tabIndex={clickable ? 0 : undefined}
                onClick={
                  isFolder
                    ? () => onNavigate(nextPath)
                    : isEditable
                      ? () => void openFile(nextPath)
                      : undefined
                }
                onKeyDown={
                  clickable
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          if (isFolder) onNavigate(nextPath);
                          else if (isEditable) void openFile(nextPath);
                        }
                      }
                    : undefined
                }
                className={`flex items-center justify-between gap-3 rounded-xl border border-[#23283b] bg-[#0e111a]/90 px-4 py-2.5 text-sm backdrop-blur-md transition-colors ${
                  clickable
                    ? "cursor-pointer hover:border-orange-500/45 hover:bg-[#131724]"
                    : "hover:border-[#323a54] hover:bg-[#131724]"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  {isFolder ? (
                    <Folder className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                  ) : isJar ? (
                    <Package className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                  ) : isEditable ? (
                    isOpening ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-orange-300" aria-hidden="true" />
                    ) : (
                      <FileCode2 className="h-4 w-4 shrink-0 text-violet-400" aria-hidden="true" />
                    )
                  ) : (
                    <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  )}

                  <span
                    className={`truncate ${
                      isFolder
                        ? "font-medium text-slate-100"
                        : isEditable
                          ? "font-mono text-xs text-slate-100 sm:text-sm"
                          : "font-mono text-xs text-slate-300 sm:text-sm"
                    }`}
                  >
                    {a.name}
                  </span>
                </div>

                <div
                  className="flex shrink-0 items-center gap-2 text-xs text-slate-400 tabular-nums"
                  onClick={(e) => e.stopPropagation()}
                >
                  {a.is_file && size && <span className="hidden font-mono sm:inline">{size}</span>}
                  {isEditable && (
                    <button
                      type="button"
                      onClick={() => void openFile(nextPath)}
                      className="cursor-pointer rounded-md border border-[#272d40] bg-[#131722] px-2 py-1 text-[11px] font-medium text-orange-300 hover:border-orange-500/50 hover:text-orange-200"
                    >
                      {isOpening ? "Opening…" : "Edit"}
                    </button>
                  )}
                  {canEdit && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setRenameTarget(a.name);
                          setRenameValue(a.name);
                        }}
                        aria-label={`Rename ${a.name}`}
                        className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-white"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(a.name)}
                        aria-label={`Delete ${a.name}`}
                        className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function InteractiveBackupsTab({
  serverId,
  items,
  loading,
  canCreate,
  onRefresh,
  onPost,
}: {
  serverId: string;
  items: ProviderItem[] | null;
  loading: boolean;
  canCreate: boolean;
  onRefresh: () => void;
  onPost: PanelPostFn;
}) {
  const [backupName, setBackupName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await onPost({ op: "createBackup", name: backupName.trim() || "Manual backup" });
    setBusy(false);
    if (res.ok) {
      setBackupName("");
      setMsg("Backup started.");
      onRefresh();
    } else {
      setMsg(res.error || "Could not create backup.");
    }
  }

  async function handleDownload(uuid: string) {
    setMsg(null);
    const res = await fetch(
      `/api/servers/${encodeURIComponent(serverId)}/panel?view=backupDownload&uuid=${encodeURIComponent(uuid)}`,
      { cache: "no-store" }
    );
    const data = (await res.json()) as { url?: string; error?: string };
    if (data.url) {
      window.open(data.url, "_blank", "noopener,noreferrer");
    } else {
      setMsg(data.error || "Download URL unavailable.");
    }
  }

  async function handleDelete(uuid: string) {
    setBusy(true);
    const res = await onPost({ op: "deleteBackup", uuid });
    setBusy(false);
    if (res.ok) onRefresh();
    else setMsg(res.error || "Could not delete backup.");
  }

  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23283b] pb-4">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/30 bg-orange-500/15 text-orange-300">
            <Archive className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg font-semibold text-white">Server Backups</h1>
            <p className="text-xs text-slate-400">Create, download, and manage server snapshots</p>
          </div>
        </div>
        <Button type="button" variant="default" size="sm" onClick={onRefresh} disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>Refresh</span>
        </Button>
      </div>

      {canCreate && (
        <form onSubmit={handleCreate} className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input
            value={backupName}
            onChange={(e) => setBackupName(e.target.value)}
            placeholder="Backup label (e.g. Pre-plugin update)"
            className="h-9 flex-1 rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-sm text-white placeholder:text-slate-500"
          />
          <Button type="submit" variant="teal" size="sm" className="h-9 px-4" disabled={busy}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{busy ? "Creating…" : "Create Backup"}</span>
          </Button>
        </form>
      )}

      {msg && <p className="mt-3 text-xs text-orange-300">{msg}</p>}

      {loading && !items ? (
        <div className="mt-4 flex items-center justify-center gap-2 py-8 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-orange-300" aria-hidden="true" />
          <span>Loading backups…</span>
        </div>
      ) : !items || items.length === 0 ? (
        <div className="mt-4 rounded-xl border border-[#23283b] bg-[#090b12] p-6 text-center text-sm text-slate-400">
          No backups stored for this server yet.
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-[#1f2436] overflow-hidden rounded-xl border border-[#23283b] bg-[#090b12]/90">
          {items.map((item, index) => {
            const a = item.attributes as ProviderItem["attributes"] & { uuid?: string };
            const tone: BadgeTone = !a.completed_at ? "amber" : a.is_successful ? "green" : "red";
            const statusText = !a.completed_at ? "In progress" : a.is_successful ? "Completed" : "Failed";
            const size = formatFileSize(a.bytes);
            return (
              <li key={`${a.uuid || a.name}-${index}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="flex min-w-0 items-center gap-3">
                  <Archive className="h-4 w-4 shrink-0 text-orange-300" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-100">{a.name}</p>
                    {a.completed_at && (
                      <p className="text-xs text-slate-400 tabular-nums">{new Date(a.completed_at).toLocaleString()}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {size && <span className="font-mono text-xs text-slate-400 tabular-nums">{size}</span>}
                  <Badge tone={tone}>{statusText}</Badge>
                  {a.uuid && a.is_successful && (
                    <Button type="button" variant="default" size="sm" onClick={() => void handleDownload(a.uuid!)}>
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Download</span>
                    </Button>
                  )}
                  {a.uuid && canCreate && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => void handleDelete(a.uuid!)} aria-label={`Delete ${a.name}`}>
                      <Trash2 className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

export function InteractiveSchedulesTab({
  schedules,
  loading,
  canEdit,
  onRefresh,
  onPost,
}: {
  schedules: ScheduleItem[] | null;
  loading: boolean;
  canEdit: boolean;
  onRefresh: () => void;
  onPost: PanelPostFn;
}) {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [minute, setMinute] = useState("0");
  const [hour, setHour] = useState("12");
  const [dayOfWeek, setDayOfWeek] = useState("*");
  const [busy, setBusy] = useState(false);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const res = await onPost({ op: "createSchedule", name: name.trim(), minute, hour, day_of_week: dayOfWeek });
    setBusy(false);
    if (res.ok) {
      setName("");
      setShowCreate(false);
      onRefresh();
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Automated Schedules</h1>
          <p className="text-xs text-slate-400">Create, run, and manage cron tasks directly in Ptero-fly</p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="default" size="sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
          {canEdit && (
            <Button type="button" variant="teal" size="sm" onClick={() => setShowCreate((v) => !v)}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create Schedule</span>
            </Button>
          )}
        </div>
      </div>

      {showCreate && (
        <Panel>
          <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 sm:grid-cols-5">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Schedule name"
              required
              className="h-9 rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-sm text-white sm:col-span-2"
            />
            <input
              value={minute}
              onChange={(e) => setMinute(e.target.value)}
              placeholder="Minute (0)"
              className="h-9 rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white"
            />
            <input
              value={hour}
              onChange={(e) => setHour(e.target.value)}
              placeholder="Hour (12)"
              className="h-9 rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white"
            />
            <input
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(e.target.value)}
              placeholder="Weekday (* or MON)"
              className="h-9 rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white"
            />
            <div className="flex gap-2 sm:col-span-5">
              <Button type="submit" variant="teal" size="sm" disabled={busy}>Save Schedule</Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowCreate(false)}>Cancel</Button>
            </div>
          </form>
        </Panel>
      )}

      {loading && !schedules ? (
        <Panel className="flex items-center justify-center gap-2 py-8 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-orange-300" aria-hidden="true" />
          <span>Loading schedules…</span>
        </Panel>
      ) : !schedules || schedules.length === 0 ? (
        <Panel>
          <p className="text-center text-sm text-slate-400">No automated schedules configured yet.</p>
        </Panel>
      ) : (
        <div className="space-y-2.5">
          {schedules.map(({ attributes: s }) => (
            <div
              key={s.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-[#23283b] bg-[#0e111a]/90 p-4 backdrop-blur-md lg:flex-row lg:items-center"
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#272d40] bg-[#141926] text-orange-300">
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-semibold text-white">{s.name}</p>
                  <p className="text-xs text-slate-400">
                    Last run: {s.last_run_at ? new Date(s.last_run_at).toLocaleString() : "never"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 font-mono text-xs tabular-nums">
                {[
                  ["MIN", s.cron.minute],
                  ["HR", s.cron.hour],
                  ["DOM", s.cron.day_of_month],
                  ["MON", s.cron.month],
                  ["DOW", s.cron.day_of_week],
                ].map(([label, val]) => (
                  <div key={label} className="text-center">
                    <p className="text-sm font-semibold text-white">{val}</p>
                    <p className="text-[10px] text-slate-500">{label}</p>
                  </div>
                ))}
                <Badge tone={s.is_active ? "green" : "neutral"}>{s.is_active ? "ACTIVE" : "INACTIVE"}</Badge>
                {canEdit && (
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      onClick={() => void onPost({ op: "executeSchedule", scheduleId: s.id }).then(onRefresh)}
                    >
                      <Play className="h-3 w-3" aria-hidden="true" />
                      <span>Run</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void onPost({ op: "deleteSchedule", scheduleId: s.id }).then(onRefresh)}
                      aria-label={`Delete ${s.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function InteractiveNetworkTab({
  allocations,
  address,
  loading,
  canEdit,
  onRefresh,
  onPost,
}: {
  allocations: AllocationItem[] | null;
  address?: string;
  loading: boolean;
  canEdit: boolean;
  onRefresh: () => void;
  onPost: PanelPostFn;
}) {
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Network Allocations</h1>
          <p className="text-xs text-slate-400">Manage server hostnames, ports, and primary join IP</p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="default" size="sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
          {canEdit && (
            <Button
              type="button"
              variant="teal"
              size="sm"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void onPost({ op: "createAllocation" }).finally(() => {
                  setBusy(false);
                  onRefresh();
                });
              }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create Allocation</span>
            </Button>
          )}
        </div>
      </div>

      {loading && !allocations ? (
        <Panel className="flex items-center justify-center gap-2 py-8 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-orange-300" aria-hidden="true" />
          <span>Loading network allocations…</span>
        </Panel>
      ) : allocations && allocations.length > 0 ? (
        <div className="space-y-2.5">
          {allocations.map(({ attributes: alloc }) => {
            const host = alloc.ip_alias || alloc.ip;
            const full = `${host}:${alloc.port}`;
            return (
              <div
                key={alloc.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#23283b] bg-[#0e111a]/90 p-4 backdrop-blur-md"
              >
                <div className="flex flex-wrap items-center gap-5">
                  <Network className="h-5 w-5 text-orange-300" aria-hidden="true" />
                  <div>
                    <p className="font-mono text-sm font-semibold text-white">{host}</p>
                    <p className="text-[10px] uppercase tracking-wider text-slate-500">Hostname</p>
                  </div>
                  <div>
                    <p className="font-mono text-sm font-semibold text-white tabular-nums">{alloc.port}</p>
                    <p className="text-[10px] uppercase tracking-wider text-slate-500">Port</p>
                  </div>
                  {alloc.notes && (
                    <span className="rounded-lg border border-[#23283b] bg-[#090b12] px-2.5 py-1 text-xs text-slate-300">
                      {alloc.notes}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <CopyButton value={full} label={`allocation ${full}`} compact />
                  {alloc.is_default ? (
                    <Badge tone="teal">Primary</Badge>
                  ) : (
                    canEdit && (
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        onClick={() => void onPost({ op: "setPrimaryAllocation", allocationId: alloc.id }).then(onRefresh)}
                      >
                        Make Primary
                      </Button>
                    )
                  )}
                  {canEdit && (
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      disabled={alloc.is_default || deletingId === alloc.id}
                      title={
                        alloc.is_default
                          ? "Primary allocation cannot be deleted"
                          : `Delete allocation ${full}`
                      }
                      aria-label={`Delete allocation ${full}`}
                      onClick={() => {
                        if (alloc.is_default) return;
                        setDeletingId(alloc.id);
                        void onPost({ op: "deleteAllocation", allocationId: alloc.id }).finally(() => {
                          setDeletingId(null);
                          onRefresh();
                        });
                      }}
                    >
                      {deletingId === alloc.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-400" aria-hidden="true" />
                      ) : (
                        <Trash2
                          className={`h-3.5 w-3.5 ${alloc.is_default ? "text-slate-600" : "text-rose-400"}`}
                          aria-hidden="true"
                        />
                      )}
                      <span>Delete</span>
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Panel>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wider text-slate-400">Configured Join Address</p>
              <p className="mt-1 font-mono text-base font-semibold text-white">{address || "Unavailable"}</p>
            </div>
            {address && <CopyButton value={address} label="join address" />}
          </div>
        </Panel>
      )}
    </div>
  );
}

export function InteractiveStartupTab({
  startup,
  fallbackInvocation,
  fallbackVersion,
  loading,
  canEdit,
  onRefresh,
  onPost,
}: {
  startup: StartupData | null;
  fallbackInvocation?: string;
  fallbackVersion?: string;
  loading: boolean;
  canEdit: boolean;
  onRefresh: () => void;
  onPost: PanelPostFn;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);

  const cmd = startup?.meta?.startup_command || fallbackInvocation;
  const dockerImage = startup?.meta?.docker_image;
  const vars = startup?.data;

  async function saveVar(key: string, currentVal: string) {
    setSavingKey(key);
    setSavedKey(null);
    const value = drafts[key] ?? currentVal;
    const res = await onPost({ op: "updateVariable", key, value });
    setSavingKey(null);
    if (res.ok) {
      setSavedKey(key);
      onRefresh();
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Terminal className="h-4 w-4 text-orange-300" aria-hidden="true" />
            <span>Startup Command</span>
          </div>
          <div className="mt-3 rounded-xl border border-[#23283b] bg-[#07090f] p-4 font-mono text-xs leading-relaxed text-emerald-300">
            {cmd || "Loading startup command…"}
          </div>
        </Panel>

        <Panel>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
            <Sliders className="h-4 w-4 text-violet-300" aria-hidden="true" />
            <span>Docker Image</span>
          </div>
          <div className="mt-3 rounded-xl border border-[#23283b] bg-[#07090f] px-3.5 py-2.5 font-mono text-xs text-slate-200">
            {dockerImage || "Managed by container egg"}
          </div>
          {fallbackVersion && (
            <p className="mt-2.5 text-xs text-slate-400">
              Minecraft build: <span className="text-slate-200">{fallbackVersion}</span>
            </p>
          )}
        </Panel>
      </div>

      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-white">Startup Variables</h2>
        <Button type="button" variant="default" size="sm" onClick={onRefresh} disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>Refresh</span>
        </Button>
      </div>

      {loading && !vars ? (
        <Panel className="flex items-center justify-center gap-2 py-8 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-orange-300" aria-hidden="true" />
          <span>Loading startup variables…</span>
        </Panel>
      ) : vars && vars.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {vars.map(({ attributes: v }) => {
            const current = drafts[v.env_variable] ?? v.server_value ?? v.default_value ?? "";
            return (
              <Panel key={v.env_variable} className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">{v.name}</p>
                  {savedKey === v.env_variable && <Badge tone="green">Saved</Badge>}
                </div>
                <div className="mt-2 flex gap-2">
                  <input
                    value={current}
                    readOnly={!canEdit}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [v.env_variable]: e.target.value }))}
                    className="h-9 flex-1 rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white focus:border-orange-500 focus:outline-none"
                  />
                  {canEdit && (
                    <Button
                      type="button"
                      variant="teal"
                      size="sm"
                      disabled={savingKey === v.env_variable}
                      onClick={() => void saveVar(v.env_variable, current)}
                    >
                      {savingKey === v.env_variable ? "..." : "Save"}
                    </Button>
                  )}
                </div>
                {v.description && <p className="mt-2 text-xs text-slate-400">{v.description}</p>}
              </Panel>
            );
          })}
        </div>
      ) : (
        <Panel>
          <p className="text-sm text-slate-400">Startup variables are restricted for this API key.</p>
        </Panel>
      )}
    </div>
  );
}

export function InteractiveSettingsTab({
  server,
  meta,
  startup,
  canEdit,
  onPost,
  onRenamed,
  onRefresh,
}: {
  server: SafeServer;
  meta: ServerMeta | null;
  startup?: StartupData | null;
  canEdit: boolean;
  onPost: PanelPostFn;
  onRenamed: (newName: string) => void;
  onRefresh?: () => void;
}) {
  const [name, setName] = useState(meta?.attributes?.name || server.name);
  const [description, setDescription] = useState(meta?.attributes?.description || "");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const dockerImages = startup?.meta?.docker_images ? Object.entries(startup.meta.docker_images) : [];
  const [selectedImage, setSelectedImage] = useState(startup?.meta?.docker_image || "");
  const [savingImage, setSavingImage] = useState(false);
  const [imageMsg, setImageMsg] = useState<string | null>(null);

  const [confirmReinstall, setConfirmReinstall] = useState(false);
  const [reinstalling, setReinstalling] = useState(false);
  const [reinstallMsg, setReinstallMsg] = useState<string | null>(null);

  const sftpIp = meta?.attributes?.sftp_details?.ip;
  const sftpPort = meta?.attributes?.sftp_details?.port;
  const sftpUrl = sftpIp && sftpPort ? `sftp://${sftpIp}:${sftpPort}` : server.sftp ? `sftp://${server.sftp}` : undefined;

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setMsg(null);
    const res = await onPost({ op: "renameServer", name: name.trim(), description: description.trim() });
    setSaving(false);
    if (res.ok) {
      setMsg("Server details updated.");
      onRenamed(name.trim());
    } else {
      setMsg(res.error || "Failed to update server details.");
    }
  }

  async function handleSaveDockerImage(e: React.FormEvent) {
    e.preventDefault();
    const img = selectedImage || startup?.meta?.docker_image || "";
    if (!img) return;
    setSavingImage(true);
    setImageMsg(null);
    const res = await onPost({ op: "setDockerImage", dockerImage: img });
    setSavingImage(false);
    if (res.ok) {
      setImageMsg("Runtime Docker image updated.");
      onRefresh?.();
    } else {
      setImageMsg(res.error || "Failed to update Docker image.");
    }
  }

  async function handleReinstall() {
    setReinstalling(true);
    setReinstallMsg(null);
    const res = await onPost({ op: "reinstallServer" });
    setReinstalling(false);
    setConfirmReinstall(false);
    if (res.ok) {
      setReinstallMsg("Server reinstall queued. Check Console for progress.");
    } else {
      setReinstallMsg(res.error || "Failed to trigger server reinstall.");
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Panel>
        <div className="flex items-center gap-2 border-b border-[#23283b] pb-3">
          <Settings className="h-4 w-4 text-orange-300" aria-hidden="true" />
          <h2 className="text-base font-semibold text-white">SFTP Details</h2>
        </div>

        <div className="mt-4 space-y-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Server Address</p>
            <div className="mt-1 flex items-center justify-between gap-2 rounded-xl border border-[#23283b] bg-[#090b12] px-3.5 py-2.5">
              <span className="truncate font-mono text-sm text-slate-100">{sftpUrl || "Unavailable"}</span>
              {sftpUrl && <CopyButton value={sftpUrl} label="SFTP address" compact />}
            </div>
          </div>
          <p className="text-xs text-slate-400">
            Connect with FileZilla or WinSCP using your panel password.
          </p>
        </div>
      </Panel>

      <Panel>
        <div className="flex items-center gap-2 border-b border-[#23283b] pb-3">
          <Edit3 className="h-4 w-4 text-violet-300" aria-hidden="true" />
          <h2 className="text-base font-semibold text-white">Server Details</h2>
        </div>

        <form onSubmit={handleRename} className="mt-4 space-y-3">
          <label className="block text-xs font-medium text-slate-300">
            Server Name
            <input
              value={name}
              readOnly={!canEdit}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-sm text-white"
            />
          </label>
          <label className="block text-xs font-medium text-slate-300">
            Description
            <input
              value={description}
              readOnly={!canEdit}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional server notes"
              className="mt-1 h-9 w-full rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-sm text-white"
            />
          </label>
          {msg && <p className="text-xs text-orange-300">{msg}</p>}
          {canEdit && (
            <Button type="submit" variant="teal" size="sm" disabled={saving}>
              {saving ? "Saving…" : "Save Details"}
            </Button>
          )}
        </form>
      </Panel>

      <Panel>
        <div className="flex items-center gap-2 border-b border-[#23283b] pb-3">
          <Shield className="h-4 w-4 text-emerald-300" aria-hidden="true" />
          <h2 className="text-base font-semibold text-white">Debug Information</h2>
        </div>
        <dl className="mt-3 divide-y divide-[#1f2436] text-sm">
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-slate-400">Node</dt>
            <dd className="font-mono text-white">{meta?.attributes?.node || "Unavailable"}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-slate-400">Server ID</dt>
            <dd className="font-mono text-xs text-white">{meta?.attributes?.uuid || server.identifier}</dd>
          </div>
        </dl>
      </Panel>

      {dockerImages.length > 0 && (
        <Panel>
          <div className="flex items-center gap-2 border-b border-[#23283b] pb-3">
            <Sliders className="h-4 w-4 text-sky-300" aria-hidden="true" />
            <h2 className="text-base font-semibold text-white">Application &amp; Runtime</h2>
          </div>
          <form onSubmit={handleSaveDockerImage} className="mt-4 space-y-3">
            <label className="block text-xs font-medium text-slate-300">
              Docker / Java Image
              <select
                value={selectedImage || startup?.meta?.docker_image || ""}
                disabled={!canEdit}
                onChange={(e) => setSelectedImage(e.target.value)}
                className="mt-1.5 h-9 w-full cursor-pointer rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-xs text-white disabled:opacity-60"
              >
                {dockerImages.map(([label, img]) => (
                  <option key={img} value={img}>
                    {label} ({img})
                  </option>
                ))}
              </select>
            </label>
            {imageMsg && <p className="text-xs text-orange-300">{imageMsg}</p>}
            {canEdit && (
              <Button type="submit" variant="teal" size="sm" disabled={savingImage}>
                {savingImage ? "Updating…" : "Update Runtime"}
              </Button>
            )}
          </form>
        </Panel>
      )}

      {canEdit && (
        <Panel className="border-rose-500/30">
          <div className="flex items-center gap-2 border-b border-rose-500/20 pb-3">
            <AlertTriangle className="h-4 w-4 text-rose-400" aria-hidden="true" />
            <h2 className="text-base font-semibold text-white">Danger Zone — Reinstall Server</h2>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-400">
            Reinstalling runs the egg install script again. Some files may be overwritten or reset depending on your server egg.
          </p>
          {reinstallMsg && <p className="mt-2 text-xs text-amber-300">{reinstallMsg}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {!confirmReinstall ? (
              <Button type="button" variant="danger" size="sm" onClick={() => setConfirmReinstall(true)}>
                Reinstall Server
              </Button>
            ) : (
              <>
                <Button type="button" variant="danger" size="sm" disabled={reinstalling} onClick={() => void handleReinstall()}>
                  {reinstalling ? "Reinstalling…" : "Confirm Reinstall"}
                </Button>
                <Button type="button" variant="default" size="sm" onClick={() => setConfirmReinstall(false)}>
                  Cancel
                </Button>
              </>
            )}
          </div>
        </Panel>
      )}

      {server.source === "connected" && (
        <Panel>
          <h2 className="text-base font-semibold text-white">Workspace Connection</h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Disconnect this server from your Ptero-fly workspace without modifying or deleting anything on your Pterodactyl host.
          </p>
          <form action={disconnectServer} className="mt-4">
            <input type="hidden" name="id" value={server.id} />
            <Button type="submit" variant="danger" size="sm">
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Disconnect Server</span>
            </Button>
          </form>
        </Panel>
      )}
    </div>
  );
}

function formatActivityMeta(event: string, properties?: Record<string, unknown>) {
  const map: Record<string, { title: string; tone: BadgeTone }> = {
    "server:power.start": { title: "Instance started", tone: "green" },
    "server:power.restart": { title: "Instance restarted", tone: "amber" },
    "server:power.stop": { title: "Instance stopped", tone: "neutral" },
    "server:power.kill": { title: "Instance killed", tone: "red" },
    "server:console.command": { title: "Console command executed", tone: "neutral" },
    "server:file.write": { title: "File saved", tone: "neutral" },
    "server:file.read": { title: "File viewed", tone: "neutral" },
    "server:file.delete": { title: "File removed", tone: "red" },
    "server:file.rename": { title: "File renamed", tone: "neutral" },
    "server:file.create-directory": { title: "Directory created", tone: "green" },
    "server:backup.create": { title: "Backup created", tone: "green" },
    "server:backup.delete": { title: "Backup deleted", tone: "red" },
    "server:backup.download": { title: "Backup downloaded", tone: "neutral" },
    "server:schedule.create": { title: "Schedule created", tone: "green" },
    "server:schedule.execute": { title: "Schedule triggered", tone: "amber" },
    "server:schedule.delete": { title: "Schedule deleted", tone: "red" },
    "server:subuser.create": { title: "Subuser invited", tone: "green" },
    "server:subuser.update": { title: "Subuser permissions updated", tone: "amber" },
    "server:subuser.delete": { title: "Subuser removed", tone: "red" },
    "server:settings.rename": { title: "Server renamed", tone: "neutral" },
    "server:settings.reinstall": { title: "Server reinstalled", tone: "amber" },
    "server:startup.edit": { title: "Startup variable updated", tone: "amber" },
  };
  const info = map[event] || { title: event, tone: "neutral" as BadgeTone };
  const fileDetail =
    (typeof properties?.file === "string" && properties.file) ||
    (typeof properties?.directory === "string" && properties.directory) ||
    (Array.isArray(properties?.files) && properties.files.map(String).join(", ")) ||
    (typeof properties?.email === "string" && properties.email) ||
    (typeof properties?.name === "string" && properties.name) ||
    (typeof properties?.command === "string" && properties.command) ||
    "";
  return { ...info, detail: fileDetail };
}

function relativeTime(iso: string) {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function InteractiveActivityTab({
  items,
  loading,
  onRefresh,
}: {
  items: ActivityItem[] | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-white">Audit Log</h1>
          <p className="text-xs text-slate-400">Timeline of power, file, plugin, schedule, and subuser events</p>
        </div>
        <Button type="button" variant="default" size="sm" onClick={onRefresh} disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>Refresh</span>
        </Button>
      </div>

      {loading && !items ? (
        <Panel className="flex items-center justify-center gap-2 py-8 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-orange-300" aria-hidden="true" />
          <span>Loading audit log…</span>
        </Panel>
      ) : !items || items.length === 0 ? (
        <Panel>
          <p className="text-center text-sm text-slate-400">
            {items ? "No recent activity recorded." : "Activity log unavailable for this API key (requires activity.read)."}
          </p>
        </Panel>
      ) : (
        <div className="relative space-y-4 pl-6 before:absolute before:bottom-3 before:left-2.5 before:top-3 before:w-px before:bg-[#23283b]">
          {items.map(({ attributes: a }, idx) => {
            const meta = formatActivityMeta(a.event, a.properties);
            return (
              <div key={`${a.timestamp}-${idx}`} className="relative flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#23283b] bg-[#0e111a]/90 px-4 py-3 text-sm backdrop-blur-md">
                <span className="absolute -left-6 top-4 inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#272d40] bg-[#090b12] text-orange-300">
                  <Activity className="h-3 w-3" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-semibold text-white">{meta.title}</p>
                    <Badge tone={meta.tone}>{a.event}</Badge>
                  </div>
                  {meta.detail && (
                    <p className="mt-1 truncate font-mono text-xs text-slate-300">{meta.detail}</p>
                  )}
                  <p className="mt-1 text-[11px] text-slate-400">
                    {relativeTime(a.timestamp)} · {new Date(a.timestamp).toLocaleString()}
                    {a.ip ? ` · ${a.ip}` : ""}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const SUBUSER_PRESETS: Record<"operator" | "developer" | "viewer", { label: string; perms: string[] }> = {
  operator: {
    label: "Operator (Console, Power & Backups)",
    perms: [
      "control.console",
      "control.start",
      "control.stop",
      "control.restart",
      "backup.read",
      "backup.create",
      "activity.read",
    ],
  },
  developer: {
    label: "Developer (Files, Plugins, Startup & Console)",
    perms: [
      "control.console",
      "control.start",
      "control.restart",
      "file.read",
      "file.read-content",
      "file.create",
      "file.update",
      "file.delete",
      "startup.read",
      "startup.update",
      "activity.read",
    ],
  },
  viewer: {
    label: "Read-only (View Files, Backups & Activity)",
    perms: ["file.read", "file.read-content", "backup.read", "allocation.read", "startup.read", "activity.read"],
  },
};

export function InteractiveSubusersTab({
  subusers,
  loading,
  canManage,
  onRefresh,
  onPost,
}: {
  subusers: SubuserItem[] | null;
  loading: boolean;
  canManage: boolean;
  onRefresh: () => void;
  onPost: PanelPostFn;
}) {
  const [showInvite, setShowInvite] = useState(false);
  const [email, setEmail] = useState("");
  const [preset, setPreset] = useState<"operator" | "developer" | "viewer">("operator");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: "green" | "red" } | null>(null);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    setFeedback(null);
    const res = await onPost({
      op: "createSubuser",
      email: email.trim(),
      permissions: SUBUSER_PRESETS[preset].perms,
    });
    setSubmitting(false);
    if (res.ok) {
      setEmail("");
      setShowInvite(false);
      setFeedback({ text: "Subuser invited on Pterodactyl.", tone: "green" });
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Failed to invite subuser.", tone: "red" });
    }
  }

  async function handleRemove(uuid: string, userEmail: string) {
    setFeedback(null);
    const res = await onPost({ op: "deleteSubuser", uuid });
    if (res.ok) {
      setFeedback({ text: `Removed subuser ${userEmail}.`, tone: "green" });
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Failed to remove subuser.", tone: "red" });
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold text-white">Subusers</h1>
          <p className="text-xs text-slate-400">Invite teammates via their Pterodactyl panel email and manage permissions</p>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="default" size="sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
          {canManage && (
            <Button type="button" variant="teal" size="sm" onClick={() => setShowInvite((v) => !v)}>
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Invite user</span>
            </Button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-3.5 py-2.5 text-xs ${
            feedback.tone === "green"
              ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
              : "border-rose-500/35 bg-rose-500/10 text-rose-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {showInvite && canManage && (
        <Panel>
          <form onSubmit={handleInvite} className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <label className="block text-xs text-slate-300 md:col-span-5">
              Panel User Email
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="teammate@example.com"
                className="mt-1 h-9 w-full rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-sm text-white"
              />
            </label>
            <label className="block text-xs text-slate-300 md:col-span-5">
              Permission Preset
              <select
                value={preset}
                onChange={(e) => setPreset(e.target.value as "operator" | "developer" | "viewer")}
                className="mt-1 h-9 w-full cursor-pointer rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-xs text-white"
              >
                <option value="operator">{SUBUSER_PRESETS.operator.label}</option>
                <option value="developer">{SUBUSER_PRESETS.developer.label}</option>
                <option value="viewer">{SUBUSER_PRESETS.viewer.label}</option>
              </select>
            </label>
            <div className="flex items-end md:col-span-2">
              <Button type="submit" variant="teal" size="sm" className="h-9 w-full" disabled={submitting}>
                {submitting ? "Inviting…" : "Send Invite"}
              </Button>
            </div>
          </form>
        </Panel>
      )}

      {loading && !subusers ? (
        <Panel className="flex items-center justify-center gap-2 py-8 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-orange-300" aria-hidden="true" />
          <span>Loading subusers…</span>
        </Panel>
      ) : !subusers ? (
        <Panel>
          <p className="text-center text-sm text-slate-400">
            Subuser list unavailable for this API key (requires <code className="font-mono text-slate-300">user.read</code>).
          </p>
        </Panel>
      ) : subusers.length === 0 ? (
        <Panel className="py-10 text-center">
          <Users className="mx-auto h-7 w-7 text-slate-500" aria-hidden="true" />
          <p className="mt-2 text-sm text-slate-300">No subusers added yet</p>
          <p className="mt-0.5 text-xs text-slate-500">Click Invite user to share access with a teammate.</p>
        </Panel>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#23283b] bg-[#0e111a]/90 backdrop-blur-md">
          <div className="divide-y divide-[#1c2030]">
            {subusers.map(({ attributes: u }) => (
              <div key={u.uuid} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-semibold text-white">{u.email}</span>
                    <Badge tone={u["2fa_enabled"] ? "green" : "amber"}>
                      {u["2fa_enabled"] ? "2FA On" : "No 2FA"}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">
                    @{u.username} · {u.permissions.length} permission{u.permissions.length === 1 ? "" : "s"}
                  </p>
                </div>
                {canManage && (
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() => void handleRemove(u.uuid, u.email)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Remove</span>
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
