"use client";

import { useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { login, signup } from "@/app/actions";
import { createClient } from "@/lib/supabase/client";
import { Button } from "./ui";

function GoogleGlyph() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.64v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.9Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.88-3.02c-1.07.72-2.44 1.15-4.05 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.11A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.11Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.11c.95-2.84 3.6-4.95 6.72-4.95Z"
      />
    </svg>
  );
}

function DiscordGlyph() {
  return (
    <svg className="h-4 w-4 shrink-0 text-[#5865F2]" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.32 4.37a19.79 19.79 0 0 0-4.89-1.52.07.07 0 0 0-.08.04c-.21.38-.44.87-.61 1.25a18.27 18.27 0 0 0-5.48 0c-.17-.39-.41-.87-.62-1.25a.08.08 0 0 0-.08-.04A19.74 19.74 0 0 0 3.68 4.37a.07.07 0 0 0-.03.03C.53 9.05-.32 13.58.1 18.06a.08.08 0 0 0 .03.06 19.9 19.9 0 0 0 5.99 3.03.08.08 0 0 0 .08-.03c.46-.63.87-1.3 1.22-2a.08.08 0 0 0-.04-.11 13.1 13.1 0 0 1-1.87-.9.08.08 0 0 1-.01-.12c.13-.09.25-.19.37-.29a.08.08 0 0 1 .08-.01c3.93 1.79 8.18 1.79 12.06 0a.08.08 0 0 1 .08.01c.12.1.24.2.37.29a.08.08 0 0 1-.01.13c-.6.35-1.22.65-1.87.89a.08.08 0 0 0-.04.11c.36.7.77 1.37 1.22 2a.08.08 0 0 0 .08.03 19.83 19.83 0 0 0 6-3.03.08.08 0 0 0 .03-.05c.5-5.18-.84-9.68-3.55-13.66a.06.06 0 0 0-.03-.03ZM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.96 2.42-2.16 2.42Zm7.97 0c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42Z" />
    </svg>
  );
}

function AppleGlyph() {
  return (
    <svg className="h-4 w-4 shrink-0 text-white" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M16.37 1.63c0 1.14-.47 2.24-1.21 3.04-.78.84-2.06 1.49-3.16 1.4-.15-1.11.41-2.29 1.15-3.07.79-.83 2.14-1.45 3.22-1.37Zm3.57 14.95c-.35.8-.77 1.54-1.26 2.22-.67.93-1.22 1.57-1.64 1.92-.66.6-1.37.91-2.13.93-.54 0-1.2-.15-1.97-.47-.78-.31-1.49-.47-2.14-.47-.68 0-1.42.16-2.2.47-.79.32-1.42.48-1.9.5-.74.03-1.47-.29-2.2-.96-.47-.4-1.04-1.07-1.7-2-.73-1.03-1.33-2.22-1.8-3.57-.5-1.46-.75-2.88-.75-4.24 0-1.57.34-2.92 1.03-4.06A5.95 5.95 0 0 1 7.64 7.7c.75 0 1.61.23 2.57.68.96.46 1.58.69 1.85.69.21 0 .9-.27 2.06-.8 1.1-.49 2.03-.7 2.79-.62 2.06.17 3.61.98 4.65 2.45-1.84 1.12-2.75 2.68-2.73 4.7.02 1.57.59 2.88 1.71 3.92.51.48 1.08.85 1.72 1.11-.14.41-.29.81-.42 1.15Z" />
    </svg>
  );
}

const OAUTH_PROVIDERS = [
  { id: "google", label: "Google", icon: <GoogleGlyph /> },
  { id: "discord", label: "Discord", icon: <DiscordGlyph /> },
  { id: "apple", label: "Apple", icon: <AppleGlyph /> },
] as const;

type OAuthProviderId = (typeof OAUTH_PROVIDERS)[number]["id"];

function SubmitButton({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="teal" className="mt-2 h-10 w-full" disabled={pending}>
      {pending ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>{pendingLabel}</span>
        </>
      ) : (
        <span>{label}</span>
      )}
    </Button>
  );
}

