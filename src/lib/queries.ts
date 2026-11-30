"use client";

// TanStack Query keys and hooks for the chat app (lobby + rooms).
import { useInfiniteQuery, useQuery, type InfiniteData, type QueryClient } from "@tanstack/react-query";
import type { RoomPreview } from "@/app/api/me/rooms/route";
import { getJson } from "./api-client";
import type { Profile } from "./profile-types";
import type { ChatMessage, RoomSummary } from "./chat";

export type HistoryPage = { messages: ChatMessage[]; hasMore: boolean; locked: boolean };
export type HistoryData = InfiniteData<HistoryPage>;

/** Every query key in one place, so invalidation can't drift from the queries. */
export const qk = {
  profile: ["me", "profile"] as const,
  liveRooms: ["rooms", "live"] as const,
  myRooms: (also: string[]) => ["me", "rooms", also] as const,
  history: (room: string) => ["messages", room] as const,
};

const fetchProfile = (signal?: AbortSignal) => getJson<Profile>("/api/me", signal);

/**
 * The signed-in user's Profile from GET /api/me: the source of truth for identity,
 * role, permissions and routing on the client. Server pages pass `initial` (built by
 * the same server code) so there's no loading flash; it then refreshes on window focus
 * and every minute, so a role change or ban made by an admin reaches this tab.
 */
export function useProfile(initial?: Profile) {
  return useQuery({
    queryKey: qk.profile,
    queryFn: ({ signal }) => fetchProfile(signal),
    initialData: initial,
    initialDataUpdatedAt: initial ? Date.now() : undefined,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}

/** Fetch the profile right now (after login), bypassing any cached copy. */
export function loadProfile(queryClient: QueryClient) {
  return queryClient.fetchQuery({ queryKey: qk.profile, queryFn: ({ signal }) => fetchProfile(signal), staleTime: 0 });
}

/** Active rooms with online counts; polled because Pusher doesn't push channel lists. */
export function useLiveRooms() {
  return useQuery({
    queryKey: qk.liveRooms,
    queryFn: ({ signal }) => getJson<{ rooms: RoomSummary[] }>("/api/rooms", signal).then((d) => d.rooms),
    refetchInterval: 10_000,
  });
}

/** Rooms I've posted in, plus `also` (rooms this browser visited), with latest-message previews. */
export function useMyRooms(also: string[], enabled = true) {
  return useQuery({
    queryKey: qk.myRooms(also),
    queryFn: ({ signal }) =>
      getJson<{ rooms: RoomPreview[] }>(`/api/me/rooms?${new URLSearchParams({ also: also.join(",") })}`, signal).then(
        (d) => d.rooms,
      ),
    enabled,
  });
}

/**
 * Room history, newest page first. "Load earlier" fetches the next page using the
 * oldest message's timestamp as the cursor. Refetching on focus/reconnect also fills
 * in anything missed while the socket was down.
 */
export function useRoomHistory(room: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: qk.history(room),
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ room });
      if (pageParam) params.set("before", pageParam);
      return getJson<HistoryPage>(`/api/messages?${params}`, signal);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.hasMore ? last.messages[0]?.sentAt : undefined),
    enabled,
  });
}

/** Oldest-first list of every loaded history message. */
export function flattenHistory(data: HistoryData | undefined): ChatMessage[] {
  return data ? [...data.pages].reverse().flatMap((p) => p.messages) : [];
}
