// Shared types, limits and validation used by both the API routes and the UI.

export const ROOM_PREFIX = "presence-room-";
export const MAX_NAME_LENGTH = 24;
export const MAX_MESSAGE_LENGTH = 1000;
export const DEFAULT_ROOMS = ["general", "random", "dev"];

export type ChatUser = {
  id: string;
  name: string;
  image: string | null;
};

export type ChatMessage = {
  id: string;
  userId: string;
  name: string;
  image: string | null; // avatar at send time
  text: string;
  sentAt: string; // ISO timestamp, formatted on the client in the viewer's locale
};

export type RoomSummary = {
  slug: string;
  userCount: number;
};

/** Normalises free text into a URL-safe room slug, or returns null if nothing usable is left. */
export function toRoomSlug(input: string): string | null {
  const slug = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return slug.length > 0 ? slug : null;
}

export function isValidRoomSlug(slug: string): boolean {
  return /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/.test(slug);
}

export function channelForRoom(slug: string): string {
  return `${ROOM_PREFIX}${slug}`;
}

export function roomFromChannel(channel: string): string | null {
  return channel.startsWith(ROOM_PREFIX) ? channel.slice(ROOM_PREFIX.length) : null;
}

export function cleanName(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const name = input.trim().replace(/\s+/g, " ").slice(0, MAX_NAME_LENGTH);
  return name.length > 0 ? name : null;
}
