"use client";

import { useFormStatus } from "react-dom";
import { Loader2, Plus } from "lucide-react";
import { connectServer } from "@/app/actions";
import { Button } from "./ui";

function ConnectSubmitContent({ isPreview }: { isPreview: boolean }) {
  const { pending } = useFormStatus();

  return (
    <div className="space-y-4">
      <label className="block text-xs font-medium text-slate-300">
        Panel URL <span className="text-rose-400">*</span>
        <input
          name="panel"
          type="url"
          required
          disabled={isPreview || pending}
          placeholder="https://panel.heavycore.in"
          className="mt-1.5 h-11 w-full rounded-xl border border-[#272d40] bg-[#07090f] px-3.5 font-mono text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/25 disabled:opacity-50"
        />
      </label>

      <label className="block text-xs font-medium text-slate-300">
        Client API Key (<code className="font-mono text-orange-300">ptlc_...</code>) <span className="text-rose-400">*</span>
        <input
          name="token"
          type="password"
          required
          disabled={isPreview || pending}
          placeholder="ptlc_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
          className="mt-1.5 h-11 w-full rounded-xl border border-[#272d40] bg-[#07090f] px-3.5 font-mono text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/25 disabled:opacity-50"
        />
        <span className="mt-1.5 block text-[11px] text-slate-400">
          Queries <code className="font-mono text-slate-300">GET /api/client</code> to automatically discover all your Minecraft servers, specs, join IP, SFTP endpoint, files, plugins, automated schedule backups, databases, 2FA &amp; SSH keys.
        </span>
      </label>

      {pending && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-3 rounded-xl border border-orange-500/35 bg-orange-500/10 px-4 py-3 text-xs text-orange-200"
        >
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-orange-300" aria-hidden="true" />
          <div>
            <p className="font-semibold text-white">Fetching servers from Pterodactyl API…</p>
            <p className="text-orange-200/80">Verifying credentials and importing your server specs and allocations.</p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <p className="text-xs text-slate-400">
          Your API key is kept strictly on the server and never exposed to browser JavaScript.
        </p>
        <Button type={isPreview ? "button" : "submit"} variant="teal" className="h-10 px-5" disabled={isPreview || pending}>
          {pending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Fetching API…</span>
            </>
          ) : (
            <>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Connect Panel</span>
            </>
          )}
        </Button>
      </div>
    </div>
  );
}

export function ConnectPanelForm({ isPreview = false }: { isPreview?: boolean }) {
  return (
    <form action={isPreview ? undefined : connectServer} className="mt-5">
      <ConnectSubmitContent isPreview={isPreview} />
    </form>
  );
}
