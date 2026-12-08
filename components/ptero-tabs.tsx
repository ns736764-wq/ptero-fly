"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowUpLeft,
  CalendarClock,
  ChevronRight,
  Copy,
  Database,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileCode2,
  FilePlus2,
  FileText,
  Folder,
  FolderArchive,
  FolderPlus,
  KeyRound,
  Loader2,
  Lock,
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
  Unlock,
  Upload,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { disconnectServer } from "@/app/actions";
import {
  BackupProgressCircle,
  computeBackupProgress,
  detectScheduledBackup,
  summarizeBackups,
} from "./backup-progress";
import { CopyButton } from "./copy-button";
import { Badge, Button, Panel, type BadgeTone } from "./ui";
import {
  formatFileSize,
  type ActivityItem,
  type AllocationItem,
  type DatabaseItem,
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

export type PanelPostFn = (body: Record<string, unknown>) => Promise<{ ok: boolean; error?: string; [k: string]: unknown }>;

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
  const [uploading, setUploading] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [confirmDeleteFile, setConfirmDeleteFile] = useState<string | null>(null);
  const [newFolderName, setNewFolderName] = useState("");
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const [showNewFile, setShowNewFile] = useState(false);
  const [renameTarget, setRenameTarget] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [showPullUrl, setShowPullUrl] = useState(false);
  const [pullUrl, setPullUrl] = useState("");
  const [pullFilename, setPullFilename] = useState("");
  const [chmodTarget, setChmodTarget] = useState<string | null>(null);
  const [chmodMode, setChmodMode] = useState("0755");
  const [batchChmodOpen, setBatchChmodOpen] = useState(false);
  const [batchChmodMode, setBatchChmodMode] = useState("0755");
  const [dragActive, setDragActive] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const segments = dir === "/" ? [] : dir.split("/").filter(Boolean);
  const parentDir = dir.split("/").slice(0, -1).join("/") || "/";

  function navigateDir(targetDir: string) {
    setSelectedFiles([]);
    setConfirmBulkDelete(false);
    setConfirmDeleteFile(null);
    onNavigate(targetDir);
  }

  async function openFile(filePath: string, byteSize?: number) {
    if (typeof byteSize === "number" && byteSize > 1_048_576) {
      setFeedback({
        text: "File is larger than 1 MiB. Use Download instead of opening it in the browser editor.",
        tone: "err",
      });
      return;
    }
    setOpeningPath(filePath);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/servers/${encodeURIComponent(serverId)}/panel?view=fileContent&file=${encodeURIComponent(filePath)}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as { content?: string; error?: string };
      if (!res.ok || typeof data.content !== "string") {
        setFeedback({ text: data.error || "Could not open file", tone: "err" });
        return;
      }
      setEditingFile({ path: filePath, content: data.content });
    } catch {
      setFeedback({ text: "Failed to load file contents.", tone: "err" });
    } finally {
      setOpeningPath(null);
    }
  }

  async function handleDownloadFile(filePath: string) {
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/servers/${encodeURIComponent(serverId)}/panel?view=fileDownload&file=${encodeURIComponent(filePath)}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as { url?: string; error?: string };
      if (res.ok && data.url) {
        window.open(data.url, "_blank", "noopener,noreferrer");
      } else {
        setFeedback({ text: data.error || "Download URL unavailable.", tone: "err" });
      }
    } catch {
      setFeedback({ text: "Failed to request download link.", tone: "err" });
    }
  }

  async function uploadFileList(fileList: FileList) {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/servers/${encodeURIComponent(serverId)}/panel?view=fileUploadUrl`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setFeedback({ text: data.error || "Upload URL unavailable from provider.", tone: "err" });
        return;
      }
      const form = new FormData();
      Array.from(fileList).forEach((f) => form.append("files", f));
      const uploadTarget = new URL(data.url);
      uploadTarget.searchParams.set("directory", dir);
      const upRes = await fetch(uploadTarget.toString(), { method: "POST", body: form });
      if (!upRes.ok) {
        setFeedback({ text: "Upload rejected by server node (check file size/CORS).", tone: "err" });
        return;
      }
      setFeedback({ text: `Uploaded ${fileList.length} file(s) to ${dir}.`, tone: "ok" });
      onRefresh();
    } catch {
      setFeedback({ text: "Upload failed — check Wings CORS or file size limits.", tone: "err" });
    } finally {
      setUploading(false);
      if (uploadInputRef.current) uploadInputRef.current.value = "";
    }
  }

  async function handleUploadFiles(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files) await uploadFileList(e.target.files);
  }

  async function handleSaveFile() {
    if (!editingFile) return;
    setSaving(true);
    setFeedback(null);
    const res = await onPost({ op: "writeFile", file: editingFile.path, content: editingFile.content });
    setSaving(false);
    if (res.ok) {
      setFeedback({ text: `Saved ${editingFile.path}`, tone: "ok" });
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Failed to save file", tone: "err" });
    }
  }

  async function handleCreateFolder(e: React.FormEvent) {
    e.preventDefault();
    const name = newFolderName.trim();
    if (!name) return;
    setSaving(true);
    setFeedback(null);
    const res = await onPost({ op: "createFolder", root: dir, name });
    setSaving(false);
    if (res.ok) {
      setNewFolderName("");
      setShowNewFolder(false);
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Could not create folder", tone: "err" });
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
    setFeedback(null);
    const res = await onPost({ op: "renameFile", root: dir, from: renameTarget, to: renameValue.trim() });
    setSaving(false);
    if (res.ok) {
      setRenameTarget(null);
      setRenameValue("");
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Rename failed", tone: "err" });
    }
  }

  async function handleDelete(names: string[]) {
    if (names.length === 0) return;
    setSaving(true);
    setFeedback(null);
    const res = await onPost({ op: "deleteFiles", root: dir, files: names });
    setSaving(false);
    setConfirmDeleteFile(null);
    setConfirmBulkDelete(false);
    if (res.ok) {
      setSelectedFiles((prev) => prev.filter((f) => !names.includes(f)));
      setFeedback({ text: `Deleted ${names.length} item(s).`, tone: "ok" });
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Delete failed", tone: "err" });
    }
  }

  async function handleCopyFile(filePath: string) {
    setSaving(true);
    setFeedback(null);
    const res = await onPost({ op: "copyFile", location: filePath });
    setSaving(false);
    if (res.ok) {
      setFeedback({ text: "Copied file.", tone: "ok" });
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Copy failed", tone: "err" });
    }
  }

  async function handleCompressSelected() {
    if (selectedFiles.length === 0) return;
    setSaving(true);
    setFeedback(null);
    const res = await onPost({ op: "compressFiles", root: dir, files: selectedFiles });
    setSaving(false);
    if (res.ok) {
      setSelectedFiles([]);
      setFeedback({ text: "Archive created.", tone: "ok" });
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Compress failed", tone: "err" });
    }
  }

  async function handlePullUrl(e: React.FormEvent) {
    e.preventDefault();
    const url = pullUrl.trim();
    if (!url) return;
    setSaving(true);
    setFeedback(null);
    const res = await onPost({
      op: "pullFile",
      directory: dir,
      url,
      ...(pullFilename.trim() ? { filename: pullFilename.trim() } : {}),
    });
    setSaving(false);
    if (res.ok) {
      setPullUrl("");
      setPullFilename("");
      setShowPullUrl(false);
      setFeedback({ text: `Downloaded remote file into ${dir}.`, tone: "ok" });
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Remote URL download failed", tone: "err" });
    }
  }

  async function handleChmod(e: React.FormEvent) {
    e.preventDefault();
    if (!chmodTarget || !chmodMode.trim()) return;
    setSaving(true);
    setFeedback(null);
    const res = await onPost({
      op: "chmodFiles",
      root: dir,
      files: [{ file: chmodTarget, mode: chmodMode.trim() }],
    });
    setSaving(false);
    if (res.ok) {
      setFeedback({ text: `Updated permissions on ${chmodTarget} to ${chmodMode.trim()}.`, tone: "ok" });
      setChmodTarget(null);
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Failed to update file permissions", tone: "err" });
    }
  }

  async function handleBatchChmod(e: React.FormEvent) {
    e.preventDefault();
    if (selectedFiles.length === 0 || !batchChmodMode.trim()) return;
    setSaving(true);
    setFeedback(null);
    const res = await onPost({
      op: "chmodFiles",
      root: dir,
      files: selectedFiles.map((file) => ({ file, mode: batchChmodMode.trim() })),
    });
    setSaving(false);
    if (res.ok) {
      setFeedback({ text: `Updated permissions on ${selectedFiles.length} item(s) to ${batchChmodMode.trim()}.`, tone: "ok" });
      setBatchChmodOpen(false);
      setSelectedFiles([]);
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Failed to update permissions", tone: "err" });
    }
  }

  async function handleDecompress(file: string) {
    setSaving(true);
    setFeedback(null);
    const res = await onPost({ op: "decompressFile", root: dir, file });
    setSaving(false);
    if (res.ok) {
      setFeedback({ text: `Extracted ${file}.`, tone: "ok" });
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Extract failed", tone: "err" });
    }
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
        {feedback && (
          <p className={`mt-3 text-xs ${feedback.tone === "err" ? "text-rose-300" : "text-orange-300"}`}>
            {feedback.text}
          </p>
        )}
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
    <div
      onDragOver={(e) => {
        if (!canEdit) return;
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(e) => {
        if (!canEdit) return;
        e.preventDefault();
        setDragActive(false);
        if (e.dataTransfer?.files?.length) {
          void uploadFileList(e.dataTransfer.files);
        }
      }}
      className={`space-y-4 rounded-2xl transition-colors ${dragActive ? "ring-2 ring-orange-400/70 bg-orange-500/5 p-2" : ""}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 font-mono text-sm text-slate-300">
          <button
            type="button"
            onClick={() => navigateDir("/")}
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
                  onClick={() => navigateDir(target)}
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
            <Button type="button" variant="default" size="sm" onClick={() => navigateDir(parentDir)}>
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
              <input
                ref={uploadInputRef}
                type="file"
                multiple
                className="hidden"
                aria-label="Upload files to server"
                onChange={(e) => void handleUploadFiles(e)}
              />
              <Button
                type="button"
                variant="default"
                size="sm"
                disabled={uploading}
                onClick={() => uploadInputRef.current?.click()}
              >
                {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Upload className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />}
                <span>{uploading ? "Uploading…" : "Upload"}</span>
              </Button>
              <Button type="button" variant="default" size="sm" onClick={() => setShowPullUrl((v) => !v)}>
                <Download className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
                <span>Pull URL</span>
              </Button>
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
        <div
          className={`rounded-xl border px-3.5 py-2 text-xs ${
            feedback.tone === "err"
              ? "border-rose-500/35 bg-rose-500/10 text-rose-200"
              : "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {canEdit && selectedFiles.length > 0 && (
        <div className="space-y-2 rounded-xl border border-orange-500/35 bg-[#121622] px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-white">{selectedFiles.length} item(s) selected</span>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="default" size="sm" disabled={saving} onClick={() => void handleCompressSelected()}>
                <FolderArchive className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
                <span>Compress</span>
              </Button>
              <Button type="button" variant="default" size="sm" disabled={saving} onClick={() => setBatchChmodOpen((v) => !v)}>
                <Shield className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
                <span>Batch Chmod</span>
              </Button>
              {confirmBulkDelete ? (
                <>
                  <Button type="button" variant="danger" size="sm" disabled={saving} onClick={() => void handleDelete(selectedFiles)}>
                    Confirm Delete ({selectedFiles.length})
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmBulkDelete(false)}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button type="button" variant="danger" size="sm" disabled={saving} onClick={() => setConfirmBulkDelete(true)}>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Delete Selected</span>
                </Button>
              )}
              <Button type="button" variant="ghost" size="sm" onClick={() => { setSelectedFiles([]); setBatchChmodOpen(false); }}>
                Clear
              </Button>
            </div>
          </div>
          {batchChmodOpen && (
            <form onSubmit={handleBatchChmod} className="flex flex-wrap items-center gap-2 border-t border-[#23283b] pt-2">
              <span className="text-slate-300">Apply octal mode to {selectedFiles.length} items:</span>
              <input
                aria-label="Batch chmod octal mode"
                value={batchChmodMode}
                onChange={(e) => setBatchChmodMode(e.target.value)}
                pattern="[0-7]{3,4}"
                required
                className="h-8 w-20 rounded-lg border border-[#272d40] bg-[#07090f] px-2 font-mono text-xs text-white"
              />
              {(["0755", "0644", "0700"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setBatchChmodMode(m)}
                  className="cursor-pointer rounded border border-[#272d40] bg-[#0b0e17] px-2 py-1 font-mono text-[11px] text-slate-300 hover:text-orange-300"
                >
                  {m}
                </button>
              ))}
              <Button type="submit" variant="teal" size="sm" disabled={saving}>Apply</Button>
            </form>
          )}
        </div>
      )}

      {showNewFolder && (
        <form onSubmit={handleCreateFolder} className="flex flex-wrap items-center gap-2 rounded-xl border border-[#23283b] bg-[#0e111a]/90 p-3">
          <input
            aria-label="New folder name"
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
            aria-label="New file name"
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

      {showPullUrl && (
        <form onSubmit={handlePullUrl} className="grid grid-cols-1 gap-2 rounded-xl border border-orange-500/35 bg-[#0e111a]/90 p-3 sm:grid-cols-[1fr_220px_auto]">
          <input
            type="url"
            required
            aria-label="Remote file HTTPS URL"
            value={pullUrl}
            onChange={(e) => setPullUrl(e.target.value)}
            placeholder="https://example.com/world.zip"
            className="h-9 rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-xs text-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
          />
          <input
            aria-label="Optional saved filename"
            value={pullFilename}
            onChange={(e) => setPullFilename(e.target.value)}
            placeholder="Filename (optional)"
            className="h-9 rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-xs text-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
          />
          <div className="flex items-center gap-1.5">
            <Button type="submit" variant="teal" size="sm" disabled={saving}>
              {saving ? "Pulling…" : "Download Here"}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowPullUrl(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {chmodTarget && (
        <form onSubmit={handleChmod} className="flex flex-wrap items-center gap-2 rounded-xl border border-orange-500/35 bg-[#0e111a]/90 p-3">
          <span className="text-xs text-slate-300">
            Permissions (<code className="font-mono text-white">{chmodTarget}</code>):
          </span>
          <input
            aria-label={`Octal permission mode for ${chmodTarget}`}
            value={chmodMode}
            onChange={(e) => setChmodMode(e.target.value)}
            placeholder="0755"
            pattern="[0-7]{3,4}"
            required
            className="h-8 w-24 rounded-lg border border-[#272d40] bg-[#07090f] px-2.5 font-mono text-xs text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
          />
          {(["0755", "0644", "0700"] as const).map((presetMode) => (
            <button
              key={presetMode}
              type="button"
              onClick={() => setChmodMode(presetMode)}
              className="cursor-pointer rounded border border-[#272d40] bg-[#131722] px-2 py-1 font-mono text-[11px] text-slate-300 hover:text-orange-300"
            >
              {presetMode}
            </button>
          ))}
          <Button type="submit" variant="teal" size="sm" disabled={saving}>Apply Chmod</Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setChmodTarget(null)}>Cancel</Button>
        </form>
      )}

      {renameTarget && (
        <form onSubmit={handleRename} className="flex flex-wrap items-center gap-2 rounded-xl border border-orange-500/35 bg-[#0e111a]/90 p-3">
          <span className="text-xs text-slate-400">Rename <strong className="text-white">{renameTarget}</strong> to:</span>
          <input
            aria-label={`New name for ${renameTarget}`}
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
            const rawBytes = a.size ?? a.bytes;
            const size = formatFileSize(rawBytes);
            const isFolder = !a.is_file;
            const isJar = Boolean(a.is_file && /\.jar$/i.test(a.name));
            const isArchive = Boolean(a.is_file && /\.(tar\.gz|tgz|zip|gz)$/i.test(a.name));
            const isEditable = Boolean(
              a.is_file &&
                /\.(yml|yaml|json|properties|toml|txt|log|cfg|conf|sh|sk|md|env|ini|xml|csv)$/i.test(a.name)
            );
            const isOpening = openingPath === nextPath;
            const checked = selectedFiles.includes(a.name);

            return (
              <div
                key={`${a.name}-${index}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#23283b] bg-[#0e111a]/90 px-3 py-2 text-sm backdrop-blur-md transition-colors hover:border-[#323a54] hover:bg-[#131724]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  {canEdit && (
                    <input
                      type="checkbox"
                      checked={checked}
                      aria-label={`Select ${a.name}`}
                      onChange={(e) => {
                        setSelectedFiles((prev) =>
                          e.target.checked ? [...prev, a.name] : prev.filter((x) => x !== a.name)
                        );
                      }}
                      className="h-4 w-4 shrink-0 cursor-pointer accent-orange-600"
                    />
                  )}

                  {isFolder || isEditable ? (
                    <button
                      type="button"
                      onClick={() => (isFolder ? navigateDir(nextPath) : void openFile(nextPath, rawBytes))}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg py-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                    >
                      {isFolder ? (
                        <Folder className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
                      ) : isOpening ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-orange-300" aria-hidden="true" />
                      ) : (
                        <FileCode2 className="h-4 w-4 shrink-0 text-violet-400" aria-hidden="true" />
                      )}
                      <span
                        className={`truncate ${
                          isFolder
                            ? "font-medium text-slate-100 hover:text-orange-300"
                            : "font-mono text-xs text-slate-100 hover:text-orange-300 sm:text-sm"
                        }`}
                      >
                        {a.name}
                      </span>
                    </button>
                  ) : (
                    <div className="flex min-w-0 flex-1 items-center gap-3 py-0.5">
                      {isJar ? (
                        <Package className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                      ) : isArchive ? (
                        <FolderArchive className="h-4 w-4 shrink-0 text-orange-300" aria-hidden="true" />
                      ) : (
                        <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                      )}
                      <span className="truncate font-mono text-xs text-slate-300 sm:text-sm">{a.name}</span>
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5 text-xs text-slate-400 tabular-nums">
                  {a.is_file && size && <span className="hidden font-mono sm:inline">{size}</span>}
                  {isEditable && (
                    <button
                      type="button"
                      onClick={() => void openFile(nextPath, rawBytes)}
                      className="cursor-pointer rounded-md border border-[#272d40] bg-[#131722] px-2 py-1 text-[11px] font-medium text-orange-300 hover:border-orange-500/50 hover:text-orange-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                    >
                      {isOpening ? "Opening…" : "Edit"}
                    </button>
                  )}
                  {a.is_file && (
                    <button
                      type="button"
                      onClick={() => void handleDownloadFile(nextPath)}
                      aria-label={`Download ${a.name}`}
                      title={`Download ${a.name}`}
                      className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                  {canEdit && a.is_file && isArchive && (
                    <button
                      type="button"
                      onClick={() => void handleDecompress(a.name)}
                      aria-label={`Extract ${a.name}`}
                      title="Extract archive"
                      className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-orange-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                    >
                      <FolderArchive className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                  {canEdit && (
                    <div className="flex items-center gap-1">
                      {a.is_file && (
                        <button
                          type="button"
                          onClick={() => void handleCopyFile(nextPath)}
                          aria-label={`Duplicate ${a.name}`}
                          title="Duplicate file"
                          className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setChmodTarget(a.name);
                          setChmodMode("0755");
                        }}
                        aria-label={`Permissions ${a.name}`}
                        title="Change permissions (chmod)"
                        className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-orange-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                      >
                        <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenameTarget(a.name);
                          setRenameValue(a.name);
                        }}
                        aria-label={`Rename ${a.name}`}
                        className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      {confirmDeleteFile === a.name ? (
                        <div className="flex items-center gap-1">
                          <Button type="button" variant="danger" size="sm" disabled={saving} onClick={() => void handleDelete([a.name])}>
                            Confirm
                          </Button>
                          <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDeleteFile(null)}>
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteFile(a.name)}
                          aria-label={`Delete ${a.name}`}
                          className="cursor-pointer rounded-md p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}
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
  schedules,
  backupLimit,
  diskBytes,
  loading,
  canCreate,
  canDelete = false,
  canRestore = false,
  canLock = false,
  onRefresh,
  onPost,
  onOpenSchedules,
}: {
  serverId: string;
  items: ProviderItem[] | null;
  schedules?: ScheduleItem[] | null;
  backupLimit?: number | null;
  diskBytes?: number | null;
  loading: boolean;
  canCreate: boolean;
  canDelete?: boolean;
  canRestore?: boolean;
  canLock?: boolean;
  onRefresh: () => void;
  onPost: PanelPostFn;
  onOpenSchedules?: () => void;
}) {
  const [backupName, setBackupName] = useState("");
  const [ignoredFiles, setIgnoredFiles] = useState("");
  const [lockOnCreate, setLockOnCreate] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [filterMode, setFilterMode] = useState<"all" | "manual" | "scheduled" | "running">("all");
  const [busy, setBusy] = useState(false);
  const [confirmDeleteUuid, setConfirmDeleteUuid] = useState<string | null>(null);
  const [confirmRestoreUuid, setConfirmRestoreUuid] = useState<string | null>(null);
  const [truncateRestore, setTruncateRestore] = useState(false);
  const [inspectUuid, setInspectUuid] = useState<string | null>(null);
  const [inspectData, setInspectData] = useState<ProviderItem["attributes"] | null>(null);
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const [nowMs, setNowMs] = useState<number>(0);

  const hasRunningBackup = Boolean(items?.some((item) => !item.attributes.completed_at));
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  // Smoothly advance active progress rings every 1s and auto-poll Pterodactyl every 3s while any backup is running.
  useEffect(() => {
    if (!hasRunningBackup) return;
    let ticks = 0;
    const interval = setInterval(() => {
      setNowMs(Date.now());
      ticks += 1;
      if (ticks % 3 === 0) {
        onRefreshRef.current();
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [hasRunningBackup]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await onPost({
      op: "createBackup",
      name: backupName.trim() || "Manual backup",
      ...(ignoredFiles.trim() ? { ignored: ignoredFiles.trim() } : {}),
      ...(lockOnCreate ? { locked: true } : {}),
    });
    setBusy(false);
    if (res.ok) {
      setBackupName("");
      setIgnoredFiles("");
      setLockOnCreate(false);
      setMsg({ text: "Backup started. Tracking live progress…", tone: "ok" });
      onRefresh();
    } else {
      setMsg({ text: res.error || "Could not create backup.", tone: "err" });
    }
  }

  async function handleDownload(uuid: string) {
    setMsg(null);
    try {
      const res = await fetch(
        `/api/servers/${encodeURIComponent(serverId)}/panel?view=backupDownload&uuid=${encodeURIComponent(uuid)}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as { url?: string; error?: string };
      if (res.ok && data.url) {
        window.open(data.url, "_blank", "noopener,noreferrer");
      } else {
        setMsg({ text: data.error || "Download URL unavailable.", tone: "err" });
      }
    } catch {
      setMsg({ text: "Failed to fetch backup download URL.", tone: "err" });
    }
  }

  async function handleDelete(uuid: string) {
    setBusy(true);
    setMsg(null);
    const res = await onPost({ op: "deleteBackup", uuid });
    setBusy(false);
    setConfirmDeleteUuid(null);
    if (res.ok) {
      setMsg({ text: "Backup deleted.", tone: "ok" });
      onRefresh();
    } else {
      setMsg({ text: res.error || "Could not delete backup.", tone: "err" });
    }
  }

  async function handleRestore(uuid: string) {
    setBusy(true);
    setMsg(null);
    const res = await onPost({ op: "restoreBackup", uuid, truncate: truncateRestore });
    setBusy(false);
    setConfirmRestoreUuid(null);
    if (res.ok) {
      setMsg({ text: "Backup restore started.", tone: "ok" });
      onRefresh();
    } else {
      setMsg({ text: res.error || "Restore failed.", tone: "err" });
    }
  }

  async function handleToggleLock(uuid: string) {
    setBusy(true);
    setMsg(null);
    const res = await onPost({ op: "toggleBackupLock", uuid });
    setBusy(false);
    if (res.ok) {
      onRefresh();
    } else {
      setMsg({ text: res.error || "Could not change backup lock.", tone: "err" });
    }
  }

  const summary = summarizeBackups(items, schedules, nowMs, diskBytes, backupLimit);
  const backupSchedules = (schedules || []).filter((s) =>
    s.attributes.relationships?.tasks?.data?.some((t) => t.attributes.action === "backup")
  );
  const filteredItems = (items || []).filter((item) => {
    if (filterMode === "all") return true;
    const isRunning = !item.attributes.completed_at;
    if (filterMode === "running") return isRunning;
    const origin = detectScheduledBackup(item, schedules);
    return filterMode === "scheduled" ? origin.isScheduled : !origin.isScheduled;
  });

  const summaryTone =
    summary.inProgressCount > 0
      ? "orange"
      : summary.totalCount === 0
        ? "neutral"
        : summary.failedCount > 0 && summary.successfulCount === 0
          ? "red"
          : summary.failedCount > 0
            ? "amber"
            : "green";

  const quotaBlocked =
    typeof backupLimit === "number" && (backupLimit === 0 || (backupLimit > 0 && (items?.length ?? 0) >= backupLimit));

  async function handleInspectBackup(uuid: string) {
    if (inspectUuid === uuid) {
      setInspectUuid(null);
      setInspectData(null);
      return;
    }
    setInspectUuid(uuid);
    setInspectData(null);
    try {
      const res = await fetch(
        `/api/servers/${encodeURIComponent(serverId)}/panel?view=backupDetails&uuid=${encodeURIComponent(uuid)}`,
        { cache: "no-store" }
      );
      const data = (await res.json()) as { backup?: { attributes?: ProviderItem["attributes"] } };
      if (res.ok && data.backup?.attributes) {
        setInspectData(data.backup.attributes);
      }
    } catch {}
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
            <p className="text-xs text-slate-400">
              All manual and automated schedule snapshots with live completion tracking
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {hasRunningBackup && (
            <Badge tone="amber">
              Live · {summary.overallPercent}%
            </Badge>
          )}
          <Button type="button" variant="default" size="sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Summary Bar with Circular Progress Indicator */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#23283b] bg-[#090b12]/90 p-4">
        <div className="flex items-center gap-4">
          <BackupProgressCircle
            percent={summary.overallPercent}
            size={64}
            strokeWidth={5}
            tone={summaryTone}
            pulse={summary.inProgressCount > 0}
            label={
              summary.inProgressCount > 0
                ? `Active backup ${summary.overallPercent}% complete`
                : `${summary.overallPercent}% of stored backups completed`
            }
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white">
              {summary.inProgressCount > 0
                ? `Backing up: ${summary.activeName || "Snapshot"} (${summary.overallPercent}%)`
                : summary.totalCount > 0
                  ? `${summary.successfulCount} of ${summary.totalCount} backup${summary.totalCount === 1 ? "" : "s"} completed`
                  : "No backups recorded yet"}
            </p>
            <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
              {summary.manualCount} manual · {summary.scheduledCount} automated schedule
              {summary.totalBytes > 0 ? ` · ${formatFileSize(summary.totalBytes)} total` : ""}
              {summary.inProgressCount > 0 ? " · Auto-refreshing every 3s" : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {typeof backupLimit === "number" && backupLimit > 0 && (
            <div className="rounded-lg border border-[#23283b] bg-[#0b0e17] px-3 py-1.5 text-xs">
              <span className="text-slate-400">Slots: </span>
              <span className="font-mono font-semibold text-slate-100 tabular-nums">
                {summary.totalCount}/{backupLimit}
              </span>
              {summary.quotaPercent !== null && (
                <span className="ml-1.5 text-orange-300 tabular-nums">({summary.quotaPercent}%)</span>
              )}
            </div>
          )}
          {backupSchedules.length > 0 && onOpenSchedules && (
            <Button type="button" variant="default" size="sm" onClick={onOpenSchedules}>
              <CalendarClock className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
              <span>{backupSchedules.length} Backup Schedule{backupSchedules.length === 1 ? "" : "s"}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Automated Schedule Strip */}
      {backupSchedules.length > 0 && (
        <div className="mt-3 rounded-xl border border-[#23283b] bg-[#080a11] px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <CalendarClock className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
              <span>Automated schedule jobs feeding backups:</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {backupSchedules.map((s) => (
                <span
                  key={s.attributes.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#272d40] bg-[#0d101b] px-2.5 py-0.5 text-[11px] text-slate-300"
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${s.attributes.is_active ? "bg-emerald-400" : "bg-slate-500"}`}
                    aria-hidden="true"
                  />
                  <span className="font-medium text-white">{s.attributes.name}</span>
                  <span className="font-mono text-slate-400">
                    {s.attributes.cron.minute} {s.attributes.cron.hour} {s.attributes.cron.day_of_month}{" "}
                    {s.attributes.cron.month} {s.attributes.cron.day_of_week}
                  </span>
                  {s.attributes.last_run_at && (
                    <span className="text-slate-400">
                      · last {new Date(s.attributes.last_run_at).toLocaleDateString()}
                    </span>
                  )}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {canCreate && quotaBlocked && (
        <div className="mt-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
          {backupLimit === 0
            ? "Backup slots are disabled (0/0) on this server plan."
            : `All ${backupLimit}/${backupLimit} backup slots are in use. Delete an older unlocked backup before creating or scheduling a new snapshot.`}
        </div>
      )}

      {canCreate && (
        <form onSubmit={handleCreate} className="mt-4 space-y-2">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              aria-label="Backup label"
              value={backupName}
              onChange={(e) => setBackupName(e.target.value)}
              placeholder="Backup label (e.g. Pre-plugin update)"
              disabled={quotaBlocked}
              className="h-9 flex-1 rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-sm text-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 disabled:opacity-50"
            />
            <Button
              type="button"
              variant="default"
              size="sm"
              className="h-9 px-3"
              disabled={quotaBlocked}
              onClick={() => setShowOptions((prev) => !prev)}
            >
              <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Options</span>
            </Button>
            <Button
              type="submit"
              variant="teal"
              size="sm"
              className="h-9 px-4"
              disabled={busy || quotaBlocked}
              title={quotaBlocked ? "Backup slot limit reached on plan" : undefined}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{busy ? "Working…" : "Create Backup"}</span>
            </Button>
          </div>
          {showOptions && (
            <div className="flex flex-col gap-2.5 rounded-xl border border-[#23283b] bg-[#090b12] p-3 sm:flex-row sm:items-center sm:justify-between">
              <label className="flex flex-1 flex-col gap-1 text-xs text-slate-400">
                <span>Ignored files/folders (one path per line)</span>
                <textarea
                  rows={2}
                  aria-label="Ignored backup paths"
                  value={ignoredFiles}
                  onChange={(e) => setIgnoredFiles(e.target.value)}
                  placeholder={"logs/*.gz\ncache/"}
                  className="rounded-lg border border-[#272d40] bg-[#07090f] px-2.5 py-1.5 font-mono text-xs text-white placeholder:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                />
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={lockOnCreate}
                  onChange={(e) => setLockOnCreate(e.target.checked)}
                  className="h-4 w-4 accent-orange-600"
                />
                <span>Lock backup against deletion</span>
              </label>
            </div>
          )}
        </form>
      )}

      {items && items.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: `All (${summary.totalCount})` },
              { id: "manual", label: `Manual (${summary.manualCount})` },
              { id: "scheduled", label: `Scheduled (${summary.scheduledCount})` },
              ...(summary.inProgressCount > 0 ? [{ id: "running" as const, label: `In Progress (${summary.inProgressCount})` }] : []),
            ] as const
          ).map((tab) => {
            const active = filterMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${
                  active
                    ? "border-orange-500/60 bg-orange-500/20 text-orange-200"
                    : "border-[#272d40] bg-[#090b12] text-slate-400 hover:border-slate-600 hover:text-slate-200"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {msg && (
        <p className={`mt-3 text-xs ${msg.tone === "err" ? "text-rose-300" : "text-orange-300"}`}>
          {msg.text}
        </p>
      )}

      {loading && !items ? (
        <div className="mt-4 flex items-center justify-center gap-2 py-8 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-orange-300" aria-hidden="true" />
          <span>Loading backups…</span>
        </div>
      ) : !items || items.length === 0 ? (
        <div className="mt-4 rounded-xl border border-[#23283b] bg-[#090b12] p-6 text-center text-sm text-slate-400">
          No backups stored for this server yet.
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="mt-4 rounded-xl border border-[#23283b] bg-[#090b12] p-6 text-center text-sm text-slate-400">
          No {filterMode} backups match this filter.
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-[#1f2436] overflow-hidden rounded-xl border border-[#23283b] bg-[#090b12]/90">
          {filteredItems.map((item, index) => {
            const a = item.attributes;
            const prog = computeBackupProgress(
              item,
              nowMs || (Date.parse(String(a.created_at || "")) + 1000) || 1000,
              summary.referenceBytes
            );
            const origin = detectScheduledBackup(item, schedules);
            const tone: BadgeTone = !a.completed_at ? "amber" : a.is_successful ? "green" : "red";
            const statusText = !a.completed_at
              ? `In progress · ${prog.percent}%`
              : a.is_successful
                ? "Completed"
                : "Failed";
            const size = formatFileSize(a.bytes);
            const displayTime = a.completed_at || a.created_at;
            const isDeleting = confirmDeleteUuid === a.uuid;
            const isRestoring = confirmRestoreUuid === a.uuid;
            return (
              <li key={`${a.uuid || a.name}-${index}`} className="space-y-2 px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <BackupProgressCircle
                      percent={prog.percent}
                      size={44}
                      strokeWidth={4}
                      tone={prog.tone}
                      pulse={prog.status === "running"}
                      label={`${a.name} backup progress ${prog.percent}%`}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate font-medium text-slate-100">{a.name}</p>
                        <Badge tone={origin.isScheduled ? "purple" : "neutral"}>
                          {origin.isScheduled
                            ? origin.scheduleName
                              ? `Scheduled · ${origin.scheduleName}`
                              : "Scheduled"
                            : "Manual"}
                        </Badge>
                        {a.is_locked && <Badge tone="amber">Locked</Badge>}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
                        {!a.completed_at
                          ? `${prog.elapsedSec}s elapsed${size ? ` · ${size} written` : " · Archiving server files…"}`
                          : displayTime
                            ? new Date(displayTime).toLocaleString()
                            : "Timestamp unavailable"}
                        {a.checksum ? ` · SHA1 ${a.checksum.slice(0, 12)}` : ""}
                        {a.ignored_files && a.ignored_files.length > 0
                          ? ` · ${a.ignored_files.length} ignored path${a.ignored_files.length === 1 ? "" : "s"}`
                          : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {size && <span className="font-mono text-xs text-slate-400 tabular-nums">{size}</span>}
                    <Badge tone={tone}>{statusText}</Badge>
                    {a.uuid && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Inspect ${a.name} details`}
                        title="Inspect backup metadata"
                        onClick={() => void handleInspectBackup(a.uuid!)}
                      >
                        <Eye className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                      </Button>
                    )}
                    {a.uuid && a.is_successful && (
                      <Button type="button" variant="default" size="sm" onClick={() => void handleDownload(a.uuid!)}>
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Download</span>
                      </Button>
                    )}
                    {a.uuid && canRestore && a.is_successful && (
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          setConfirmRestoreUuid(isRestoring ? null : a.uuid!);
                          setTruncateRestore(false);
                        }}
                      >
                        <ArchiveRestore className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
                        <span>Restore</span>
                      </Button>
                    )}
                    {a.uuid && canLock && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        aria-label={a.is_locked ? `Unlock ${a.name}` : `Lock ${a.name}`}
                        title={a.is_locked ? "Unlock backup" : "Lock backup"}
                        onClick={() => void handleToggleLock(a.uuid!)}
                      >
                        {a.is_locked ? (
                          <Lock className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                        ) : (
                          <Unlock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        )}
                      </Button>
                    )}
                    {a.uuid && canDelete && (
                      isDeleting ? (
                        <div className="flex items-center gap-1">
                          <Button type="button" variant="danger" size="sm" disabled={busy} onClick={() => void handleDelete(a.uuid!)}>
                            Confirm
                          </Button>
                          <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDeleteUuid(null)}>
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busy || Boolean(a.is_locked)}
                          title={a.is_locked ? "Unlock backup before deleting" : `Delete ${a.name}`}
                          onClick={() => setConfirmDeleteUuid(a.uuid!)}
                          aria-label={`Delete ${a.name}`}
                        >
                          <Trash2 className={`h-3.5 w-3.5 ${a.is_locked ? "text-slate-600" : "text-rose-400"}`} aria-hidden="true" />
                        </Button>
                      )
                    )}
                  </div>
                </div>

                {inspectUuid === a.uuid && (
                  <div className="space-y-1.5 rounded-xl border border-[#23283b] bg-[#07090f] p-3 font-mono text-[11px] text-slate-300">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">UUID: <span className="text-white">{a.uuid}</span></span>
                      <CopyButton value={a.uuid!} label="UUID" compact />
                    </div>
                    {(inspectData?.checksum || a.checksum) && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-slate-400">SHA1: <span className="text-slate-200">{inspectData?.checksum || a.checksum}</span></span>
                        <CopyButton value={(inspectData?.checksum || a.checksum)!} label="SHA1" compact />
                      </div>
                    )}
                    {(inspectData?.ignored_files || a.ignored_files)?.length ? (
                      <p className="text-slate-400">
                        Ignored: <span className="text-slate-200">{(inspectData?.ignored_files || a.ignored_files || []).join(", ")}</span>
                      </p>
                    ) : (
                      <p className="text-slate-500">No ignored paths specified.</p>
                    )}
                  </div>
                )}

                {isRestoring && a.uuid && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs">
                    <label className="flex cursor-pointer items-center gap-2 text-amber-100">
                      <input
                        type="checkbox"
                        checked={truncateRestore}
                        onChange={(e) => setTruncateRestore(e.target.checked)}
                        className="h-4 w-4 accent-orange-600"
                      />
                      <span>Delete all existing server files before restoring</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <Button type="button" variant="danger" size="sm" disabled={busy} onClick={() => void handleRestore(a.uuid!)}>
                        Confirm Restore
                      </Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmRestoreUuid(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function describeCron(min: string, hr: string, dom: string, mon: string, dow: string): string {
  if (min === "*/15" && hr === "*") return "Every 15 minutes";
  if (min === "0" && hr === "*" && dom === "*" && dow === "*") return "Every hour at :00";
  if (min === "0" && hr === "*/6" && dom === "*" && dow === "*") return "Every 6 hours";
  if (min === "0" && /^\d+$/.test(hr) && dom === "*" && dow === "*") return `Daily at ${hr.padStart(2, "0")}:00`;
  if (min === "0" && /^\d+$/.test(hr) && dow !== "*") return `Weekly (day ${dow}) at ${hr.padStart(2, "0")}:00`;
  return `Cron: ${min} ${hr} ${dom} ${mon} ${dow}`;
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
  const [hour, setHour] = useState("4");
  const [dayOfWeek, setDayOfWeek] = useState("*");
  const [busy, setBusy] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; tone: "ok" | "err" } | null>(null);

  const [taskAction, setTaskAction] = useState<"command" | "power" | "backup">("command");
  const [taskPayload, setTaskPayload] = useState("");
  const [taskOffset, setTaskOffset] = useState("0");

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setFeedback(null);
    const res = await onPost({ op: "createSchedule", name: name.trim(), minute, hour, day_of_week: dayOfWeek });
    setBusy(false);
    if (res.ok) {
      setName("");
      setShowCreate(false);
      setFeedback({ text: "Schedule created.", tone: "ok" });
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Could not create schedule.", tone: "err" });
    }
  }

  async function handleToggleActive(s: ScheduleItem["attributes"]) {
    setBusy(true);
    setFeedback(null);
    const res = await onPost({
      op: "updateSchedule",
      scheduleId: s.id,
      name: s.name,
      minute: s.cron.minute,
      hour: s.cron.hour,
      day_of_month: s.cron.day_of_month,
      month: s.cron.month,
      day_of_week: s.cron.day_of_week,
      is_active: !s.is_active,
      only_when_online: Boolean(s.only_when_online),
    });
    setBusy(false);
    if (res.ok) onRefresh();
    else setFeedback({ text: res.error || "Could not update schedule.", tone: "err" });
  }

  async function handleToggleOnlineOnly(s: ScheduleItem["attributes"]) {
    setBusy(true);
    setFeedback(null);
    const res = await onPost({
      op: "updateSchedule",
      scheduleId: s.id,
      name: s.name,
      minute: s.cron.minute,
      hour: s.cron.hour,
      day_of_month: s.cron.day_of_month,
      month: s.cron.month,
      day_of_week: s.cron.day_of_week,
      is_active: s.is_active,
      only_when_online: !Boolean(s.only_when_online),
    });
    setBusy(false);
    if (res.ok) onRefresh();
    else setFeedback({ text: res.error || "Could not update schedule.", tone: "err" });
  }

  async function handleRun(id: number) {
    setFeedback(null);
    const res = await onPost({ op: "executeSchedule", scheduleId: id });
    if (res.ok) {
      setFeedback({ text: "Schedule executed.", tone: "ok" });
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Failed to execute schedule.", tone: "err" });
    }
  }

  async function handleDeleteSchedule(id: number) {
    setBusy(true);
    setFeedback(null);
    const res = await onPost({ op: "deleteSchedule", scheduleId: id });
    setBusy(false);
    setConfirmDeleteId(null);
    if (res.ok) {
      setFeedback({ text: "Schedule deleted.", tone: "ok" });
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Failed to delete schedule.", tone: "err" });
    }
  }

  async function handleAddTask(scheduleId: number, e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    const payload = taskAction === "power" ? taskPayload || "restart" : taskPayload;
    const res = await onPost({
      op: "createScheduleTask",
      scheduleId,
      action: taskAction,
      payload,
      time_offset: Number(taskOffset) || 0,
      continue_on_failure: false,
    });
    setBusy(false);
    if (res.ok) {
      setTaskPayload("");
      setTaskOffset("0");
      setFeedback({ text: "Task added to schedule.", tone: "ok" });
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Could not add schedule task.", tone: "err" });
    }
  }

  async function handleDeleteTask(scheduleId: number, taskId: number) {
    setBusy(true);
    setFeedback(null);
    const res = await onPost({ op: "deleteScheduleTask", scheduleId, taskId });
    setBusy(false);
    if (res.ok) onRefresh();
    else setFeedback({ text: res.error || "Could not remove task.", tone: "err" });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Automated Schedules</h1>
          <p className="text-xs text-slate-400">Create cron schedules, manage tasks, and trigger automated jobs</p>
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

      {feedback && (
        <div
          className={`rounded-xl border px-3.5 py-2 text-xs ${
            feedback.tone === "err"
              ? "border-rose-500/35 bg-rose-500/10 text-rose-200"
              : "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {showCreate && (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">Quick presets:</span>
            {[
              { label: "Every Hour", min: "0", hr: "*", dow: "*" },
              { label: "Every 6h", min: "0", hr: "*/6", dow: "*" },
              { label: "Daily 04:00", min: "0", hr: "4", dow: "*" },
              { label: "Weekly Sunday", min: "0", hr: "4", dow: "0" },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setMinute(p.min);
                  setHour(p.hr);
                  setDayOfWeek(p.dow);
                }}
                className="cursor-pointer rounded-lg border border-[#272d40] bg-[#131722] px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-orange-500/50 hover:text-orange-200"
              >
                {p.label}
              </button>
            ))}
            <span className="ml-auto font-mono text-[11px] text-orange-300">
              {describeCron(minute, hour, "*", "*", dayOfWeek)}
            </span>
          </div>

          <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 sm:grid-cols-5">
            <input
              aria-label="Schedule name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Schedule name (e.g. Nightly Restart)"
              required
              className="h-9 rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-sm text-white sm:col-span-2"
            />
            <input
              aria-label="Cron minute"
              value={minute}
              onChange={(e) => setMinute(e.target.value)}
              placeholder="Minute (0)"
              className="h-9 rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white"
            />
            <input
              aria-label="Cron hour"
              value={hour}
              onChange={(e) => setHour(e.target.value)}
              placeholder="Hour (4)"
              className="h-9 rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white"
            />
            <input
              aria-label="Cron day of week"
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(e.target.value)}
              placeholder="Weekday (*)"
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
        <div className="space-y-3">
          {schedules.map(({ attributes: s }) => {
            const tasks = s.relationships?.tasks?.data || [];
            const expanded = expandedId === s.id;
            const deleting = confirmDeleteId === s.id;
            return (
              <div key={s.id} className="overflow-hidden rounded-2xl border border-[#23283b] bg-[#0e111a]/90 backdrop-blur-md">
                <div className="flex flex-col justify-between gap-4 p-4 lg:flex-row lg:items-center">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#272d40] bg-[#141926] text-orange-300">
                      <CalendarClock className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-white">{s.name}</p>
                        {s.only_when_online && <Badge tone="amber">Online Only</Badge>}
                      </div>
                      <p className="text-xs text-slate-400">
                        {describeCron(s.cron.minute, s.cron.hour, s.cron.day_of_month, s.cron.month, s.cron.day_of_week)} · Last run:{" "}
                        {s.last_run_at ? new Date(s.last_run_at).toLocaleString() : "never"}
                        {s.next_run_at ? ` · Next: ${new Date(s.next_run_at).toLocaleString()}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs tabular-nums">
                    <button
                      type="button"
                      disabled={!canEdit || busy}
                      onClick={() => canEdit && void handleToggleActive(s)}
                      title={canEdit ? "Click to toggle Active/Paused" : undefined}
                      className="cursor-pointer disabled:cursor-default"
                    >
                      <Badge tone={s.is_active ? "green" : "neutral"}>{s.is_active ? "ACTIVE" : "PAUSED"}</Badge>
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleOnlineOnly(s)}
                        title="Toggle only run when server is online"
                        className="cursor-pointer rounded border border-[#272d40] bg-[#131722] px-2 py-0.5 text-[11px] text-slate-300 hover:border-orange-500/45 hover:text-white"
                      >
                        {s.only_when_online ? "Online: Yes" : "Online: Any"}
                      </button>
                    )}
                    <Button type="button" variant="default" size="sm" onClick={() => setExpandedId(expanded ? null : s.id)}>
                      Tasks ({tasks.length})
                    </Button>
                    {canEdit && (
                      <>
                        <Button type="button" variant="default" size="sm" onClick={() => void handleRun(s.id)}>
                          <Play className="h-3 w-3" aria-hidden="true" />
                          <span>Run</span>
                        </Button>
                        {deleting ? (
                          <div className="flex items-center gap-1">
                            <Button type="button" variant="danger" size="sm" disabled={busy} onClick={() => void handleDeleteSchedule(s.id)}>
                              Confirm
                            </Button>
                            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDeleteId(null)}>
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmDeleteId(s.id)}
                            aria-label={`Delete ${s.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {expanded && (
                  <div className="space-y-3 border-t border-[#1f2436] bg-[#080a11] p-4">
                    {tasks.length === 0 ? (
                      <p className="text-xs text-slate-400">No tasks in this schedule yet. Add one below.</p>
                    ) : (
                      <div className="space-y-2">
                        {tasks.map(({ attributes: t }) => (
                          <div
                            key={t.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#23283b] bg-[#0e111a] px-3 py-2 text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <Badge tone="teal">{t.action}</Badge>
                              {t.is_queued && <Badge tone="amber">Queued</Badge>}
                              <span className="truncate font-mono text-white">{t.payload || "(empty)"}</span>
                              <span className="text-slate-400">+{t.time_offset}s delay</span>
                            </div>
                            {canEdit && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                disabled={busy}
                                aria-label={`Remove task ${t.id}`}
                                onClick={() => void handleDeleteTask(s.id, t.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {canEdit && (
                      <form onSubmit={(e) => void handleAddTask(s.id, e)} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                        <select
                          aria-label="Task action"
                          value={taskAction}
                          onChange={(e) => setTaskAction(e.target.value as "command" | "power" | "backup")}
                          className="h-9 rounded-lg border border-[#272d40] bg-[#07090f] px-2.5 text-xs text-white sm:col-span-3"
                        >
                          <option value="command">Send Command</option>
                          <option value="power">Power Action</option>
                          <option value="backup">Create Backup</option>
                        </select>
                        <input
                          aria-label="Task payload"
                          value={taskPayload}
                          onChange={(e) => setTaskPayload(e.target.value)}
                          placeholder={
                            taskAction === "power"
                              ? "start | restart | stop | kill"
                              : taskAction === "backup"
                                ? "Optional ignored files"
                                : "say Server restarting..."
                          }
                          className="h-9 rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-xs text-white sm:col-span-5"
                        />
                        <input
                          type="number"
                          min={0}
                          max={900}
                          aria-label="Delay in seconds"
                          value={taskOffset}
                          onChange={(e) => setTaskOffset(e.target.value)}
                          placeholder="Delay (s)"
                          className="h-9 rounded-lg border border-[#272d40] bg-[#07090f] px-2.5 font-mono text-xs text-white sm:col-span-2"
                        />
                        <Button type="submit" variant="teal" size="sm" disabled={busy} className="h-9 sm:col-span-2">
                          Add Task
                        </Button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function InteractiveNetworkTab({
  allocations,
  allocationLimit,
  address,
  loading,
  canEdit,
  onRefresh,
  onPost,
}: {
  allocations: AllocationItem[] | null;
  allocationLimit?: number | null;
  address?: string;
  loading: boolean;
  canEdit: boolean;
  onRefresh: () => void;
  onPost: PanelPostFn;
}) {
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [editingNotesId, setEditingNotesId] = useState<number | null>(null);
  const [notesDraft, setNotesDraft] = useState("");
  const [feedback, setFeedback] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const allocQuotaFull =
    typeof allocationLimit === "number" && (allocationLimit === 0 || (allocationLimit > 0 && (allocations?.length ?? 0) >= allocationLimit));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Network Allocations</h1>
          <p className="text-xs text-slate-400">Manage server hostnames, ports, notes, and primary join IP</p>
        </div>
        <div className="flex items-center gap-2">
          {typeof allocationLimit === "number" && allocations && (
            <Badge tone={allocQuotaFull ? "amber" : "neutral"}>
              Slots: {allocations.length}/{allocationLimit}
            </Badge>
          )}
          <Button type="button" variant="default" size="sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
          {canEdit && (
            <Button
              type="button"
              variant="teal"
              size="sm"
              disabled={busy || allocQuotaFull}
              title={allocQuotaFull ? "Allocation limit reached on plan" : undefined}
              onClick={() => {
                setBusy(true);
                setFeedback(null);
                void onPost({ op: "createAllocation" }).then((res) => {
                  setBusy(false);
                  if (res.ok) {
                    setFeedback({ text: "Allocation created.", tone: "ok" });
                    onRefresh();
                  } else {
                    setFeedback({ text: res.error || "Failed to create allocation.", tone: "err" });
                  }
                });
              }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Create Allocation</span>
            </Button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-3.5 py-2 text-xs ${
            feedback.tone === "err"
              ? "border-rose-500/35 bg-rose-500/10 text-rose-200"
              : "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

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
            const editingNotes = editingNotesId === alloc.id;
            return (
              <div
                key={alloc.id}
                className="space-y-2.5 rounded-2xl border border-[#23283b] bg-[#0e111a]/90 p-4 backdrop-blur-md"
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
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

                  <div className="flex flex-wrap items-center gap-2">
                    <CopyButton value={full} label={`allocation ${full}`} compact />
                    {canEdit && (
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        onClick={() => {
                          if (editingNotes) {
                            setEditingNotesId(null);
                          } else {
                            setEditingNotesId(alloc.id);
                            setNotesDraft(alloc.notes || "");
                          }
                        }}
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Notes</span>
                      </Button>
                    )}
                    {alloc.is_default ? (
                      <Badge tone="teal">Primary</Badge>
                    ) : (
                      canEdit && (
                        <Button
                          type="button"
                          variant="default"
                          size="sm"
                          onClick={() => {
                            setFeedback(null);
                            void onPost({ op: "setPrimaryAllocation", allocationId: alloc.id }).then((res) => {
                              if (res.ok) onRefresh();
                              else setFeedback({ text: res.error || "Could not set primary allocation.", tone: "err" });
                            });
                          }}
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
                          setFeedback(null);
                          void onPost({ op: "deleteAllocation", allocationId: alloc.id }).then((res) => {
                            setDeletingId(null);
                            if (res.ok) {
                              setFeedback({ text: `Deleted ${full}.`, tone: "ok" });
                              onRefresh();
                            } else {
                              setFeedback({ text: res.error || "Failed to delete allocation.", tone: "err" });
                            }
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

                {editingNotes && canEdit && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setBusy(true);
                      setFeedback(null);
                      void onPost({ op: "updateAllocationNotes", allocationId: alloc.id, notes: notesDraft }).then((res) => {
                        setBusy(false);
                        if (res.ok) {
                          setEditingNotesId(null);
                          setFeedback({ text: "Allocation notes updated.", tone: "ok" });
                          onRefresh();
                        } else {
                          setFeedback({ text: res.error || "Could not update allocation notes.", tone: "err" });
                        }
                      });
                    }}
                    className="flex flex-wrap items-center gap-2 border-t border-[#1f2436] pt-2.5"
                  >
                    <input
                      aria-label={`Notes for ${full}`}
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      placeholder="Notes (e.g. Geyser UDP, Voice Chat)"
                      className="h-8 flex-1 rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-xs text-white"
                    />
                    <Button type="submit" variant="teal" size="sm" disabled={busy}>
                      Save Notes
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setEditingNotesId(null)}>
                      Cancel
                    </Button>
                  </form>
                )}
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
  const [varError, setVarError] = useState<string | null>(null);

  const cmd = startup?.meta?.startup_command || fallbackInvocation;
  const dockerImage = startup?.meta?.docker_image;
  const vars = startup?.data;

  async function saveVar(key: string, currentVal: string) {
    setSavingKey(key);
    setSavedKey(null);
    setVarError(null);
    const value = drafts[key] ?? currentVal;
    const res = await onPost({ op: "updateVariable", key, value });
    setSavingKey(null);
    if (res.ok) {
      setSavedKey(key);
      onRefresh();
    } else {
      setVarError(res.error || `Failed to save ${key}.`);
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

      {varError && (
        <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
          {varError}
        </div>
      )}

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
                    aria-label={v.name}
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
  const [nameDraft, setNameDraft] = useState<string | undefined>(undefined);
  const [descriptionDraft, setDescriptionDraft] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const dockerImages = startup?.meta?.docker_images ? Object.entries(startup.meta.docker_images) : [];
  const [selectedImageDraft, setSelectedImageDraft] = useState<string | undefined>(undefined);
  const [savingImage, setSavingImage] = useState(false);
  const [imageMsg, setImageMsg] = useState<string | null>(null);

  const name = nameDraft ?? meta?.attributes?.name ?? server.name;
  const description = descriptionDraft ?? meta?.attributes?.description ?? "";
  const selectedImage = selectedImageDraft ?? startup?.meta?.docker_image ?? "";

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
    const img = selectedImage;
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
              onChange={(e) => setNameDraft(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-sm text-white"
            />
          </label>
          <label className="block text-xs font-medium text-slate-300">
            Description
            <input
              value={description}
              readOnly={!canEdit}
              onChange={(e) => setDescriptionDraft(e.target.value)}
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
                value={selectedImage}
                disabled={!canEdit}
                onChange={(e) => setSelectedImageDraft(e.target.value)}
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
            Disconnect this server from your Sky-Panel workspace without modifying or deleting anything on your Pterodactyl host.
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
  page = 1,
  totalPages = 1,
  onPageChange,
  onRefresh,
}: {
  items: ActivityItem[] | null;
  loading: boolean;
  page?: number;
  totalPages?: number;
  onPageChange?: (nextPage: number) => void;
  onRefresh: () => void;
}) {
  const [filterText, setFilterText] = useState("");
  const q = filterText.trim().toLowerCase();
  const visibleItems = (items || []).filter(({ attributes: a }) => {
    if (!q) return true;
    const actor = a.relationships?.actor?.attributes?.username || a.relationships?.actor?.attributes?.email || "";
    return (
      a.event.toLowerCase().includes(q) ||
      actor.toLowerCase().includes(q) ||
      (a.ip || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Audit Log</h1>
          <p className="text-xs text-slate-400">Timeline of power, file, plugin, schedule, and subuser events with actor attribution</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label="Filter activity events or actor"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter event, actor, or IP…"
            className="h-8 w-48 rounded-lg border border-[#272d40] bg-[#07090f] px-2.5 text-xs text-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
          />
          <Button type="button" variant="default" size="sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {loading && !items ? (
        <Panel className="flex items-center justify-center gap-2 py-8 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-orange-300" aria-hidden="true" />
          <span>Loading audit log…</span>
        </Panel>
      ) : !items || visibleItems.length === 0 ? (
        <Panel>
          <p className="text-center text-sm text-slate-400">
            {items ? (q ? "No events match your filter." : "No recent activity recorded.") : "Activity log unavailable for this API key (requires activity.read)."}
          </p>
        </Panel>
      ) : (
        <div className="space-y-4">
          <div className="relative space-y-4 pl-6 before:absolute before:bottom-3 before:left-2.5 before:top-3 before:w-px before:bg-[#23283b]">
            {visibleItems.map(({ attributes: a }, idx) => {
              const meta = formatActivityMeta(a.event, a.properties);
              const actor =
                a.relationships?.actor?.attributes?.username || a.relationships?.actor?.attributes?.email;
              return (
                <div key={`${a.timestamp}-${idx}`} className="relative flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#23283b] bg-[#0e111a]/90 px-4 py-3 text-sm backdrop-blur-md">
                  <span className="absolute -left-6 top-4 inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#272d40] bg-[#090b12] text-orange-300">
                    <Activity className="h-3 w-3" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-semibold text-white">{meta.title}</p>
                      <Badge tone={meta.tone}>{a.event}</Badge>
                      {actor && <Badge tone="neutral">@{actor}</Badge>}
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
          {onPageChange && totalPages > 1 && (
            <div className="flex items-center justify-between rounded-xl border border-[#23283b] bg-[#090b12]/90 px-4 py-2 text-xs text-slate-400">
              <span>Page {page} of {totalPages}</span>
              <div className="flex items-center gap-2">
                <Button type="button" variant="default" size="sm" disabled={loading || page <= 1} onClick={() => onPageChange(page - 1)}>
                  Previous
                </Button>
                <Button type="button" variant="default" size="sm" disabled={loading || page >= totalPages} onClick={() => onPageChange(page + 1)}>
                  Next
                </Button>
              </div>
            </div>
          )}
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

const ALL_SUBUSER_PERMISSIONS = [
  "websocket.connect",
  "control.console",
  "control.start",
  "control.stop",
  "control.restart",
  "user.read",
  "user.create",
  "user.update",
  "user.delete",
  "file.read",
  "file.read-content",
  "file.create",
  "file.update",
  "file.delete",
  "file.archive",
  "file.sftp",
  "backup.read",
  "backup.create",
  "backup.download",
  "backup.restore",
  "backup.delete",
  "allocation.read",
  "allocation.create",
  "allocation.update",
  "allocation.delete",
  "startup.read",
  "startup.update",
  "startup.docker-image",
  "database.read",
  "database.create",
  "database.update",
  "database.delete",
  "database.view_password",
  "schedule.read",
  "schedule.create",
  "schedule.update",
  "schedule.delete",
  "settings.rename",
  "settings.reinstall",
  "activity.read",
];

export function InteractiveSubusersTab({
  serverId,
  subusers,
  loading,
  canManage,
  onRefresh,
  onPost,
}: {
  serverId?: string;
  subusers: SubuserItem[] | null;
  loading: boolean;
  canManage: boolean;
  onRefresh: () => void;
  onPost: PanelPostFn;
}) {
  const [showInvite, setShowInvite] = useState(false);
  const [email, setEmail] = useState("");
  const [preset, setPreset] = useState<"operator" | "developer" | "viewer">("operator");
  const [editingUuid, setEditingUuid] = useState<string | null>(null);
  const [editPerms, setEditPerms] = useState<string[]>([]);
  const [availablePerms, setAvailablePerms] = useState<string[]>(ALL_SUBUSER_PERMISSIONS);
  const [permDescriptions, setPermDescriptions] = useState<Record<string, string>>({});
  const [permFilter, setPermFilter] = useState("");
  const [confirmRemoveUuid, setConfirmRemoveUuid] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: "green" | "red" } | null>(null);

  async function discoverPanelPermissions() {
    if (!serverId) return;
    try {
      const res = await fetch(`/api/servers/${encodeURIComponent(serverId)}/panel?view=permissions`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { permissions?: Record<string, { keys?: Record<string, string> }> };
      if (!data.permissions) return;
      const descriptions: Record<string, string> = {};
      const discovered = Object.entries(data.permissions).flatMap(([group, entry]) =>
        Object.entries(entry?.keys || {}).map(([key, desc]) => {
          const full = `${group}.${key}`;
          if (typeof desc === "string" && desc) descriptions[full] = desc;
          return full;
        })
      );
      if (discovered.length > 0) {
        setAvailablePerms(Array.from(new Set([...discovered, ...ALL_SUBUSER_PERMISSIONS])));
        setPermDescriptions(descriptions);
      }
    } catch {
      // Fall back to default permissions list cleanly
    }
  }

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

  async function handleSavePermissions(uuid: string) {
    if (editPerms.length === 0) {
      setFeedback({ text: "Select at least one permission.", tone: "red" });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    const res = await onPost({ op: "updateSubuser", uuid, permissions: editPerms });
    setSubmitting(false);
    if (res.ok) {
      setEditingUuid(null);
      setFeedback({ text: "Subuser permissions updated.", tone: "green" });
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Failed to update permissions.", tone: "red" });
    }
  }

  async function handleRemove(uuid: string, userEmail: string) {
    setFeedback(null);
    setConfirmRemoveUuid(null);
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
            {subusers.map(({ attributes: u }) => {
              const editing = editingUuid === u.uuid;
              const removing = confirmRemoveUuid === u.uuid;
              return (
                <div key={u.uuid} className="space-y-3 px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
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
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="default"
                          size="sm"
                          onClick={() => {
                            if (editing) {
                              setEditingUuid(null);
                            } else {
                              setEditingUuid(u.uuid);
                              setEditPerms(u.permissions);
                              void discoverPanelPermissions();
                            }
                          }}
                        >
                          <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{editing ? "Close" : "Edit Permissions"}</span>
                        </Button>
                        {removing ? (
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="danger"
                              size="sm"
                              onClick={() => void handleRemove(u.uuid, u.email)}
                            >
                              Confirm Remove
                            </Button>
                            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmRemoveUuid(null)}>
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            onClick={() => setConfirmRemoveUuid(u.uuid)}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Remove</span>
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  {editing && canManage && (
                    <div className="space-y-3 rounded-xl border border-[#23283b] bg-[#080a11] p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-200">Permissions ({editPerms.length}/{availablePerms.length})</span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            aria-label="Filter permissions"
                            value={permFilter}
                            onChange={(e) => setPermFilter(e.target.value)}
                            placeholder="Search perms…"
                            className="h-7 w-36 rounded border border-[#272d40] bg-[#07090f] px-2 text-[11px] text-white placeholder:text-slate-500"
                          />
                          {(["operator", "developer", "viewer"] as const).map((pKey) => (
                            <button
                              key={pKey}
                              type="button"
                              onClick={() => setEditPerms(SUBUSER_PRESETS[pKey].perms)}
                              className="cursor-pointer rounded-md border border-[#272d40] bg-[#131722] px-2 py-1 text-[11px] capitalize text-slate-300 hover:text-orange-300"
                            >
                              {pKey} preset
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid max-h-72 grid-cols-2 gap-1.5 overflow-y-auto pr-1 scrollbar sm:grid-cols-4">
                        {availablePerms
                          .filter((perm) => !permFilter.trim() || perm.toLowerCase().includes(permFilter.trim().toLowerCase()))
                          .map((perm) => {
                            const checked = editPerms.includes(perm);
                            return (
                              <label
                                key={perm}
                                title={permDescriptions[perm] || perm}
                                className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#1f2436] bg-[#0b0e17] px-2 py-1.5 font-mono text-[11px] text-slate-300 hover:border-[#2e3650]"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) =>
                                    setEditPerms((prev) =>
                                      e.target.checked ? [...prev, perm] : prev.filter((x) => x !== perm)
                                    )
                                  }
                                  className="h-3.5 w-3.5 accent-orange-600"
                                />
                                <span className="truncate">{perm}</span>
                              </label>
                            );
                          })}
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <Button type="button" variant="ghost" size="sm" onClick={() => setEditingUuid(null)}>
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          variant="teal"
                          size="sm"
                          disabled={submitting}
                          onClick={() => void handleSavePermissions(u.uuid)}
                        >
                          {submitting ? "Saving…" : "Save Permissions"}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function InteractiveDatabasesTab({
  databases,
  databaseLimit,
  loading,
  canManage,
  onRefresh,
  onPost,
  onRevealPassword,
}: {
  databases: DatabaseItem[] | null;
  databaseLimit?: number | null;
  loading: boolean;
  canManage: boolean;
  onRefresh: () => void;
  onPost: PanelPostFn;
  onRevealPassword?: (databaseId: string) => Promise<string | null>;
}) {
  const [showCreate, setShowCreate] = useState(false);
  const [dbName, setDbName] = useState("");
  const [remote, setRemote] = useState("%");
  const [busy, setBusy] = useState(false);
  const [revealedIds, setRevealedIds] = useState<string[]>([]);
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, string>>({});
  const [revealingId, setRevealingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; tone: "ok" | "err" } | null>(null);
  const dbQuotaBlocked =
    typeof databaseLimit === "number" && (databaseLimit === 0 || (databaseLimit > 0 && (databases?.length ?? 0) >= databaseLimit));

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!dbName.trim()) return;
    setBusy(true);
    setFeedback(null);
    const res = await onPost({ op: "createDatabase", database: dbName.trim(), remote: remote.trim() || "%" });
    setBusy(false);
    if (res.ok) {
      setDbName("");
      setRemote("%");
      setShowCreate(false);
      setFeedback({ text: "Database created.", tone: "ok" });
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Could not create database.", tone: "err" });
    }
  }

  async function handleRotate(databaseId: string, name: string) {
    setBusy(true);
    setFeedback(null);
    const res = await onPost({ op: "rotateDatabasePassword", databaseId });
    setBusy(false);
    if (res.ok) {
      setFeedback({ text: `Rotated password for ${name}.`, tone: "ok" });
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Failed to rotate password.", tone: "err" });
    }
  }

  async function handleDelete(databaseId: string, name: string) {
    setBusy(true);
    setFeedback(null);
    const res = await onPost({ op: "deleteDatabase", databaseId });
    setBusy(false);
    setConfirmDeleteId(null);
    if (res.ok) {
      setFeedback({ text: `Deleted database ${name}.`, tone: "ok" });
      onRefresh();
    } else {
      setFeedback({ text: res.error || "Failed to delete database.", tone: "err" });
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-white">Databases</h1>
          <p className="text-xs text-slate-400">Create MySQL databases, copy connection details, and rotate credentials</p>
        </div>
        <div className="flex items-center gap-2">
          {typeof databaseLimit === "number" && (
            <Badge tone={dbQuotaBlocked ? "amber" : "neutral"}>
              Slots: {databases?.length ?? 0}/{databaseLimit}
            </Badge>
          )}
          <Button type="button" variant="default" size="sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
          {canManage && (
            <Button
              type="button"
              variant="teal"
              size="sm"
              disabled={dbQuotaBlocked}
              title={dbQuotaBlocked ? "Database limit reached on plan" : undefined}
              onClick={() => setShowCreate((v) => !v)}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New Database</span>
            </Button>
          )}
        </div>
      </div>

      {dbQuotaBlocked && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
          {databaseLimit === 0
            ? "MySQL databases are disabled (0/0 slots) on this server hosting plan."
            : `All ${databaseLimit}/${databaseLimit} database slots on your plan are in use.`}
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl border px-3.5 py-2 text-xs ${
            feedback.tone === "err"
              ? "border-rose-500/35 bg-rose-500/10 text-rose-200"
              : "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {showCreate && canManage && (
        <Panel>
          <form onSubmit={handleCreate} className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <label className="block text-xs text-slate-300 sm:col-span-5">
              Database Name
              <input
                aria-label="Database name"
                value={dbName}
                onChange={(e) => setDbName(e.target.value)}
                required
                placeholder="luckperms"
                className="mt-1 h-9 w-full rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white"
              />
            </label>
            <label className="block text-xs text-slate-300 sm:col-span-4">
              Connections From
              <input
                aria-label="Allowed connections host"
                value={remote}
                onChange={(e) => setRemote(e.target.value)}
                placeholder="%"
                className="mt-1 h-9 w-full rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-sm text-white"
              />
            </label>
            <div className="flex items-end gap-2 sm:col-span-3">
              <Button type="submit" variant="teal" size="sm" className="h-9 flex-1" disabled={busy}>
                {busy ? "Creating…" : "Create"}
              </Button>
              <Button type="button" variant="ghost" size="sm" className="h-9" onClick={() => setShowCreate(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </Panel>
      )}

      {loading && !databases ? (
        <Panel className="flex items-center justify-center gap-2 py-8 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-orange-300" aria-hidden="true" />
          <span>Loading databases…</span>
        </Panel>
      ) : !databases ? (
        <Panel>
          <p className="text-center text-sm text-slate-400">
            Database access is unavailable for this API key (requires <code className="font-mono text-slate-300">database.read</code>).
          </p>
        </Panel>
      ) : databases.length === 0 ? (
        <Panel className="py-10 text-center">
          <Database className="mx-auto h-7 w-7 text-slate-500" aria-hidden="true" />
          <p className="mt-2 text-sm text-slate-300">No databases provisioned yet</p>
        </Panel>
      ) : (
        <div className="space-y-2.5">
          {databases.map(({ attributes: db }) => {
            const endpoint = `${db.host.address}:${db.host.port}`;
            const password = revealedPasswords[db.id] || db.relationships?.password?.attributes?.password || "";
            const shown = revealedIds.includes(db.id);
            const deleting = confirmDeleteId === db.id;
            return (
              <div key={db.id} className="space-y-3 rounded-2xl border border-[#23283b] bg-[#0e111a]/90 p-4 backdrop-blur-md">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#272d40] bg-[#141926] text-orange-300">
                      <Database className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="font-mono text-sm font-semibold text-white">{db.name}</p>
                      <p className="font-mono text-xs text-slate-400">
                        {endpoint} · user: <span className="text-slate-200">{db.username}</span> · from {db.connections_from}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <CopyButton value={endpoint} label={`endpoint ${endpoint}`} compact />
                    <CopyButton value={db.username} label={`username ${db.username}`} compact />
                    {canManage && (
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        disabled={revealingId === db.id}
                        onClick={async () => {
                          if (shown) {
                            setRevealedIds((prev) => prev.filter((x) => x !== db.id));
                            return;
                          }
                          if (!password && onRevealPassword) {
                            setRevealingId(db.id);
                            const fetched = await onRevealPassword(db.id);
                            setRevealingId(null);
                            if (fetched) {
                              setRevealedPasswords((prev) => ({ ...prev, [db.id]: fetched }));
                            }
                          }
                          setRevealedIds((prev) => (prev.includes(db.id) ? prev : [...prev, db.id]));
                        }}
                      >
                        {shown ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                        <span>{revealingId === db.id ? "Loading…" : shown ? "Hide" : "Password"}</span>
                      </Button>
                    )}
                    {password && <CopyButton value={password} label="database password" compact />}
                    {canManage && (
                      <>
                        <Button type="button" variant="default" size="sm" disabled={busy} onClick={() => void handleRotate(db.id, db.name)}>
                          <KeyRound className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
                          <span>Rotate</span>
                        </Button>
                        {deleting ? (
                          <div className="flex items-center gap-1">
                            <Button type="button" variant="danger" size="sm" disabled={busy} onClick={() => void handleDelete(db.id, db.name)}>
                              Confirm
                            </Button>
                            <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDeleteId(null)}>
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Delete database ${db.name}`}
                            onClick={() => setConfirmDeleteId(db.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {shown && password && (
                  <div className="rounded-xl border border-[#1f2436] bg-[#07090f] px-3 py-2 font-mono text-xs text-orange-200">
                    Password: {password}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
