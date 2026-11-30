"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DEFAULT_ROOMS, MAX_NAME_LENGTH, toRoomSlug, type RoomSummary } from "@/lib/chat";
import { useIdentity } from "@/lib/identity";

export function Lobby({ initialRoom }: { initialRoom: string | null }) {
  const router = useRouter();
  const { user, ready, saveName } = useIdentity();
  const [name, setName] = useState("");
  const [room, setRoom] = useState(initialRoom ?? "");
  const [activeRooms, setActiveRooms] = useState<RoomSummary[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (ready && user) setName(user.name);
  }, [ready, user]);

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

  function join(target: string) {
    const slug = toRoomSlug(target);
    if (!saveName(name)) return setError("Pick a display name first.");
    if (!slug) return setError("Room names can use letters, numbers and dashes.");
    router.push(`/room/${slug}`);
  }

  const countFor = (slug: string) => activeRooms.find((r) => r.slug === slug)?.userCount ?? 0;
  const otherActive = activeRooms.filter((r) => !DEFAULT_ROOMS.includes(r.slug));

  return (
    <main className="flex min-h-dvh items-center justify-center bg-zinc-50 px-4 py-10 dark:bg-zinc-950">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-xl text-white shadow-lg shadow-indigo-600/30">
            💬
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">WS Chat</h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Pick a name, choose a room, start talking.</p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            join(room);
          }}
          className="space-y-5 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
        >
          <label className="block">
            <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Display name</span>
            <input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              maxLength={MAX_NAME_LENGTH}
              placeholder="e.g. Ada"
              autoFocus
              className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </label>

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

          <div className="flex gap-2">
            <input
              value={room}
              onChange={(e) => {
                setRoom(e.target.value);
                setError(null);
              }}
              placeholder="or create a room…"
              className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-50"
            >
              Join
            </button>
          </div>

          {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
        </form>
      </div>
    </main>
  );
}
