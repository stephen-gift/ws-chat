"use client";

// TanStack Query hooks for the admin console. Every admin action invalidates ["admin"],
// so whichever lists/stats are on screen refetch and stay consistent.
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getJson, postJson } from "./api-client";

export type Stats = {
  users: { total: number; admins: number; banned: number; new7d: number; activeSessions: number };
  messages: { total: number; deleted: number; days: { day: string; count: number }[] };
  live: { rooms: number | null; online: number | null };
};
export type AdminUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: string;
  banned: boolean;
  banReason: string | null;
  createdAt: string;
  messageCount: number;
  lastMessageAt: string | null;
  activeSessions: number;
  isYou: boolean;
};
export type AdminMessage = {
  id: string;
  room: string;
  userId: string;
  name: string;
  image: string | null;
  text: string;
  sentAt: string;
  deletedAt: string | null;
  deletedBy: { id: string; name: string } | null;
  deleteReason: string | null;
};
export type AdminRoom = {
  slug: string;
  messages: number;
  deleted: number;
  lastMessageAt: string | null;
  online: number;
  locked: boolean;
  lockedBy: string | null;
  lockedAt: string | null;
};
export type AuditEntry = {
  id: string;
  at: string;
  actor: { id: string; name: string };
  action: string;
  target: { type: string; id: string; label: string };
  details?: Record<string, unknown>;
};
export type MessageFilters = { room: string; userId: string; userLabel: string; q: string; status: "all" | "visible" | "deleted" };
export type UserFilter = "all" | "admins" | "banned";

export const adminKeys = {
  all: ["admin"] as const,
  stats: ["admin", "stats"] as const,
  users: (q: string, filter: UserFilter) => ["admin", "users", { q, filter }] as const,
  messages: (f: Omit<MessageFilters, "userLabel">) => ["admin", "messages", f] as const,
  rooms: ["admin", "rooms"] as const,
  audit: ["admin", "audit"] as const,
};

export function useAdminStats() {
  return useQuery({
    queryKey: adminKeys.stats,
    queryFn: ({ signal }) => getJson<Stats>("/api/admin/stats", signal),
    refetchInterval: 15_000,
  });
}

export const USERS_LIMIT = 200;

/** Up to 200 users matching the search; the table sorts and pages them in the browser. */
export function useAdminUsers(q: string, filter: UserFilter) {
  return useQuery({
    queryKey: adminKeys.users(q, filter),
    queryFn: ({ signal }) =>
      getJson<{ users: AdminUser[]; total: number; hasMore: boolean }>(
        `/api/admin/users?${new URLSearchParams({ q, filter, limit: String(USERS_LIMIT) })}`,
        signal,
      ),
    placeholderData: keepPreviousData, // keep the old rows on screen while typing a search
  });
}

/** Newest first across all rooms; "Load more" pages back with the oldest loaded timestamp. */
export function useAdminMessages(filters: MessageFilters) {
  const { room, userId, q, status } = filters;
  return useInfiniteQuery({
    queryKey: adminKeys.messages({ room, userId, q, status }),
    queryFn: ({ pageParam, signal }) => {
      const p = new URLSearchParams({ status });
      if (room) p.set("room", room);
      if (userId) p.set("userId", userId);
      if (q) p.set("q", q);
      if (pageParam) p.set("before", pageParam);
      return getJson<{ messages: AdminMessage[]; hasMore: boolean }>(`/api/admin/messages?${p}`, signal);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.hasMore ? last.messages.at(-1)?.sentAt : undefined),
    placeholderData: keepPreviousData,
  });
}

export function useAdminRooms() {
  return useQuery({
    queryKey: adminKeys.rooms,
    queryFn: ({ signal }) => getJson<{ rooms: AdminRoom[] }>("/api/admin/rooms", signal).then((d) => d.rooms),
    refetchInterval: 15_000,
  });
}

export function useAdminAudit() {
  return useInfiniteQuery({
    queryKey: adminKeys.audit,
    queryFn: ({ pageParam, signal }) =>
      getJson<{ entries: AuditEntry[]; hasMore: boolean }>(
        `/api/admin/audit${pageParam ? `?before=${encodeURIComponent(pageParam)}` : ""}`,
        signal,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.hasMore ? last.entries.at(-1)?.at : undefined),
  });
}

export type AdminActionInput = { path: string; body: unknown; done: string; key: string };

/** POST an admin action, then refresh every admin query (lists, stats, audit log). */
export function useAdminAction(toast: (msg: string, tone?: "ok" | "error") => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ path, body }: AdminActionInput) => postJson<{ ok: true }>(path, body),
    onSuccess: (_data, { done }) => toast(done),
    onError: (error) => toast(error instanceof Error ? error.message : "Action failed", "error"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: adminKeys.all }),
  });
}
