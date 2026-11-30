"use client";

import { useState, type FormEvent } from "react";
import { authClient, signInWithGoogle } from "@/lib/auth-client";
import { GoogleIcon } from "./GoogleIcon";
import { ThemeToggle } from "./ThemeToggle";
import { Spinner } from "./ui/loading";

type Mode = "sign-in" | "sign-up";

// Errors Better Auth puts in ?error= after a failed Google sign-in, plus our own.
const URL_ERRORS: Record<string, string> = {
  banned: "This account has been banned from WS Chat.",
  account_not_linked: "That email already has a password account. Sign in with email and password instead.",
  access_denied: "Google sign-in was cancelled.",
};

const field =
  "mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2.5 text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";

export function LoginScreen({
  next,
  error: urlError,
  signedOut,
  emailEnabled,
}: {
  next: string | null;
  error: string | null;
  signedOut: boolean;
  emailEnabled: boolean;
}) {
  // Both login methods finish at /auth/continue, which loads the profile and routes by role.
  const continueUrl = `/auth/continue${next ? `?next=${encodeURIComponent(next)}` : ""}`;
  const [mode, setMode] = useState<Mode>("sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<"google" | "email" | null>(null);
  const [error, setError] = useState<string | null>(
    urlError ? (URL_ERRORS[urlError.toLowerCase()] ?? "Sign-in failed. Please try again.") : null,
  );

  async function google() {
    setBusy("google");
    setError(null);
    const { error } = await signInWithGoogle(continueUrl);
    if (error) {
      setBusy(null);
      setError(error.message ?? "Couldn't start Google sign-in.");
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy("email");
    setError(null);
    const { error } =
      mode === "sign-in"
        ? await authClient.signIn.email({ email: email.trim(), password })
        : await authClient.signUp.email({ name: name.trim(), email: email.trim(), password });
    if (error) {
      setBusy(null);
      setError(error.message ?? "Something went wrong. Please try again.");
      return;
    }
    window.location.assign(continueUrl); // profile call decides where to go next
  }

  const switchMode = (m: Mode) => {
    setMode(m);
    setError(null);
  };

  return (
    <main className="grid min-h-dvh bg-zinc-50 lg:grid-cols-2 dark:bg-zinc-950">
      {/* Brand panel (desktop) */}
      <section className="relative hidden overflow-hidden bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-white/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-fuchsia-300/20 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-xl backdrop-blur">💬</div>
          <span className="text-lg font-semibold">WS Chat</span>
        </div>
        <div className="relative max-w-md">
          <h2 className="text-4xl font-semibold leading-tight tracking-tight">Talk in real time, pick up where you left off.</h2>
          <ul className="mt-8 space-y-4 text-white/90">
            {[
              ["⚡", "Live rooms", "Messages, typing and presence the moment they happen."],
              ["🕘", "History that sticks", "Every room keeps its conversation, so you never lose context."],
              ["🛡️", "Moderated", "Admins keep rooms friendly, with every action on record."],
            ].map(([icon, title, body]) => (
              <li key={title} className="flex gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15">{icon}</span>
                <span>
                  <span className="block font-medium text-white">{title}</span>
                  <span className="text-sm text-white/75">{body}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-white/60">Built with Next.js, Pusher and MongoDB Atlas.</p>
      </section>

      {/* Form */}
      <section className="relative flex items-center justify-center px-4 py-10">
        <ThemeToggle className="absolute right-4 top-4" />
        <div className="w-full max-w-sm">
          <div className="mb-8 text-center lg:text-left">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-xl text-white shadow-lg shadow-indigo-600/30 lg:hidden">💬</div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              {mode === "sign-in" ? "Welcome back" : "Create your account"}
            </h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              {mode === "sign-in" ? "Sign in to jump back into your rooms." : "It takes less than a minute."}
            </p>
          </div>

          {signedOut && !error && (
            <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              An admin signed you out. Please sign in again.
            </p>
          )}
          {error && (
            <p role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </p>
          )}

          <button
            type="button"
            onClick={google}
            disabled={busy !== null}
            className="flex w-full items-center justify-center gap-3 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-800 shadow-sm transition hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            {busy === "google" ? <Spinner className="h-4 w-4" /> : <GoogleIcon />}
            {busy === "google" ? "Redirecting to Google…" : "Continue with Google"}
          </button>

          {emailEnabled && (
            <>
              <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-wide text-zinc-400">
                <span className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" />
                or with email
                <span className="h-px flex-1 bg-zinc-200 dark:bg-zinc-800" />
              </div>

              <div className="mb-4 grid grid-cols-2 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-900">
                {(["sign-in", "sign-up"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => switchMode(m)}
                    className={`rounded-md py-1.5 text-sm font-medium transition ${mode === m ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-50" : "text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"}`}
                  >
                    {m === "sign-in" ? "Sign in" : "Create account"}
                  </button>
                ))}
              </div>

              <form onSubmit={submit} className="space-y-4">
                {mode === "sign-up" && (
                  <label className="block">
                    <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Name</span>
                    <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} autoComplete="name" placeholder="Ada Lovelace" className={field} />
                  </label>
                )}
                <label className="block">
                  <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Email</span>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" placeholder="you@example.com" className={field} />
                </label>
                <label className="block">
                  <span className="flex items-center justify-between text-sm font-medium text-zinc-700 dark:text-zinc-300">
                    Password
                    <button type="button" onClick={() => setShowPassword((v) => !v)} className="text-xs font-normal text-indigo-600 hover:underline dark:text-indigo-400">
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </span>
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
                    placeholder={mode === "sign-up" ? "At least 8 characters" : "••••••••"}
                    className={field}
                  />
                </label>
                <button
                  type="submit"
                  disabled={busy !== null}
                  className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-60"
                >
                  {busy === "email" ? (
                    <span className="inline-flex items-center justify-center gap-2">
                      <Spinner className="h-4 w-4" />
                      {mode === "sign-in" ? "Signing in…" : "Creating account…"}
                    </span>
                  ) : mode === "sign-in" ? (
                    "Sign in"
                  ) : (
                    "Create account"
                  )}
                </button>
              </form>

              <p className="mt-4 text-center text-sm text-zinc-500">
                {mode === "sign-in" ? "New here? " : "Already have an account? "}
                <button type="button" onClick={() => switchMode(mode === "sign-in" ? "sign-up" : "sign-in")} className="font-medium text-indigo-600 hover:underline dark:text-indigo-400">
                  {mode === "sign-in" ? "Create an account" : "Sign in"}
                </button>
              </p>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
