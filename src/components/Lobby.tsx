"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DEFAULT_ROOMS, toRoomSlug, type RoomSummary } from "@/lib/chat";
import { signInWithGoogle, signOut, useSession } from "@/lib/auth-client";
import { disconnectPusher } from "@/lib/pusher-client";
import { Avatar } from "./Avatar";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export function Lobby({ initialRoom }: { initialRoom: string | null }) {
  const router = useRouter();
  const { data: session, isPending } = useSession();
  const user = session?.user;
  const [room, setRoom] = useState(initialRoom ?? "");
  const [activeRooms, setActiveRooms] = useState<RoomSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetch("/api/rooms")
        .then((res) => res.json() as Promise<{ rooms: RoomSummary[] }>)
        .then((data) => !cancelled && setActiveRooms(data.rooms))
        .catch(() => {});
    load();
    const timer = setInterval(load, 10_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  async function startSignIn(target?: string) {
    setSigningIn(true);
    setError(null);
    const { error } = await signInWithGoogle(target ? `/room/${target}` : "/");
    // On success the browser is already navigating to Google.
    if (error) {
      setSigningIn(false);
      setError(error.message ?? "Couldn't start Google sign-in.");
    }
  }

  function join(target: string) {
    const slug = toRoomSlug(target);
    if (!slug) return setError("Room names can use letters, numbers and dashes.");
    if (!user) return startSignIn(slug);
    router.push(`/room/${slug}`);
  }

  async function handleSignOut() {
    disconnectPusher();
    await signOut();
    router.refresh();
  }

  const countFor = (slug: string) => activeRooms.find((r) => r.slug === slug)?.userCount ?? 0;
  const otherActive = activeRooms.filter((r) => !DEFAULT_ROOMS.includes(r.slug));
  const inputClass =
    "min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";

  return (
    <main className="flex min-h-dvh items-center justify-center bg-zinc-50 px-4 py-10 dark:bg-zinc-950">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-xl text-white shadow-lg shadow-indigo-600/30">
            💬
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">WS Chat</h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {user ? "Choose a room and start talking." : "Sign in to join the conversation."}
          </p>
        </div>

        <div className="space-y-5 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          {isPending ? (
            <div className="h-11 animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-800" />
          ) : user ? (
            <div className="flex items-center gap-3">
              <Avatar name={user.name} seed={user.id} image={user.image} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{user.name}</p>
                <p className="truncate text-xs text-zinc-500">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-md px-2.5 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Sign out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => startSignIn(initialRoom ?? undefined)}
              disabled={signingIn}
              className="flex w-full items-center justify-center gap-3 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-800 shadow-sm transition hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              <GoogleIcon />
              {signingIn ? "Redirecting to Google…" : "Continue with Google"}
            </button>
          )}

          <div>
            <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Rooms</span>
            <ul className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {DEFAULT_ROOMS.map((slug) => (
                <li key={slug}>
                  <button
                    type="button"
                    onClick={() => join(slug)}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2.5 text-left text-sm transition hover:border-indigo-400 hover:bg-indigo-50 dark:border-zinc-800 dark:hover:border-indigo-500 dark:hover:bg-indigo-500/10"
                  >
                    <span className="block truncate font-medium text-zinc-900 dark:text-zinc-100"># {slug}</span>
                    <span className="text-xs text-zinc-500">{countFor(slug)} online</span>
                  </button>
                </li>
              ))}
            </ul>
            {otherActive.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-2">
                {otherActive.map((r) => (
                  <li key={r.slug}>
                    <button
                      type="button"
                      onClick={() => join(r.slug)}
                      className="rounded-full bg-zinc-100 px-3 py-1 text-xs text-zinc-700 hover:bg-indigo-100 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-indigo-500/20"
                    >
                      # {r.slug} · {r.userCount}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              join(room);
            }}
            className="flex gap-2"
          >
            <input
              value={room}
              onChange={(e) => {
                setRoom(e.target.value);
                setError(null);
              }}
              placeholder="or create a room…"
              className={inputClass}
            />
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500"
            >
              Join
            </button>
          </form>

          {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
        </div>
      </div>
    </main>
  );
}
