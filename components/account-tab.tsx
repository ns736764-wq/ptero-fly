"use client";

import { useState } from "react";
import {
  Activity,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  Terminal,
  Trash2,
} from "lucide-react";
import { CopyButton } from "./copy-button";
import type { PanelPostFn } from "./ptero-tabs";
import { Badge, Button, Panel } from "./ui";
import type { ActivityItem, PteroAccountInfo, PteroApiKey, PteroSshKey } from "./workspace-views";

export type AccountSnapshot = {
  account: PteroAccountInfo | null;
  sshKeys: PteroSshKey[] | null;
  apiKeys: PteroApiKey[] | null;
  accountActivity: ActivityItem[] | null;
};

export function InteractiveAccountTab({
  serverId,
  data,
  loading,
  canManage,
  onRefresh,
  onPost,
}: {
  serverId: string;
  data: AccountSnapshot | null;
  loading: boolean;
  canManage: boolean;
  onRefresh: () => void;
  onPost: PanelPostFn;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "err" } | null>(null);

  // Email & password update state
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // 2FA setup state
  const [totpSetup, setTotpSetup] = useState<{ imageUrl?: string; secret?: string } | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [totpPassword, setTotpPassword] = useState("");
  const [disable2faPassword, setDisable2faPassword] = useState("");
  const [showDisable2fa, setShowDisable2fa] = useState(false);

  // API keys state
  const [apiKeyDesc, setApiKeyDesc] = useState("");
  const [apiKeyIps, setApiKeyIps] = useState("");
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [confirmDeleteKeyId, setConfirmDeleteKeyId] = useState<string | null>(null);

  // SSH keys state
  const [sshKeyName, setSshKeyName] = useState("");
  const [sshPublicKey, setSshPublicKey] = useState("");
  const [confirmDeleteSsh, setConfirmDeleteSsh] = useState<string | null>(null);

  if (!canManage) {
    return (
      <Panel>
        <p className="text-sm text-slate-400">
          Owner / management permissions are required to view panel account credentials, API keys, and SSH keys.
        </p>
      </Panel>
    );
  }

  const profile = data?.account;
  const sshKeys = data?.sshKeys || [];
  const apiKeys = data?.apiKeys || [];
  const accountActivity = data?.accountActivity || [];

  async function handleUpdateEmail(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await onPost({ op: "updateEmail", email: newEmail.trim(), password: emailPassword });
    setBusy(false);
    if (res.ok) {
      setNewEmail("");
      setEmailPassword("");
      setMsg({ text: "Panel account email updated.", tone: "ok" });
      onRefresh();
    } else {
      setMsg({ text: res.error || "Could not update email.", tone: "err" });
    }
  }

  async function handleUpdatePassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await onPost({
      op: "updatePassword",
      current_password: currentPassword,
      password: newPassword,
      password_confirmation: confirmPassword,
    });
    setBusy(false);
    if (res.ok) {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMsg({ text: "Panel password updated.", tone: "ok" });
    } else {
      setMsg({ text: res.error || "Could not update password.", tone: "err" });
    }
  }

  async function handleFetchTwoFactorSetup() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/servers/${encodeURIComponent(serverId)}/panel?view=twoFactorSetup`, {
        cache: "no-store",
      });
      const json = (await res.json()) as {
        twoFactor?: { image_url_data?: string; secret?: string };
        error?: string;
      };
      if (res.ok && json.twoFactor) {
        setTotpSetup({ imageUrl: json.twoFactor.image_url_data, secret: json.twoFactor.secret });
      } else {
        setMsg({ text: json.error || "Could not load 2FA setup QR.", tone: "err" });
      }
    } catch {
      setMsg({ text: "Failed to request 2FA setup details.", tone: "err" });
    } finally {
      setBusy(false);
    }
  }

  async function handleEnableTwoFactor(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await onPost({ op: "enableTwoFactor", code: totpCode.trim(), password: totpPassword });
    setBusy(false);
    if (res.ok) {
      setTotpSetup(null);
      setTotpCode("");
      setTotpPassword("");
      setMsg({ text: "Two-factor authentication enabled on your panel account.", tone: "ok" });
      onRefresh();
    } else {
      setMsg({ text: res.error || "Could not enable 2FA.", tone: "err" });
    }
  }

  async function handleDisableTwoFactor(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await onPost({ op: "disableTwoFactor", password: disable2faPassword });
    setBusy(false);
    if (res.ok) {
      setDisable2faPassword("");
      setShowDisable2fa(false);
      setMsg({ text: "Two-factor authentication disabled.", tone: "ok" });
      onRefresh();
    } else {
      setMsg({ text: res.error || "Could not disable 2FA.", tone: "err" });
    }
  }

  async function handleCreateApiKey(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setCreatedToken(null);
    const ips = apiKeyIps
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await onPost({ op: "createApiKey", description: apiKeyDesc.trim(), allowed_ips: ips });
    setBusy(false);
    if (res.ok) {
      const keyData = res.apiKey as { attributes?: { identifier?: string }; meta?: { secret_token?: string } } | undefined;
      const fullSecret =
        keyData?.attributes?.identifier && keyData?.meta?.secret_token
          ? `${keyData.attributes.identifier}${keyData.meta.secret_token.startsWith(keyData.attributes.identifier) ? "" : ""}`
          : null;
      const tokenStr = keyData?.meta?.secret_token || fullSecret;
      if (tokenStr) setCreatedToken(tokenStr);
      setApiKeyDesc("");
      setApiKeyIps("");
      setMsg({ text: "Client API key created. Copy the secret token now—it will not be shown again.", tone: "ok" });
      onRefresh();
    } else {
      setMsg({ text: res.error || "Could not create API key.", tone: "err" });
    }
  }

  async function handleDeleteApiKey(identifier: string) {
    setBusy(true);
    setMsg(null);
    const res = await onPost({ op: "deleteApiKey", identifier });
    setBusy(false);
    setConfirmDeleteKeyId(null);
    if (res.ok) {
      setMsg({ text: "API key revoked.", tone: "ok" });
      onRefresh();
    } else {
      setMsg({ text: res.error || "Could not revoke API key.", tone: "err" });
    }
  }

  async function handleAddSshKey(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await onPost({ op: "addSshKey", name: sshKeyName.trim(), public_key: sshPublicKey.trim() });
    setBusy(false);
    if (res.ok) {
      setSshKeyName("");
      setSshPublicKey("");
      setMsg({ text: "SSH public key added for SFTP authentication.", tone: "ok" });
      onRefresh();
    } else {
      setMsg({ text: res.error || "Could not add SSH key.", tone: "err" });
    }
  }

  async function handleDeleteSshKey(fingerprint: string) {
    setBusy(true);
    setMsg(null);
    const res = await onPost({ op: "deleteSshKey", fingerprint });
    setBusy(false);
    setConfirmDeleteSsh(null);
    if (res.ok) {
      setMsg({ text: "SSH key removed.", tone: "ok" });
      onRefresh();
    } else {
      setMsg({ text: res.error || "Could not remove SSH key.", tone: "err" });
    }
  }

  return (
    <div className="space-y-5">
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23283b] pb-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/30 bg-orange-500/15 text-orange-300">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-lg font-semibold text-white">Panel Account &amp; Security</h1>
              <p className="text-xs text-slate-400">
                Manage Pterodactyl profile, 2FA, Client API keys, SFTP SSH keys, and security audit logs
              </p>
            </div>
          </div>
          <Button type="button" variant="default" size="sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
        </div>

        {msg && (
          <p className={`mt-3 text-xs ${msg.tone === "err" ? "text-rose-300" : "text-orange-300"}`}>
            {msg.text}
          </p>
        )}

        {loading && !data ? (
          <div className="mt-4 flex items-center justify-center gap-2 py-8 text-sm text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-orange-300" aria-hidden="true" />
            <span>Loading Pterodactyl account details…</span>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {/* Profile & Email */}
            <div className="rounded-xl border border-[#23283b] bg-[#090b12]/90 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                  <Mail className="h-4 w-4 text-orange-300" aria-hidden="true" />
                  <span>Panel Profile &amp; Email</span>
                </span>
                {profile?.admin && <Badge tone="purple">Panel Admin</Badge>}
              </div>
              {profile ? (
                <div className="mt-3 space-y-1 text-xs text-slate-300">
                  <p>
                    <span className="text-slate-500">Username:</span>{" "}
                    <span className="font-mono text-white">{profile.username}</span>
                  </p>
                  <p>
                    <span className="text-slate-500">Email:</span>{" "}
                    <span className="font-mono text-white">{profile.email}</span>
                  </p>
                  {(profile.first_name || profile.last_name) && (
                    <p>
                      <span className="text-slate-500">Name:</span>{" "}
                      {[profile.first_name, profile.last_name].filter(Boolean).join(" ")}
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-3 text-xs text-slate-500">Profile metadata unavailable.</p>
              )}

              <form onSubmit={handleUpdateEmail} className="mt-4 space-y-2 border-t border-[#1f2436] pt-3">
                <input
                  type="email"
                  required
                  aria-label="New panel email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="New email address"
                  className="h-9 w-full rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-sm text-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                />
                <input
                  type="password"
                  required
                  aria-label="Current password to confirm email change"
                  value={emailPassword}
                  onChange={(e) => setEmailPassword(e.target.value)}
                  placeholder="Current panel password"
                  className="h-9 w-full rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-sm text-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                />
                <Button type="submit" variant="default" size="sm" disabled={busy}>
                  Update Email
                </Button>
              </form>
            </div>

            {/* Password & 2FA */}
            <div className="rounded-xl border border-[#23283b] bg-[#090b12]/90 p-4 space-y-4">
              <div>
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                  <Lock className="h-4 w-4 text-orange-300" aria-hidden="true" />
                  <span>Change Panel Password</span>
                </span>
                <form onSubmit={handleUpdatePassword} className="mt-3 space-y-2">
                  <input
                    type="password"
                    required
                    aria-label="Current panel password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                    className="h-9 w-full rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-sm text-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="password"
                      required
                      minLength={8}
                      aria-label="New panel password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password (8+)"
                      className="h-9 w-full rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-sm text-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      aria-label="Confirm new panel password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Confirm password"
                      className="h-9 w-full rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-sm text-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                    />
                  </div>
                  <Button type="submit" variant="default" size="sm" disabled={busy}>
                    Change Password
                  </Button>
                </form>
              </div>

              <div className="border-t border-[#1f2436] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                    <ShieldCheck className="h-4 w-4 text-orange-300" aria-hidden="true" />
                    <span>Two-Factor Auth (TOTP)</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <Button type="button" variant="default" size="sm" disabled={busy} onClick={() => void handleFetchTwoFactorSetup()}>
                      Setup 2FA QR
                    </Button>
                    <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setShowDisable2fa((v) => !v)}>
                      Disable 2FA
                    </Button>
                  </div>
                </div>

                {totpSetup && (
                  <form onSubmit={handleEnableTwoFactor} className="mt-3 space-y-2 rounded-lg border border-orange-500/30 bg-[#07090f] p-3 text-xs">
                    {totpSetup.imageUrl && (
                      <div className="flex items-center gap-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={totpSetup.imageUrl} alt="2FA QR Code" className="h-24 w-24 rounded bg-white p-1" />
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="text-slate-300">Scan with Google Authenticator / Authy or enter secret:</p>
                          {totpSetup.secret && (
                            <div className="flex items-center gap-1.5">
                              <code className="truncate font-mono text-orange-300">{totpSetup.secret}</code>
                              <CopyButton value={totpSetup.secret} label="Copy" />
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        aria-label="6-digit 2FA verification code"
                        value={totpCode}
                        onChange={(e) => setTotpCode(e.target.value)}
                        placeholder="6-digit TOTP code"
                        maxLength={6}
                        className="h-8 rounded border border-[#272d40] bg-[#0b0e17] px-2.5 font-mono text-xs text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                      />
                      <input
                        type="password"
                        aria-label="Current password for 2FA"
                        value={totpPassword}
                        onChange={(e) => setTotpPassword(e.target.value)}
                        placeholder="Password (if required)"
                        className="h-8 rounded border border-[#272d40] bg-[#0b0e17] px-2.5 text-xs text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <Button type="submit" variant="teal" size="sm" disabled={busy}>
                        Enable 2FA
                      </Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setTotpSetup(null)}>
                        Cancel
                      </Button>
                    </div>
                  </form>
                )}

                {showDisable2fa && (
                  <form onSubmit={handleDisableTwoFactor} className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      type="password"
                      required
                      aria-label="Current password to disable 2FA"
                      value={disable2faPassword}
                      onChange={(e) => setDisable2faPassword(e.target.value)}
                      placeholder="Current password to disable 2FA"
                      className="h-8 flex-1 rounded-lg border border-[#272d40] bg-[#07090f] px-2.5 text-xs text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
                    />
                    <Button type="submit" variant="danger" size="sm" disabled={busy}>
                      Confirm Disable
                    </Button>
                  </form>
                )}
              </div>
            </div>
          </div>
        )}
      </Panel>

      {/* Client API Keys */}
      <Panel>
        <div className="flex items-center justify-between gap-2 border-b border-[#23283b] pb-3">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-orange-300" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-white">Client API Keys</h2>
          </div>
          <span className="font-mono text-xs text-slate-400 tabular-nums">{apiKeys.length} active</span>
        </div>

        <form onSubmit={handleCreateApiKey} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <input
            required
            aria-label="API key description"
            value={apiKeyDesc}
            onChange={(e) => setApiKeyDesc(e.target.value)}
            placeholder="Description (e.g. Deploy script)"
            className="h-9 rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-sm text-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
          />
          <input
            aria-label="Allowed IPs comma separated"
            value={apiKeyIps}
            onChange={(e) => setApiKeyIps(e.target.value)}
            placeholder="Allowed IPs (optional, comma-separated)"
            className="h-9 rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-xs text-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
          />
          <Button type="submit" variant="teal" size="sm" className="h-9 px-4" disabled={busy}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Create Key</span>
          </Button>
        </form>

        {createdToken && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-emerald-200">New API Key Secret (shown once):</p>
              <code className="mt-0.5 block break-all font-mono text-white">{createdToken}</code>
            </div>
            <CopyButton value={createdToken} label="Copy Token" />
          </div>
        )}

        {apiKeys.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">No Client API keys found for this panel account.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[#1f2436] overflow-hidden rounded-xl border border-[#23283b] bg-[#090b12]/90">
            {apiKeys.map((k) => {
              const a = k.attributes;
              const isConfirming = confirmDeleteKeyId === a.identifier;
              return (
                <li key={a.identifier} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-white">{a.description}</p>
                    <p className="font-mono text-slate-400">
                      {a.identifier}
                      {a.allowed_ips && a.allowed_ips.length > 0 ? ` · IPs: ${a.allowed_ips.join(", ")}` : " · Any IP"}
                      {a.last_used_at ? ` · Last used ${new Date(a.last_used_at).toLocaleDateString()}` : " · Never used"}
                    </p>
                  </div>
                  {isConfirming ? (
                    <div className="flex items-center gap-1">
                      <Button type="button" variant="danger" size="sm" disabled={busy} onClick={() => void handleDeleteApiKey(a.identifier)}>
                        Revoke
                      </Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDeleteKeyId(null)}>
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => setConfirmDeleteKeyId(a.identifier)}
                      aria-label={`Revoke API key ${a.description}`}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {/* SFTP SSH Keys */}
      <Panel>
        <div className="flex items-center justify-between gap-2 border-b border-[#23283b] pb-3">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-orange-300" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-white">SFTP SSH Public Keys</h2>
          </div>
          <span className="font-mono text-xs text-slate-400 tabular-nums">{sshKeys.length} keys</span>
        </div>

        <form onSubmit={handleAddSshKey} className="mt-3 space-y-2">
          <div className="grid gap-2 sm:grid-cols-[220px_1fr_auto]">
            <input
              required
              aria-label="SSH key name"
              value={sshKeyName}
              onChange={(e) => setSshKeyName(e.target.value)}
              placeholder="Key name (e.g. MacBook Pro)"
              className="h-9 rounded-lg border border-[#272d40] bg-[#07090f] px-3 text-sm text-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
            />
            <input
              required
              aria-label="SSH public key"
              value={sshPublicKey}
              onChange={(e) => setSshPublicKey(e.target.value)}
              placeholder="ssh-ed25519 AAAAC3NzaC1lZDI1NTE5..."
              className="h-9 rounded-lg border border-[#272d40] bg-[#07090f] px-3 font-mono text-xs text-white placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
            />
            <Button type="submit" variant="teal" size="sm" className="h-9 px-4" disabled={busy}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add SSH Key</span>
            </Button>
          </div>
        </form>

        {sshKeys.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">No SSH public keys stored on this account.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[#1f2436] overflow-hidden rounded-xl border border-[#23283b] bg-[#090b12]/90">
            {sshKeys.map((k) => {
              const a = k.attributes;
              const isConfirming = confirmDeleteSsh === a.fingerprint;
              return (
                <li key={a.fingerprint} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-white">{a.name}</p>
                    <p className="truncate font-mono text-slate-400">SHA256:{a.fingerprint}</p>
                  </div>
                  {isConfirming ? (
                    <div className="flex items-center gap-1">
                      <Button type="button" variant="danger" size="sm" disabled={busy} onClick={() => void handleDeleteSshKey(a.fingerprint)}>
                        Remove
                      </Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDeleteSsh(null)}>
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => setConfirmDeleteSsh(a.fingerprint)}
                      aria-label={`Remove SSH key ${a.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {/* Account Activity */}
      <Panel>
        <div className="flex items-center gap-2 border-b border-[#23283b] pb-3">
          <Activity className="h-4 w-4 text-orange-300" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white">Panel Account Audit Log</h2>
        </div>
        {accountActivity.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">No recent account security events recorded.</p>
        ) : (
          <ul className="mt-3 divide-y divide-[#1f2436] overflow-hidden rounded-xl border border-[#23283b] bg-[#090b12]/90">
            {accountActivity.slice(0, 15).map((item, idx) => (
              <li key={`${item.attributes.event}-${item.attributes.timestamp}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs">
                <span className="font-mono text-slate-200">{item.attributes.event}</span>
                <div className="flex items-center gap-3 text-slate-400 tabular-nums">
                  {item.attributes.ip && <span className="font-mono">{item.attributes.ip}</span>}
                  <span>{new Date(item.attributes.timestamp).toLocaleString()}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
