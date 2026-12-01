"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  USERS_LIMIT,
  useAdminAction,
  useAdminAudit,
  useAdminMessages,
  useAdminRooms,
  useAdminStats,
  useAdminUsers,
  type AdminMessage,
  type AdminRoom,
  type AdminUser,
  type MessageFilters,
  type UserFilter,
} from "@/lib/admin-queries";
import type { Profile } from "@/lib/profile-types";
import { Avatar } from "../Avatar";
import { RoleGate } from "../RoleGate";
import { ThemeToggle } from "../ThemeToggle";
import { ColorSchemePicker } from "../ColorSchemePicker";
import { AdminSkeleton, TableSkeleton } from "../skeletons";
import { Busy, Skeleton } from "../ui/loading";
import { DataTable, columnHelper, type AdminColumn } from "./DataTable";

// ------------------------------------------------------------------ helpers

type Me = { id: string; name: string; image: string | null };
type Tab = "overview" | "users" | "messages" | "rooms" | "audit";
type Toast = (msg: string, tone?: "ok" | "error") => void;

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
function ago(iso: string | null) {
  if (!iso) return "—";
  const s = (new Date(iso).getTime() - Date.now()) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31536000], ["month", 2592000], ["day", 86400], ["hour", 3600], ["minute", 60]];
  for (const [unit, secs] of units) if (Math.abs(s) >= secs) return rtf.format(Math.round(s / secs), unit);
  return "just now";
}
const fullDate = (iso: string) => new Date(iso).toLocaleString();

/** Debounce a fast-changing value (search boxes) before it becomes part of a query key. */
function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const btn = {
  base: "inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-40",
  neutral: "border border-border text-foreground/80 hover:bg-muted   ",
  danger: "border border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300 dark:hover:bg-rose-950",
};
const input =
  "rounded-lg border border-input bg-card px-3 py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-ring focus:ring-2 focus:ring-ring/30   ";

