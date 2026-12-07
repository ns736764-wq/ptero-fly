"use client";

import { useState } from "react";
import {
  Activity,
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
  const [fileLoading, setFileLoading] = useState(false);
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
    setFileLoading(true);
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
      setFileLoading(false);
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
            <FileCode2 className="h-4 w-4 text-teal-300" aria-hidden="true" />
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
        {feedback && <p className="mt-3 text-xs text-teal-300">{feedback}</p>}
        <textarea
          value={editingFile.content}
          onChange={(e) => setEditingFile({ ...editingFile, content: e.target.value })}
          readOnly={!canEdit}
          spellCheck={false}
          className="mt-3 h-[420px] w-full rounded-xl border border-[#272d40] bg-[#07090f] p-4 font-mono text-xs leading-6 text-slate-100 focus:border-teal-500 focus:outline-none scrollbar"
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
                  className="cursor-pointer rounded-md px-1.5 py-0.5 hover:bg-white/[0.05] hover:text-teal-300"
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
        <form onSubmit={handleRename} className="flex flex-wrap items-center gap-2 rounded-xl border border-teal-500/35 bg-[#0e111a]/90 p-3">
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

      {(loading || fileLoading) && !items ? (
        <Panel className="flex items-center justify-center gap-2 py-10 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-teal-300" aria-hidden="true" />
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
            const isJar = a.is_file && /\.jar$/i.test(a.name);
            const isEditable =
              a.is_file && /\.(yml|yaml|json|properties|toml|txt|log|cfg|conf|sh|sk|md|env)$/i.test(a.name);

            return (
              <div
                key={`${a.name}-${index}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#23283b] bg-[#0e111a]/90 px-4 py-2.5 text-sm backdrop-blur-md transition-colors hover:border-[#323a54] hover:bg-[#131724]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {!a.is_file ? (
                    <Folder className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                  ) : isJar ? (
                    <Package className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                  ) : isEditable ? (
                    <FileCode2 className="h-4 w-4 shrink-0 text-violet-400" aria-hidden="true" />
                  ) : (
                    <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  )}

                  {!a.is_file ? (
                    <button
                      type="button"
                      onClick={() => onNavigate(nextPath)}
                      className="cursor-pointer truncate font-medium text-slate-100 hover:text-teal-300"
                    >
                      {a.name}
                    </button>
                  ) : isEditable ? (
                    <button
                      type="button"
                      onClick={() => void openFile(nextPath)}
                      className="cursor-pointer truncate font-mono text-xs text-slate-100 hover:text-teal-300 sm:text-sm"
                    >
                      {a.name}
                    </button>
                  ) : (
                    <span className="truncate font-mono text-xs text-slate-300 sm:text-sm">{a.name}</span>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-3 text-xs text-slate-400 tabular-nums">
                  {a.is_file && size && <span className="hidden font-mono sm:inline">{size}</span>}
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
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-teal-500/30 bg-teal-500/15 text-teal-300">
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

      {msg && <p className="mt-3 text-xs text-teal-300">{msg}</p>}

      {loading && !items ? (
        <div className="mt-4 flex items-center justify-center gap-2 py-8 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-teal-300" aria-hidden="true" />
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
                  <Archive className="h-4 w-4 shrink-0 text-teal-300" aria-hidden="true" />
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
          <Loader2 className="h-4 w-4 animate-spin text-teal-300" aria-hidden="true" />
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
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#272d40] bg-[#141926] text-teal-300">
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
          <Loader2 className="h-4 w-4 animate-spin text-teal-300" aria-hidden="true" />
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
                  <Network className="h-5 w-5 text-teal-300" aria-hidden="true" />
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
            <Terminal className="h-4 w-4 text-teal-300" aria-hidden="true" />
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
          <Loader2 className="h-4 w-4 animate-spin text-teal-300" aria-hidden="true" />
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
                    className="h-9 flex-1 rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white focus:border-teal-500 focus:outline-none"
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
  canEdit,
  onPost,
  onRenamed,
}: {
  server: SafeServer;
  meta: ServerMeta | null;
  canEdit: boolean;
  onPost: PanelPostFn;
  onRenamed: (newName: string) => void;
}) {
  const [name, setName] = useState(meta?.attributes?.name || server.name);
  const [description, setDescription] = useState(meta?.attributes?.description || "");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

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

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Panel>
        <div className="flex items-center gap-2 border-b border-[#23283b] pb-3">
          <Settings className="h-4 w-4 text-teal-300" aria-hidden="true" />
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
          {msg && <p className="text-xs text-teal-300">{msg}</p>}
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
          <h1 className="text-lg font-semibold text-white">Server Activity</h1>
          <p className="text-xs text-slate-400">Recent power, console, file, and schedule events</p>
        </div>
        <Button type="button" variant="default" size="sm" onClick={onRefresh} disabled={loading}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          <span>Refresh</span>
        </Button>
      </div>

      {loading && !items ? (
        <Panel className="flex items-center justify-center gap-2 py-8 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-teal-300" aria-hidden="true" />
          <span>Loading activity…</span>
        </Panel>
      ) : !items || items.length === 0 ? (
        <Panel>
          <p className="text-center text-sm text-slate-400">
            {items ? "No recent activity recorded." : "Activity log unavailable for this API key."}
          </p>
        </Panel>
      ) : (
        <div className="space-y-2">
          {items.map(({ attributes: a }, idx) => (
            <div
              key={`${a.timestamp}-${idx}`}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#23283b] bg-[#0e111a]/90 px-4 py-3 text-sm backdrop-blur-md"
            >
              <div className="flex items-center gap-3">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-teal-500/35 bg-teal-500/15 text-teal-300">
                  <Activity className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-mono text-xs font-semibold text-white">{a.event}</p>
                  <p className="text-xs text-slate-400">
                    {a.ip ? `${a.ip} · ` : ""}
                    {new Date(a.timestamp).toLocaleString()}
                  </p>
                </div>
              </div>
              <Badge tone="neutral">Audit</Badge>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
