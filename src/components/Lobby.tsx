"use client";

import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_ROOMS, toRoomSlug } from "@/lib/chat";
import { signOut } from "@/lib/auth-client";
import { disconnectPusher } from "@/lib/pusher-client";
import { can, type Profile } from "@/lib/profile-types";
import { useLiveRooms, useMyRooms } from "@/lib/queries";
import { RoleGate } from "./RoleGate";
import { ThemeToggle } from "./ThemeToggle";
import { ColorSchemePicker } from "./ColorSchemePicker";
import { LobbySkeleton } from "./skeletons";
import { forgetRoom, getRecentRooms, type RecentRoom } from "@/lib/recent-rooms";
import { Avatar } from "./Avatar";
import { Busy, LoadingRegion, Skeleton } from "./ui/loading";

type LobbyUser = { id: string; name: string; email: string; image: string | null; isAdmin: boolean };

const NO_ROOMS: { slug: string; userCount: number }[] = [];
const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
function ago(iso: string | null) {
  if (!iso) return "";
  const s = (new Date(iso).getTime() - Date.now()) / 1000;
  for (const [unit, secs] of [["day", 86400], ["hour", 3600], ["minute", 60]] as const) {
    if (Math.abs(s) >= secs) return rtf.format(Math.round(s / secs), unit);
  }
  return "just now";
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

const ROOM_BLURBS: Record<string, string> = {
  general: "Everything and anything",
  random: "Off-topic fun",
  dev: "Code, bugs and builds",
};

/** The chat lobby, shown to anyone whose profile has chat:read. */
export function Lobby({ initialProfile }: { initialProfile: Profile }) {
  return (
    <RoleGate permission="chat:read" initialProfile={initialProfile} next="/" fallback={<LobbySkeleton />}>
      {(profile) => (
        <LobbyView
          user={{ id: profile.id, name: profile.name, email: profile.email, image: profile.image, isAdmin: can(profile, "admin:access") }}
        />
      )}
    </RoleGate>
  );
}

function LobbyView({ user }: { user: LobbyUser }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [newRoom, setNewRoom] = useState("");
  const [error, setError] = useState<string | null>(null);
  // null until this browser's visit history is read (localStorage is client-only).
  const [recent, setRecent] = useState<RecentRoom[] | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Live rooms + online counts (TanStack Query polls every 10 s).
  const liveQuery = useLiveRooms();
  const live = liveQuery.data ?? NO_ROOMS;
  const liveLoading = liveQuery.isPending;

  // Recent rooms: this device's visits + rooms you've posted in (server).
  useEffect(() => setRecent(getRecentRooms()), []);
  const visitedSlugs = useMemo(() => (recent ?? []).map((r) => r.slug), [recent]);
  const myRooms = useMyRooms(visitedSlugs, recent !== null);
  const previews = useMemo(() => myRooms.data ?? (myRooms.isError ? [] : null), [myRooms.data, myRooms.isError]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenuOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuOpen]);

  const recentRooms = useMemo(() => {
    if (!previews) return null;
    const visitedAt = (slug: string) => recent?.find((r) => r.slug === slug)?.visitedAt ?? "";
    return previews
      .filter((p) => !hidden.includes(p.slug))
      .map((p) => ({ ...p, touchedAt: [visitedAt(p.slug), p.myLastAt ?? ""].sort().at(-1) || "" }))
      .sort((a, b) => b.touchedAt.localeCompare(a.touchedAt))
      .slice(0, 6);
  }, [previews, recent, hidden]);

  const onlineIn = (slug: string) => live.find((r) => r.slug === slug)?.userCount ?? 0;
  const totalOnline = live.reduce((n, r) => n + r.userCount, 0);

  function go(target: string) {
    const slug = toRoomSlug(target);
    if (!slug) return setError("Room names can use letters, numbers and dashes.");
    router.push(`/room/${slug}`);
  }

  const [signingOut, setSigningOut] = useState(false);
  async function handleSignOut() {
    setSigningOut(true);
    disconnectPusher();
    await signOut();
    queryClient.clear(); // drop the profile and everything else cached for this user
    window.location.assign("/login");
  }

  const firstName = user.name.split(" ")[0];

  return (
    <div className="min-h-dvh bg-background">
      {/* Top bar */}
      <header className="sticky top-0 z-10 border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-sm text-primary-foreground">💬</div>
          <span className="flex-1 font-semibold text-foreground">WS Chat</span>
          <ThemeToggle className="hidden sm:inline-flex" />
          {user.isAdmin && (
            <Link href="/admin" className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium text-foreground/80 hover:bg-muted">
              🛡️ Admin
            </Link>
          )}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="flex items-center gap-2 rounded-full p-0.5 pr-2 hover:bg-muted"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
            >
              <Avatar name={user.name} seed={user.id} image={user.image} size="sm" />
              <span className="hidden text-sm text-foreground/80 sm:inline">{firstName}</span>
            </button>
            {menuOpen && (
              <div role="menu" className="absolute right-0 mt-2 w-60 overflow-hidden rounded-xl border border-border bg-card shadow-lg">
                <div className="border-b border-border px-4 py-3">
                  <p className="truncate text-sm font-medium text-foreground">{user.name}</p>
                  <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                </div>
                {user.isAdmin && (
                  <Link href="/admin" role="menuitem" className="block px-4 py-2 text-sm text-foreground/80 hover:bg-muted">
                    Admin dashboard
                  </Link>
                )}
                <div className="border-t border-border px-4 py-3">
                  <p className="mb-2 text-xs font-medium text-muted-foreground">Theme</p>
                  <ThemeToggle labels />
                  <p className="mb-2 mt-3 text-xs font-medium text-muted-foreground">Colour scheme</p>
                  <ColorSchemePicker />
                </div>
                <button type="button" role="menuitem" onClick={handleSignOut} disabled={signingOut} className="block w-full px-4 py-2 text-left text-sm text-rose-600 hover:bg-muted disabled:opacity-60 dark:text-rose-400">
                  <Busy busy={signingOut} idle="Sign out" working="Signing out…" />
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-10 px-4 py-8">
        {/* Hero */}
        <section className="overflow-hidden rounded-3xl bg-primary p-6 text-primary-foreground shadow-lg shadow-primary/20 sm:p-8">
          <p className="h-5 text-sm text-primary-foreground/75">
            {liveLoading ? (
              <span className="inline-block h-3.5 w-40 animate-pulse rounded bg-primary-foreground/25 align-middle" aria-label="Checking who's online" />
            ) : totalOnline > 0 ? (
              `${totalOnline} ${totalOnline === 1 ? "person" : "people"} chatting right now`
            ) : (
              "Rooms are quiet. Start something!"
            )}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            {greeting()}, {firstName} 👋
          </h1>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              go(newRoom);
            }}
            className="mt-6 flex max-w-lg gap-2"
          >
            <div className="flex flex-1 items-center rounded-xl bg-primary-foreground/15 px-3 ring-1 ring-primary-foreground/25 focus-within:ring-2 focus-within:ring-primary-foreground">
              <span className="text-primary-foreground/70">#</span>
              <input
                value={newRoom}
                onChange={(e) => {
                  setNewRoom(e.target.value);
                  setError(null);
                }}
                placeholder="join or create a room…"
                className="min-w-0 flex-1 bg-transparent px-2 py-2.5 text-primary-foreground outline-none placeholder:text-primary-foreground/60"
              />
            </div>
            <button type="submit" className="rounded-xl bg-card px-5 py-2.5 text-sm font-semibold text-primary shadow-sm hover:bg-card/90">
              Go
            </button>
          </form>
          {error && <p className="mt-2 text-sm text-rose-100">{error}</p>}
        </section>

        {/* Recent rooms */}
        <section>
          <div className="mb-3 flex items-end justify-between">
            <h2 className="text-lg font-semibold text-foreground">Jump back in</h2>
            <span className="text-xs text-muted-foreground">Your recent rooms</span>
          </div>
          {recentRooms === null ? (
            <LoadingRegion label="Loading your recent rooms" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <div key={i} className="space-y-3 rounded-2xl border border-border bg-card p-4">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-3.5 w-full" />
                  <Skeleton className="h-3 w-28" />
                </div>
              ))}
            </LoadingRegion>
          ) : recentRooms.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-input p-8 text-center">
              <p className="text-sm text-muted-foreground">No recent rooms yet. Pick one below or start your own.</p>
            </div>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {recentRooms.map((r) => (
                <li key={r.slug} className="group relative">
                  <Link
                    href={`/room/${r.slug}`}
                    className="block h-full rounded-2xl border border-border bg-card p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md"
                  >
                    <div className="flex items-center gap-2">
                      <span className="truncate font-semibold text-foreground">#{r.slug}</span>
                      {r.locked && <span title="Locked by an admin">🔒</span>}
                      {onlineIn(r.slug) > 0 && (
                        <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          {onlineIn(r.slug)} online
                        </span>
                      )}
                    </div>
                    {r.last ? (
                      <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">
                        <span className="font-medium text-foreground">{r.last.name}:</span> {r.last.text}
                      </p>
                    ) : (
                      <p className="mt-2 text-sm italic text-muted-foreground">No messages yet</p>
                    )}
                    <p className="mt-3 text-xs text-muted-foreground">
                      {r.last ? ago(r.last.sentAt) : ""}
                      {r.myMessages > 0 &&` · you sent ${r.myMessages}`}
                    </p>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      forgetRoom(r.slug);
                      setHidden((h) => [...h, r.slug]);
                    }}
                    className="absolute right-2 top-2 hidden rounded-md px-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground group-hover:block"
                    aria-label={`Remove #${r.slug} from recent rooms`}
                    title="Remove from recent"
                  >
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Live + popular */}
        <section className="grid gap-6 lg:grid-cols-5">
          <div className="lg:col-span-3">
            <h2 className="mb-3 text-lg font-semibold text-foreground">Popular rooms</h2>
            <ul className="space-y-2">
              {DEFAULT_ROOMS.map((slug) => (
                <li key={slug}>
                  <Link
                    href={`/room/${slug}`}
                    className="flex items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 transition hover:border-primary/50"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-sm font-semibold text-primary">#</span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-foreground">{slug}</span>
                      <span className="block truncate text-xs text-muted-foreground">{ROOM_BLURBS[slug]}</span>
                    </span>
                    {liveLoading ? (
                      <Skeleton className="h-3 w-12" />
                    ) : (
                      <span className={`text-xs ${onlineIn(slug) ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>{onlineIn(slug)} online</span>
                    )}
                    <span className="text-muted-foreground">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-2">
            <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-foreground">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
              </span>
              Live now
            </h2>
            {liveLoading ? (
              <LoadingRegion label="Checking live rooms" className="space-y-2">
                {[0, 1].map((i) => <Skeleton key={i} className="h-11 rounded-xl" />)}
              </LoadingRegion>
            ) : liveQuery.isError ? (
              <p className="rounded-xl border border-dashed border-input p-6 text-center text-sm text-muted-foreground">
                Couldn&apos;t check live rooms.{""}
                <button type="button" onClick={() => liveQuery.refetch()} className="text-primary underline">Retry</button>
              </p>
            ) : live.length === 0 ? (
              <p className="rounded-xl border border-dashed border-input p-6 text-center text-sm text-muted-foreground">Nobody&apos;s in a room right now.</p>
            ) : (
              <ul className="space-y-2">
                {live.map((r) => (
                  <li key={r.slug}>
                    <Link href={`/room/${r.slug}`} className="flex items-center justify-between rounded-xl bg-card px-4 py-2.5 text-sm ring-1 ring-border hover:ring-primary/50">
                      <span className="font-medium text-foreground">#{r.slug}</span>
                      <span className="text-emerald-600 dark:text-emerald-400">{r.userCount} online</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