function Badge({ tone, children }: { tone: "indigo" | "rose" | "amber" | "emerald" | "zinc"; children: ReactNode }) {
  const tones = {
    indigo: "bg-primary/10 text-primary  ",
    rose: "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
    amber: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
    emerald: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
    zinc: "bg-muted text-muted-foreground  ",
  };
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${tones[tone]}`}>{children}</span>;
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-lg border border-border p-0.5">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={`rounded-md px-2.5 py-1 text-xs font-medium ${v === value ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Panel({ title, actions, children, busy }: { title: ReactNode; actions?: ReactNode; children: ReactNode; busy?: boolean }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          {title}
          {busy && <span className="h-3 w-3 animate-spin rounded-full border-2 border-input border-t-primary" aria-label="Refreshing" />}
        </h2>
        {actions}
      </header>
      {children}
    </section>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="px-4 py-10 text-center text-sm text-muted-foreground">{children}</p>;
}

function ErrorLine({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <p className="px-4 py-3 text-sm text-rose-600">
      {error instanceof Error ? error.message : "Something went wrong."}{""}
      <button type="button" onClick={retry} className="underline">Retry</button>
    </p>
  );
}

// ------------------------------------------------------------------ app

/** Admin console, shown only while the profile has admin:access (re-checked on every refresh). */
export function AdminScreen({ initialProfile }: { initialProfile: Profile }) {
  return (
    <RoleGate permission="admin:access" initialProfile={initialProfile} next="/admin" fallback={<AdminSkeleton />}>
      {(profile) => <AdminApp me={{ id: profile.id, name: profile.name, image: profile.image }} />}
    </RoleGate>
  );
}

function AdminApp({ me }: { me: Me }) {
  const [tab, setTab] = useState<Tab>("overview");
  const [filters, setFilters] = useState<MessageFilters>({ room: "", userId: "", userLabel: "", q: "", status: "all" });
  const [toastState, setToastState] = useState<{ msg: string; tone: "ok" | "error" } | null>(null);

  const toast = useCallback((msg: string, tone: "ok" | "error" = "ok") => {
    setToastState({ msg, tone });
    setTimeout(() => setToastState((t) => (t?.msg === msg ? null : t)), 3500);
  }, []);

  const showMessages = useCallback((f: Partial<MessageFilters>) => {
    setFilters({ room: "", userId: "", userLabel: "", q: "", status: "all", ...f });
    setTab("messages");
  }, []);
  const viewUserMessages = useCallback((u: AdminUser) => showMessages({ userId: u.id, userLabel: u.name }), [showMessages]);
  const viewRoomMessages = useCallback((room: string) => showMessages({ room }), [showMessages]);

  const [navOpen, setNavOpen] = useState(false);
  const current = NAV.find((n) => n.key === tab)!;

  // Close the mobile drawer with Escape.
  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setNavOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen]);

  const go = (t: Tab) => {
    setTab(t);
    setNavOpen(false);
  };

  return (
    <div className="min-h-dvh bg-background lg:flex">
      {/* Mobile top bar */}
      <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/90 px-4 py-3 backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={() => setNavOpen(true)}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted"
          aria-label="Open navigation"
          aria-expanded={navOpen}
        >
          <Icon path={ICONS.menu} />
        </button>
        <span className="flex-1 font-semibold text-foreground">{current.label}</span>
        <Avatar name={me.name} seed={me.id} image={me.image} size="sm" />
      </div>

      {/* Drawer backdrop (mobile) */}
      {navOpen && <div className="fixed inset-0 z-30 bg-black/40 backdrop-blur-sm lg:hidden" onClick={() => setNavOpen(false)} aria-hidden />}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-border bg-card transition-transform duration-200 lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0   ${navOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"}`}
        aria-label="Admin navigation"
      >
        <div className="flex items-center gap-3 px-5 py-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm shadow-primary/30">
            <Icon path={ICONS.shield} />
          </div>
          <div className="min-w-0">
            <p className="font-semibold leading-tight text-foreground">WS Chat</p>
            <p className="text-xs text-muted-foreground">Admin console</p>
          </div>
          <button type="button" onClick={() => setNavOpen(false)} className="ml-auto rounded-md p-1 text-muted-foreground hover:bg-muted lg:hidden" aria-label="Close navigation">
            ✕
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3">
          <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Manage</p>
          {NAV.map((item) => {
            const active = item.key === tab;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => go(item.key)}
                aria-current={active ? "page" : undefined}
                className={`group flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <span className={active ? "text-primary" : "text-muted-foreground group-hover:text-foreground"}>
                  <Icon path={item.icon} />
                </span>
                {item.label}
                {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-primary" />}
              </button>
            );
          })}
        </nav>

        <div className="space-y-1 border-t border-border p-3">
          <div className="px-1 pb-2">
            <p className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Theme</p>
            <ThemeToggle labels />
            <p className="mb-1.5 mt-3 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Colour scheme</p>
            <ColorSchemePicker className="px-1" />
          </div>
          <Link href="/" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
            <span className="text-muted-foreground"><Icon path={ICONS.back} /></span>
            Back to chat
          </Link>
          <div className="flex items-center gap-3 rounded-lg px-3 py-2">
            <Avatar name={me.name} seed={me.id} image={me.image} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-foreground">{me.name}</p>
              <p className="text-xs text-muted-foreground">Administrator</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Content */}
      <div className="min-w-0 flex-1">
        <header className="mx-auto hidden max-w-6xl px-6 pb-2 pt-8 lg:block">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">{current.label}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{current.description}</p>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-6 lg:px-6">
          {tab === "overview" && <Overview onNavigate={go} />}
          {tab === "users" && <Users toast={toast} onViewMessages={viewUserMessages} />}
          {tab === "messages" && <Messages toast={toast} filters={filters} setFilters={setFilters} />}
          {tab === "rooms" && <Rooms toast={toast} onViewMessages={viewRoomMessages} />}
          {tab === "audit" && <Audit />}
        </main>
      </div>

      {toastState && (
        <div
          role="status"
          className={`fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg px-4 py-2 text-sm shadow-lg lg:left-[calc(50%+8rem)] ${toastState.tone === "ok" ? "bg-foreground text-background" : "bg-rose-600 text-primary-foreground"}`}
        >
          {toastState.msg}
        </div>
      )}
    </div>
  );
}

// Outline icons (paths from Lucide, ISC licence).
const ICONS = {
  overview: "M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  messages: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  rooms: "M4 9h16M4 15h16M10 3 8 21M16 3l-2 18",
  audit: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8",
  shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
  back: "M19 12H5M12 19l-7-7 7-7",
  menu: "M3 6h18M3 12h18M3 18h18",
};

function Icon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={path} />
    </svg>
  );
}

const NAV: { key: Tab; label: string; description: string; icon: string }[] = [
  { key: "overview", label: "Overview", description: "Live activity and the last 7 days at a glance.", icon: ICONS.overview },
  { key: "users", label: "Users", description: "Roles, bans and active sessions.", icon: ICONS.users },
  { key: "messages", label: "Messages", description: "Search, delete and restore messages across every room.", icon: ICONS.messages },
  { key: "rooms", label: "Rooms", description: "Who's online, lock rooms and clear history.", icon: ICONS.rooms },
  { key: "audit", label: "Audit log", description: "Every admin action, newest first.", icon: ICONS.audit },
];

// ------------------------------------------------------------------ overview

function Overview({ onNavigate }: { onNavigate: (t: Tab) => void }) {
  const { data: stats, error, refetch } = useAdminStats();

  if (error && !stats) return <ErrorLine error={error} retry={refetch} />;
  if (!stats)
    return (
      <div role="status" aria-live="polite" className="space-y-6">
        <span className="sr-only">Loading overview</span>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>
        <Skeleton className="h-60 rounded-2xl" />
      </div>
    );

  const max = Math.max(1, ...stats.messages.days.map((d) => d.count));
  const cards: { label: string; value: ReactNode; sub: string; tab: Tab; accent: string }[] = [
    { label: "Online now", value: stats.live.online ?? "—", sub: `${stats.live.rooms ?? "—"} active rooms`, tab: "rooms", accent: "text-emerald-600" },
    { label: "Users", value: stats.users.total, sub: `+${stats.users.new7d} this week · ${stats.users.activeSessions} active sessions`, tab: "users", accent: "text-primary" },
    { label: "Messages", value: stats.messages.total, sub: `${stats.messages.deleted} deleted`, tab: "messages", accent: "text-sky-600" },
    { label: "Moderation", value: stats.users.banned, sub: `banned · ${stats.users.admins} admin${stats.users.admins === 1 ? "" : "s"}`, tab: "users", accent: "text-rose-600" },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={() => onNavigate(c.tab)}
            className="rounded-2xl border border-border bg-card p-4 text-left shadow-sm transition hover:border-primary/50"
          >
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{c.label}</p>
            <p className={`mt-2 text-3xl font-semibold tabular-nums ${c.accent}`}>{c.value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{c.sub}</p>
          </button>
        ))}
      </div>

      <Panel title="Messages, last 7 days">
        <div className="flex h-48 items-end gap-3 px-4 pb-4 pt-6">
          {stats.messages.days.map((d) => (
            <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="text-xs tabular-nums text-muted-foreground">{d.count}</span>
              <div className="w-full max-w-12 rounded-t-md bg-primary/80" style={{ height: `${Math.max(2, (d.count / max) * 100)}%` }} title={`${d.count} messages on ${d.day}`} />
              <span className="text-[11px] text-muted-foreground">
                {new Date(`${d.day}T00:00:00Z`).toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" })}
              </span>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

// ------------------------------------------------------------------ users

const NO_USERS: AdminUser[] = [];
const userCol = columnHelper<AdminUser>();

function Users({ toast, onViewMessages }: { toast: Toast; onViewMessages: (u: AdminUser) => void }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<UserFilter>("all");
  const q = useDebounced(search);
  const { data, error, refetch, isFetching, isPending } = useAdminUsers(q, filter);
  const { mutate, isPending: busy, variables } = useAdminAction(toast);
  const pendingKey = busy ? variables?.key : undefined; // which button is working

  const columns = useMemo<AdminColumn<AdminUser>[]>(() => {
    const act = (u: AdminUser, kind: string, extra: Record<string, unknown>, done: string) =>
      mutate({ path: "/api/admin/users", body: { userId: u.id, action: kind, ...extra }, done, key: `${u.id}:${kind}` });
    const ban = (u: AdminUser) => {
      const reason = window.prompt(`Ban ${u.name}? They'll be signed out everywhere and removed from any room right away.\n\nReason (shown in the audit log):`, "");
      if (reason !== null) act(u, "ban", { reason }, `${u.name} was banned`);
    };
    return [
      userCol.accessor("name", {
        header: "User",
        sortFn: "alphanumeric",
        cell: ({ row: { original: u } }) => (
          <div className="flex items-center gap-3">
            <Avatar name={u.name} seed={u.id} image={u.image} size="sm" />
            <div className="min-w-0">
              <p className="truncate font-medium text-foreground">
                {u.name} {u.isYou && <span className="text-xs font-normal text-muted-foreground">(you)</span>}
              </p>
              <p className="truncate text-xs text-muted-foreground">{u.email}</p>
            </div>
          </div>
        ),
      }),
      userCol.accessor((u) => (u.banned ? 2 : u.role === "admin" ? 0 : 1), {
        id: "status",
        header: "Status",
        sortFn: "basic",
        cell: ({ row: { original: u } }) => (
          <div>
            <div className="flex flex-wrap gap-1">
              {u.role === "admin" && <Badge tone="indigo">Admin</Badge>}
              {u.banned ? <Badge tone="rose">Banned</Badge> : <Badge tone="emerald">Active</Badge>}
            </div>
            {u.banReason && <p className="mt-1 max-w-48 truncate text-xs text-muted-foreground" title={u.banReason}>“{u.banReason}”</p>}
          </div>
        ),
      }),
      userCol.accessor("messageCount", {
        header: "Messages",
        sortFn: "basic",
        meta: { align: "right" },
        cell: ({ row: { original: u } }) => (
          <div className="tabular-nums">
            <button type="button" onClick={() => onViewMessages(u)} className="text-primary hover:underline" title="View messages">
              {u.messageCount}
            </button>
            <p className="text-xs text-muted-foreground">{u.lastMessageAt ? ago(u.lastMessageAt) : ""}</p>
          </div>
        ),
      }),
      userCol.accessor("activeSessions", { header: "Sessions", sortFn: "basic", meta: { align: "right" }, cell: (c) => <span className="tabular-nums">{c.getValue()}</span> }),
      userCol.accessor("createdAt", {
        header: "Joined",
        sortFn: "text",
        cell: (c) => <span className="text-muted-foreground" title={fullDate(c.getValue())}>{ago(c.getValue())}</span>,
      }),
      userCol.display({
        id: "actions",
        header: () => <span className="block text-right">Actions</span>,
        cell: ({ row: { original: u } }) => (
          <div className="flex flex-wrap justify-end gap-1.5">
            {!u.isYou && !u.banned && (
              <button
                type="button"
                disabled={busy}
                className={`${btn.base} ${btn.neutral}`}
                onClick={() =>
                  window.confirm(u.role === "admin" ? `Remove admin role from ${u.name}?` : `Make ${u.name} an admin? They'll be able to ban users and moderate messages.`) &&
                  act(u, "set-role", { role: u.role === "admin" ? "user" : "admin" }, u.role === "admin" ? `${u.name} is no longer an admin` : `${u.name} is now an admin`)
                }
              >
                <Busy busy={pendingKey === `${u.id}:set-role`} idle={u.role === "admin" ? "Remove admin" : "Make admin"} working="Saving…" />
              </button>
            )}
            {u.activeSessions > 0 && !u.isYou && (
              <button type="button" disabled={busy} className={`${btn.base} ${btn.neutral}`} onClick={() => window.confirm(`Sign ${u.name} out of every device?`) && act(u, "revoke-sessions", {}, `${u.name} was signed out everywhere`)}>
                <Busy busy={pendingKey === `${u.id}:revoke-sessions`} idle="Sign out" working="Signing out…" />
              </button>
            )}
            {!u.isYou && u.role !== "admin" &&
              (u.banned ? (
                <button type="button" disabled={busy} className={`${btn.base} ${btn.neutral}`} onClick={() => window.confirm(`Unban ${u.name}?`) && act(u, "unban", {}, `${u.name} was unbanned`)}>
                  <Busy busy={pendingKey === `${u.id}:unban`} idle="Unban" working="Unbanning…" />
                </button>
              ) : (
                <button type="button" disabled={busy} className={`${btn.base} ${btn.danger}`} onClick={() => ban(u)}>
                  <Busy busy={pendingKey === `${u.id}:ban`} idle="Ban" working="Banning…" />
                </button>
              ))}
          </div>
        ),
      }),
    ];
  }, [mutate, busy, pendingKey, onViewMessages]);

  return (
    <Panel
      title={data ? `Users · ${data.total}` : "Users"}
      busy={isFetching && !isPending}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or email…" className={`${input} w-56`} />
          <Segmented value={filter} onChange={setFilter} options={[["all", "All"], ["admins", "Admins"], ["banned", "Banned"]]} />
        </div>
      }
    >
      {error && <ErrorLine error={error} retry={refetch} />}
      {isPending ? (
        <TableSkeleton cols={6} />
      ) : (
        <DataTable
          data={data?.users ?? NO_USERS}
          columns={columns}
          getRowId={(u) => u.id}
          empty="No users match."
          footer={data?.hasMore ? <span>Showing the newest {USERS_LIMIT}. Refine the search to find others.</span> : undefined}
        />
      )}
    </Panel>
  );
}

// ------------------------------------------------------------------ messages

const NO_MESSAGES: AdminMessage[] = [];
const msgCol = columnHelper<AdminMessage>();

function Messages({ toast, filters, setFilters }: { toast: Toast; filters: MessageFilters; setFilters: (f: MessageFilters) => void }) {
  const [search, setSearch] = useState(filters.q);
  const q = useDebounced(search);
  useEffect(() => {
    if (q !== filters.q) setFilters({ ...filters, q });
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const query = useAdminMessages(filters);
  const { mutate, isPending: busy, variables } = useAdminAction(toast);
  const pendingKey = busy ? variables?.key : undefined;
  const rows = useMemo(() => query.data?.pages.flatMap((p) => p.messages) ?? NO_MESSAGES, [query.data]);

  const columns = useMemo<AdminColumn<AdminMessage>[]>(() => {
    const remove = (m: AdminMessage) => {
      const reason = window.prompt(`Delete this message from ${m.name}? It disappears from everyone's chat right away and can be restored here.\n\nReason (optional):`, "");
      if (reason !== null) mutate({ path: "/api/admin/messages", body: { messageId: m.id, action: "delete", reason }, done: "Message deleted", key: m.id });
    };
    return [
      msgCol.accessor("name", {
        header: "Author",
        sortFn: "alphanumeric",
        cell: ({ row: { original: m } }) => (
          <div className="flex items-center gap-2">
            <Avatar name={m.name} seed={m.userId} image={m.image} size="sm" />
            <button type="button" onClick={() => setFilters({ ...filters, userId: m.userId, userLabel: m.name })} className="truncate font-medium text-foreground hover:underline">
              {m.name}
            </button>
          </div>
        ),
      }),
      msgCol.accessor("room", {
        header: "Room",
        sortFn: "alphanumeric",
        cell: (c) => (
          <button type="button" onClick={() => setFilters({ ...filters, room: c.getValue() })} className="text-primary hover:underline">
            #{c.getValue()}
          </button>
        ),
      }),
      msgCol.accessor("text", {
        header: "Message",
        enableSorting: false,
        cell: ({ row: { original: m } }) => (
          <div className="min-w-56 max-w-xl">
            <p className={`whitespace-pre-wrap break-words ${m.deletedAt ? "text-muted-foreground line-through decoration-muted-foreground/60" : "text-foreground"}`}>{m.text}</p>
            {m.deletedAt && (
              <p className="mt-1">
                <Badge tone="rose">
                  Deleted by {m.deletedBy?.name ?? "admin"} {ago(m.deletedAt)}
                  {m.deleteReason ?` · ${m.deleteReason}` : ""}
                </Badge>
              </p>
            )}
          </div>
        ),
      }),
      msgCol.accessor("sentAt", {
        header: "Sent",
        sortFn: "text",
        cell: (c) => <span className="whitespace-nowrap text-muted-foreground" title={fullDate(c.getValue())}>{ago(c.getValue())}</span>,
      }),
      msgCol.display({
        id: "actions",
        header: () => <span className="block text-right">Actions</span>,
        cell: ({ row: { original: m } }) => (
          <div className="flex justify-end">
            {m.deletedAt ? (
              <button type="button" disabled={busy} className={`${btn.base} ${btn.neutral}`} onClick={() => mutate({ path: "/api/admin/messages", body: { messageId: m.id, action: "restore" }, done: "Message restored", key: m.id })}>
                <Busy busy={pendingKey === m.id} idle="Restore" working="Restoring…" />
              </button>
            ) : (
              <button type="button" disabled={busy} className={`${btn.base} ${btn.danger}`} onClick={() => remove(m)}>
                <Busy busy={pendingKey === m.id} idle="Delete" working="Deleting…" />
              </button>
            )}
          </div>
        ),
      }),
    ];
  }, [mutate, busy, pendingKey, filters, setFilters]);

  return (
    <Panel
      title="Messages"
      busy={query.isFetching && !query.isPending && !query.isFetchingNextPage}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {filters.userId && (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 py-1 pl-2.5 pr-1 text-xs text-primary">
              From {filters.userLabel || "user"}
              <button type="button" onClick={() => setFilters({ ...filters, userId: "", userLabel: "" })} className="rounded-full px-1 hover:bg-primary/20" aria-label="Clear user filter">✕</button>
            </span>
          )}
          <input value={filters.room} onChange={(e) => setFilters({ ...filters, room: e.target.value.toLowerCase() })} placeholder="Room" className={`${input} w-28`} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search text…" className={`${input} w-48`} />
          <Segmented value={filters.status} onChange={(status) => setFilters({ ...filters, status })} options={[["all", "All"], ["visible", "Visible"], ["deleted", "Deleted"]]} />
        </div>
      }
    >
      {query.error && <ErrorLine error={query.error} retry={query.refetch} />}
      {query.isPending ? (
        <TableSkeleton cols={5} />
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          getRowId={(m) => m.id}
          paginate={false}
          empty="No messages match these filters."
          rowClassName={(m) => (m.deletedAt ? "bg-rose-50/50 dark:bg-rose-950/20" : "")}
          footer={
            query.hasNextPage ? (
              <button type="button" onClick={() => query.fetchNextPage()} disabled={query.isFetchingNextPage} className={`${btn.base} ${btn.neutral}`}>
                <Busy busy={query.isFetchingNextPage} idle="Load older messages" working="Loading…" />
              </button>
            ) : rows.length > 0 ? (
              <span>{rows.length} message{rows.length === 1 ? "" : "s"}</span>
            ) : undefined
          }
        />
      )}
    </Panel>
  );
}

// ------------------------------------------------------------------ rooms

const NO_ROOMS: AdminRoom[] = [];
const roomCol = columnHelper<AdminRoom>();

function Rooms({ toast, onViewMessages }: { toast: Toast; onViewMessages: (room: string) => void }) {
  const { data, error, refetch, isPending, isFetching } = useAdminRooms();
  const { mutate, isPending: busy, variables } = useAdminAction(toast);
  const pendingKey = busy ? variables?.key : undefined;

  const columns = useMemo<AdminColumn<AdminRoom>[]>(() => {
    const run = (r: AdminRoom, kind: "lock" | "unlock" | "clear", done: string) =>
      mutate({ path: "/api/admin/rooms", body: { room: r.slug, action: kind }, done, key: `${r.slug}:${kind}` });
    return [
      roomCol.accessor("slug", { header: "Room", sortFn: "alphanumeric", cell: (c) => <span className="font-medium text-foreground">#{c.getValue()}</span> }),
      roomCol.accessor("locked", {
        header: "Status",
        sortFn: "basic",
        cell: ({ row: { original: r } }) =>
          r.locked ? (
            <span title={r.lockedAt ? `Locked by ${r.lockedBy} ${ago(r.lockedAt)}` : undefined}>
              <Badge tone="amber">🔒 Locked</Badge>
            </span>
          ) : (
            <Badge tone="emerald">Open</Badge>
          ),
      }),
      roomCol.accessor("online", {
        header: "Online",
        sortFn: "basic",
        meta: { align: "right" },
        cell: (c) =>
          c.getValue() > 0 ? (
            <span className="inline-flex items-center gap-1.5 tabular-nums"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{c.getValue()}</span>
          ) : (
            <span className="text-muted-foreground">0</span>
          ),
      }),
      roomCol.accessor("messages", {
        header: "Messages",
        sortFn: "basic",
        meta: { align: "right" },
        cell: ({ row: { original: r } }) => (
          <div className="tabular-nums">
            <button type="button" onClick={() => onViewMessages(r.slug)} className="text-primary hover:underline">{r.messages}</button>
            {r.deleted > 0 && <p className="text-xs text-muted-foreground">{r.deleted} deleted</p>}
          </div>
        ),
      }),
      roomCol.accessor((r) => r.lastMessageAt ?? "", {
        id: "lastMessageAt",
        header: "Last activity",
        sortFn: "text",
        cell: ({ row: { original: r } }) => <span className="text-muted-foreground">{ago(r.lastMessageAt)}</span>,
      }),
      roomCol.display({
        id: "actions",
        header: () => <span className="block text-right">Actions</span>,
        cell: ({ row: { original: r } }) => (
          <div className="flex flex-wrap justify-end gap-1.5">
            <Link href={`/room/${r.slug}`} className={`${btn.base} ${btn.neutral}`}>Open</Link>
            <button
              type="button"
              disabled={busy}
              className={`${btn.base} ${btn.neutral}`}
              onClick={() =>
                window.confirm(r.locked ? `Unlock #${r.slug}? People can post again.` : `Lock #${r.slug}? It becomes read-only for everyone right away.`) &&
                run(r, r.locked ? "unlock" : "lock", r.locked ? `#${r.slug} unlocked` : `#${r.slug} locked`)
              }
            >
              <Busy
                busy={pendingKey === `${r.slug}:lock` || pendingKey === `${r.slug}:unlock`}
                idle={r.locked ? "Unlock" : "Lock"}
                working={r.locked ? "Unlocking…" : "Locking…"}
              />
            </button>
            <button
              type="button"
              disabled={busy || r.messages === 0}
              className={`${btn.base} ${btn.danger}`}
              onClick={() =>
                window.confirm(`Clear the history of #${r.slug}? All ${r.messages} messages are hidden from everyone right away. They're kept and can be restored one by one from Messages.`) &&
                run(r, "clear", `#${r.slug} history cleared`)
              }
            >
              <Busy busy={pendingKey === `${r.slug}:clear`} idle="Clear history" working="Clearing…" />
            </button>
          </div>
        ),
      }),
    ];
  }, [mutate, busy, pendingKey, onViewMessages]);

  return (
    <Panel title={data ? `Rooms · ${data.length}` : "Rooms"} busy={isFetching && !isPending}>
      {error && <ErrorLine error={error} retry={refetch} />}
      {isPending ? <TableSkeleton rows={3} cols={6} /> : <DataTable data={data ?? NO_ROOMS} columns={columns} getRowId={(r) => r.slug} empty="No rooms yet." />}
    </Panel>
  );
}

// ------------------------------------------------------------------ audit

const ACTION_LABELS: Record<string, { label: string; tone: "indigo" | "rose" | "amber" | "emerald" | "zinc" }> = {
  "user.ban": { label: "Banned user", tone: "rose" },
  "user.unban": { label: "Unbanned user", tone: "emerald" },
  "user.set-role": { label: "Changed role", tone: "indigo" },
  "user.revoke-sessions": { label: "Signed user out", tone: "amber" },
  "message.delete": { label: "Deleted message", tone: "rose" },
  "message.restore": { label: "Restored message", tone: "emerald" },
  "room.lock": { label: "Locked room", tone: "amber" },
  "room.unlock": { label: "Unlocked room", tone: "emerald" },
  "room.clear": { label: "Cleared room", tone: "rose" },
};

function describe(details?: Record<string, unknown>) {
  if (!details) return null;
  const parts: string[] = [];
  if (details.from && details.to) parts.push(`${details.from} → ${details.to}`);
  if (details.role && !details.to) parts.push(`role: ${details.role}`);
  if (details.reason) parts.push(`reason: “${details.reason}”`);
  if (typeof details.messagesHidden === "number") parts.push(`${details.messagesHidden} messages hidden`);
  if (Array.isArray(details.kickedFrom) && details.kickedFrom.length) parts.push(`removed from ${details.kickedFrom.map((r) => `#${r}`).join(", ")}`);
  return parts.length ? parts.join(" · ") : null;
}

function Audit() {
  const query = useAdminAudit();
  const entries = query.data?.pages.flatMap((p) => p.entries);

  return (
    <Panel title="Audit log" busy={query.isFetching && !query.isPending && !query.isFetchingNextPage}>
      {query.error && <ErrorLine error={query.error} retry={query.refetch} />}
      {query.isPending && (
        <div role="status" aria-live="polite" className="divide-y divide-border">
          <span className="sr-only">Loading audit log</span>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3.5">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-5 w-24 rounded-full" />
              <Skeleton className={`h-3.5 ${i % 2 ? "w-56" : "w-72"}`} />
            </div>
          ))}
        </div>
      )}
      {entries && entries.length === 0 && <Empty>No admin actions yet.</Empty>}
      <ol className="divide-y divide-border">
        {entries?.map((e) => {
          const meta = ACTION_LABELS[e.action] ?? { label: e.action, tone: "zinc" as const };
          const extra = describe(e.details);
          return (
            <li key={e.id} className="grid gap-1.5 px-4 py-3 text-sm sm:flex sm:items-start sm:gap-3">
              <div className="flex items-center gap-2 sm:contents">
                <span className="shrink-0 text-xs text-muted-foreground sm:w-28" title={fullDate(e.at)}>{ago(e.at)}</span>
                <span className="shrink-0"><Badge tone={meta.tone}>{meta.label}</Badge></span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-foreground">
                  <span className="font-medium">{e.actor.name}</span> → <span className="break-words">{e.target.label}</span>
                </p>
                {extra && <p className="mt-0.5 text-xs text-muted-foreground">{extra}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      {query.hasNextPage && (
        <div className="border-t border-border p-3 text-center">
          <button type="button" onClick={() => query.fetchNextPage()} disabled={query.isFetchingNextPage} className={`${btn.base} ${btn.neutral}`}>
            <Busy busy={query.isFetchingNextPage} idle="Load more" working="Loading…" />
          </button>
        </div>
      )}
    </Panel>
  );
}
