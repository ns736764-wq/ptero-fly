"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LogOut, ShieldCheck, Trash2, X } from "lucide-react";
import { logout } from "@/app/actions";
import { createClient } from "@/lib/supabase/client";
import { CopyButton } from "./copy-button";
import { Badge, Button, Panel } from "./ui";

function qrSrc(raw: string) {
  return raw.startsWith("data:") ? raw : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(raw)}`;
}

/**
 * Full-screen MFA challenge gate shown when an authenticated Supabase user
 * has an enrolled TOTP authenticator (`nextLevel === "aal2"`) at `aal1`.
 */
export function MfaChallengeCard({ userEmail }: { userEmail?: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = code.replace(/\s+/g, "");
    if (!/^\d{6}$/.test(cleaned)) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data: factors, error: listErr } = await supabase.auth.mfa.listFactors();
      const factor = factors?.totp?.find((f) => f.status === "verified") || factors?.totp?.[0];
      if (listErr || !factor) {
        setError(listErr?.message || "No verified TOTP authenticator found.");
        setBusy(false);
        return;
      }
      const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({ factorId: factor.id });
      if (chErr || !challenge) {
        setError(chErr?.message || "Failed to initiate MFA challenge.");
        setBusy(false);
        return;
      }
      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId: factor.id,
        challengeId: challenge.id,
        code: cleaned,
      });
      if (verErr) {
        setError(verErr.message || "Invalid verification code. Try again.");
        setBusy(false);
        return;
      }
      router.refresh();
    } catch {
      setError("Authenticator verification failed.");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto my-12 max-w-md px-4">
      <Panel className="p-6">
        <div className="flex items-center gap-3 border-b border-[#23283b] pb-4">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-orange-500/35 bg-orange-500/15 text-orange-300">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg font-semibold text-white">Authenticator Verification</h1>
            <p className="text-xs text-slate-400">
              {userEmail ? `Verify login for ${userEmail}` : "Enter your 6-digit TOTP authenticator code"}
            </p>
          </div>
        </div>

        <form onSubmit={handleVerify} className="mt-4 space-y-4">
          <div>
            <label htmlFor="mfa-totp-code" className="block text-xs font-medium text-slate-300">
              6-Digit Authenticator Code
            </label>
            <input
              id="mfa-totp-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              className="mt-1.5 h-11 w-full rounded-xl border border-[#272d40] bg-[#07080d] px-4 text-center font-mono text-lg tracking-[0.3em] text-white placeholder:text-slate-600 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/25"
            />
          </div>

          {error && (
            <p role="alert" className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </p>
          )}

          <Button type="submit" variant="teal" className="h-10 w-full" disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="h-4 w-4" aria-hidden="true" />}
            <span>{busy ? "Verifying…" : "Verify & Enter Workspace"}</span>
          </Button>
        </form>

        <form action={logout} className="mt-4 border-t border-[#23283b] pt-4 text-center">
          <Button type="submit" variant="ghost" size="sm">
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign out instead</span>
          </Button>
        </form>
      </Panel>
    </div>
  );
}

/**
 * Compact header/toolbar control + native dialog for managing Supabase TOTP 2FA on the Ptero-Fly account.
 */
export function WorkspaceAuthenticatorButton() {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const pointerDownOutsideRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [factors, setFactors] = useState<Array<{ id: string; friendly_name?: string; status: string }>>([]);
  const [enrollData, setEnrollData] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [msg, setMsg] = useState<{ text: string; tone: "ok" | "err" } | null>(null);

  const loadFactors = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = createClient();
      const { data } = await supabase.auth.mfa.listFactors();
      setFactors(data?.totp || []);
    } catch {
      setMsg({ text: "Could not read authenticator status.", tone: "err" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    else if (!open && dlg.open) dlg.close();
  }, [open]);

  async function startEnroll() {
    setBusy(true);
    setMsg(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Ptero-Fly Authenticator",
      });
      if (error || !data) {
        setMsg({ text: error?.message || "Could not start authenticator enrollment.", tone: "err" });
      } else {
        setEnrollData({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
      }
    } catch {
      setMsg({ text: "Authenticator enrollment unavailable.", tone: "err" });
    } finally {
      setBusy(false);
    }
  }

  async function confirmEnroll(e: React.FormEvent) {
    e.preventDefault();
    if (!enrollData) return;
    setBusy(true);
    setMsg(null);
    try {
      const supabase = createClient();
      const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({ factorId: enrollData.id });
      if (chErr || !challenge) {
        setMsg({ text: chErr?.message || "Challenge failed.", tone: "err" });
        setBusy(false);
        return;
      }
      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId: enrollData.id,
        challengeId: challenge.id,
        code: verifyCode.trim(),
      });
      if (verErr) {
        setMsg({ text: verErr.message || "Invalid 6-digit code.", tone: "err" });
      } else {
        setEnrollData(null);
        setVerifyCode("");
        setMsg({ text: "Authenticator 2FA activated on your account.", tone: "ok" });
        await loadFactors();
      }
    } catch {
      setMsg({ text: "Failed to verify authenticator code.", tone: "err" });
    } finally {
      setBusy(false);
    }
  }

  async function removeFactor(factorId: string) {
    setBusy(true);
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) {
        setMsg({ text: error.message || "Could not remove authenticator.", tone: "err" });
      } else {
        setMsg({ text: "Authenticator removed.", tone: "ok" });
        await loadFactors();
      }
    } catch {
      setMsg({ text: "Failed to remove authenticator.", tone: "err" });
    } finally {
      setBusy(false);
    }
  }

  const verifiedCount = factors.filter((f) => f.status === "verified").length;

  return (
    <>
      <Button
        type="button"
        variant="default"
        size="sm"
        onClick={() => {
          setOpen(true);
          void loadFactors();
        }}
      >
        <ShieldCheck className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
        <span>2FA</span>
      </Button>

      <dialog
        ref={dialogRef}
        closedby="any"
        aria-labelledby="workspace-2fa-title"
        onClose={() => {
          setOpen(false);
          setEnrollData(null);
        }}
        onPointerDown={(e) => {
          pointerDownOutsideRef.current = e.target === dialogRef.current;
        }}
        onPointerUp={(e) => {
          if (pointerDownOutsideRef.current && e.target === dialogRef.current) setOpen(false);
          pointerDownOutsideRef.current = false;
        }}
        className="m-auto w-full max-w-md rounded-2xl border border-[#23283b] bg-[#0e111a] p-5 text-slate-100 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#23283b] pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-orange-300" aria-hidden="true" />
            <h2 id="workspace-2fa-title" className="text-base font-semibold text-white">
              Workspace Authenticator (2FA)
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close authenticator dialog"
            className="cursor-pointer rounded-md p-1 text-slate-400 hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-3 text-xs text-slate-400">
          Protect your Ptero-Fly login (Email &amp; Google OAuth) with a TOTP authenticator app via Supabase MFA.
        </p>

        {msg && (
          <p className={`mt-3 text-xs ${msg.tone === "err" ? "text-rose-300" : "text-emerald-300"}`}>
            {msg.text}
          </p>
        )}

        {loading ? (
          <div className="mt-4 flex items-center justify-center gap-2 py-6 text-xs text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-orange-300" aria-hidden="true" />
            <span>Checking authenticator status…</span>
          </div>
        ) : enrollData ? (
          <form onSubmit={confirmEnroll} className="mt-4 space-y-3 rounded-xl border border-orange-500/30 bg-[#07090f] p-3.5 text-xs">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrSrc(enrollData.qr)} alt="Authenticator QR code" className="h-24 w-24 rounded bg-white p-1" />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-slate-300">Scan QR or enter manual secret:</p>
                <div className="flex items-center gap-1.5">
                  <code className="truncate font-mono text-orange-300">{enrollData.secret}</code>
                  <CopyButton value={enrollData.secret} label="Copy" />
                </div>
              </div>
            </div>
            <input
              inputMode="numeric"
              maxLength={6}
              required
              aria-label="6-digit authenticator code"
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value)}
              placeholder="Enter 6-digit code"
              className="h-9 w-full rounded-lg border border-[#272d40] bg-[#0b0e17] px-3 font-mono text-sm text-white focus:outline-none focus:ring-2 focus:ring-orange-400"
            />
            <div className="flex items-center justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setEnrollData(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="teal" size="sm" disabled={busy}>
                Verify &amp; Enable
              </Button>
            </div>
          </form>
        ) : (
          <div className="mt-4 space-y-3">
            {verifiedCount > 0 ? (
              <div className="space-y-2">
                {factors
                  .filter((f) => f.status === "verified")
                  .map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between rounded-xl border border-[#23283b] bg-[#090b12] px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <Badge tone="green">Active</Badge>
                        <span className="font-medium text-white">{f.friendly_name || "Authenticator App"}</span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => void removeFactor(f.id)}
                        aria-label="Disable authenticator"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                      </Button>
                    </div>
                  ))}
              </div>
            ) : (
              <div className="rounded-xl border border-[#23283b] bg-[#090b12] p-3 text-xs text-slate-400">
                No authenticator app enrolled yet.
              </div>
            )}

            <Button type="button" variant="teal" size="sm" className="w-full" disabled={busy} onClick={() => void startEnroll()}>
              {verifiedCount > 0 ? "Add Another Authenticator" : "Set Up Authenticator App"}
            </Button>
          </div>
        )}
      </dialog>
    </>
  );
}