export function AuthCard({ initialMode = "signin" }: { initialMode?: "signin" | "signup" }) {
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [showPassword, setShowPassword] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<OAuthProviderId | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string; confirm?: string; oauth?: string }>({});
  const errorSummaryRef = useRef<HTMLDivElement | null>(null);

  async function handleOAuthLogin(provider: OAuthProviderId, label: string) {
    setOauthLoading(provider);
    setFieldErrors({});
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) {
        setFieldErrors({ oauth: error.message || `Could not start ${label} sign-in.` });
        setOauthLoading(null);
        requestAnimationFrame(() => errorSummaryRef.current?.focus());
      }
    } catch {
      setFieldErrors({ oauth: `${label} authentication is not configured yet on this deployment.` });
      setOauthLoading(null);
      requestAnimationFrame(() => errorSummaryRef.current?.focus());
    }
  }

  function handleFormSubmit(e: React.FormEvent<HTMLFormElement>) {
    const errs: { email?: string; password?: string; confirm?: string } = {};
    if (!email.trim() || !email.includes("@")) {
      errs.email = "Enter a valid email address.";
    }
    if (mode === "signup") {
      if (password.length < 8) {
        errs.password = "Use at least 8 characters for your password.";
      }
      if (password !== confirmPassword) {
        errs.confirm = "Passwords do not match.";
      }
    } else if (!password) {
      errs.password = "Enter your password.";
    }

    if (Object.keys(errs).length > 0) {
      e.preventDefault();
      setFieldErrors(errs);
      requestAnimationFrame(() => errorSummaryRef.current?.focus());
      return;
    }
    setFieldErrors({});
  }

  const errorEntries = Object.entries(fieldErrors).filter(([, v]) => Boolean(v));

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold text-white">
          {mode === "signin" ? "Sign in to workspace" : "Create workspace account"}
        </h2>
        <div
          role="tablist"
          aria-label="Authentication mode"
          className="inline-flex rounded-xl border border-[#23283b] bg-[#07080d] p-0.5 text-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signin"}
            onClick={() => {
              setMode("signin");
              setFieldErrors({});
            }}
            className={`cursor-pointer rounded-lg px-3 py-1.5 font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${
              mode === "signin" ? "bg-orange-600/85 text-white shadow-sm" : "text-slate-400 hover:text-white"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signup"}
            onClick={() => {
              setMode("signup");
              setFieldErrors({});
            }}
            className={`cursor-pointer rounded-lg px-3 py-1.5 font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 ${
              mode === "signup" ? "bg-orange-600/85 text-white shadow-sm" : "text-slate-400 hover:text-white"
            }`}
          >
            Sign Up
          </button>
        </div>
      </div>

      <p className="mt-1 text-xs text-slate-400">
        {mode === "signin"
          ? "Pterodactyl Client API keys remain encrypted on the server and are never exposed to the browser."
          : "Create a free Ptero-Fly account, then optionally turn on TOTP Authenticator 2FA inside your workspace."}
      </p>

      {errorEntries.length > 0 && (
        <div
          ref={errorSummaryRef}
          tabIndex={-1}
          role="alert"
          className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
        >
          <p className="font-semibold text-rose-100">Please fix the following:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {errorEntries.map(([key, msg]) => (
              <li key={key}>{msg}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {OAUTH_PROVIDERS.map((p) => {
            const loading = oauthLoading === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-label={`Continue with ${p.label}`}
                onClick={() => void handleOAuthLogin(p.id, p.label)}
                disabled={oauthLoading !== null}
                className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#2c334b] bg-[#121623] px-3 text-sm font-medium text-white shadow-sm transition hover:border-orange-500/45 hover:bg-[#171c2d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400 disabled:opacity-60"
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin text-orange-300" aria-hidden="true" /> : p.icon}
                <span>{loading ? "Wait…" : p.label}</span>
              </button>
            );
          })}
        </div>

        <div className="relative my-5 flex items-center">
          <div className="flex-1 border-t border-[#23283b]" />
          <span className="px-3 text-[11px] uppercase tracking-wider text-slate-500">or use email</span>
          <div className="flex-1 border-t border-[#23283b]" />
        </div>
      </div>

      <form action={mode === "signin" ? login : signup} onSubmit={handleFormSubmit} className="space-y-3.5" noValidate>
        <div>
          <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300">
            Email address
          </label>
          <input
            id="auth-email"
            name="email"
            type="email"
            autoComplete={mode === "signin" ? "username" : "email"}
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "auth-email-error" : undefined}
            placeholder="player@example.com"
            className="mt-1.5 h-10 w-full rounded-xl border border-[#272d40] bg-[#07080d] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/25"
          />
          {fieldErrors.email && (
            <p id="auth-email-error" className="mt-1 text-xs text-rose-300">
              {fieldErrors.email}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300">
            Password {mode === "signup" && <span className="text-slate-500">(min 8 chars)</span>}
          </label>
          <div className="relative mt-1.5">
            <input
              id="auth-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              required
              minLength={mode === "signup" ? 8 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? "auth-password-error" : undefined}
              placeholder="••••••••••••"
              className="h-10 w-full rounded-xl border border-[#272d40] bg-[#07080d] px-3.5 pr-10 text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/25"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-slate-400 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
            >
              {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>
          {fieldErrors.password && (
            <p id="auth-password-error" className="mt-1 text-xs text-rose-300">
              {fieldErrors.password}
            </p>
          )}
        </div>

        {mode === "signup" && (
          <div>
            <label htmlFor="auth-confirm-password" className="block text-xs font-medium text-slate-300">
              Confirm Password
            </label>
            <input
              id="auth-confirm-password"
              name="confirmPassword"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              aria-invalid={Boolean(fieldErrors.confirm)}
              aria-describedby={fieldErrors.confirm ? "auth-confirm-error" : undefined}
              placeholder="••••••••••••"
              className="mt-1.5 h-10 w-full rounded-xl border border-[#272d40] bg-[#07080d] px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-500/25"
            />
            {fieldErrors.confirm && (
              <p id="auth-confirm-error" className="mt-1 text-xs text-rose-300">
                {fieldErrors.confirm}
              </p>
            )}
          </div>
        )}

        <SubmitButton
          label={mode === "signin" ? "Sign In" : "Create Account"}
          pendingLabel={mode === "signin" ? "Signing in…" : "Creating account…"}
        />
      </form>
    </div>
  );
}
