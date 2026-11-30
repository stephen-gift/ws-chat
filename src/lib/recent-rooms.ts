"use client";

// Rooms this browser opened recently (newest first). A per-device convenience only;
// the lobby merges it with the rooms you've posted in, which come from the server.
const KEY = "ws-chat:recent-rooms";
const MAX = 8;

export type RecentRoom = { slug: string; visitedAt: string };

export function getRecentRooms(): RecentRoom[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "[]") as RecentRoom[];
    return Array.isArray(parsed) ? parsed.filter((r) => typeof r?.slug === "string") : [];
  } catch {
    return [];
  }
}

export function rememberRoom(slug: string) {
  try {
    const next = [{ slug, visitedAt: new Date().toISOString() }, ...getRecentRooms().filter((r) => r.slug !== slug)].slice(0, MAX);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage unavailable (private mode): recent rooms just won't persist.
  }
}

export function forgetRoom(slug: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify(getRecentRooms().filter((r) => r.slug !== slug)));
  } catch {}
}
