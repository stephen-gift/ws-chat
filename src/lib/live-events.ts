// Server → browser events that admin actions send over Pusher. Server-only.
import { ROOM_PREFIX, channelForRoom, roomFromChannel } from "./chat";
import { getPusherServer } from "./pusher-server";

// Event names the ChatRoom listens for (keep in sync with ChatRoom.tsx).
export const LiveEvent = {
  messageDeleted: "message-deleted", // { id }
  messageRestored: "message-restored", // ChatMessage
  roomUpdated: "room-updated", // { locked }
  roomCleared: "room-cleared", // {}
  userRemoved: "user-removed", // { userId, reason: "banned" | "signed-out" }
} as const;

export async function sendToRoom(room: string, event: string, data: unknown) {
  await getPusherServer().trigger(channelForRoom(room), event, data);
}

/** Rooms (presence channels) the user is currently connected to. */
export async function roomsWithUser(userId: string): Promise<string[]> {
  const pusher = getPusherServer();
  const res = await pusher.get({ path: "/channels", params: { filter_by_prefix: ROOM_PREFIX } });
  if (!res.ok) return [];
  const { channels } = (await res.json()) as { channels: Record<string, unknown> };
  const found: string[] = [];
  await Promise.all(
    Object.keys(channels).map(async (channel) => {
      const usersRes = await pusher.get({ path: `/channels/${channel}/users` });
      if (!usersRes.ok) return;
      const { users } = (await usersRes.json()) as { users: { id: string }[] };
      const room = roomFromChannel(channel);
      if (room && users.some((u) => u.id === userId)) found.push(room);
    }),
  );
  return found;
}

/**
 * Tell every room the user is in that they were removed; their browser signs out and
 * leaves. Their session is already gone server-side, so even a client that ignores this
 * can't post or re-join.
 */
export async function kickUser(userId: string, reason: "banned" | "signed-out"): Promise<string[]> {
  const rooms = await roomsWithUser(userId);
  await Promise.all(rooms.map((room) => sendToRoom(room, LiveEvent.userRemoved, { userId, reason })));
  return rooms;
}
