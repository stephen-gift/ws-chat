// Message persistence. Server-only: imports the MongoDB connection.
import type { Filter } from "mongodb";
import type { ChatMessage } from "./chat";
import { getDb } from "./mongodb";

export const HISTORY_PAGE_SIZE = 50;

/** Shape stored in the `messages` collection. sentAt is a real Date so it sorts and can carry a TTL index. */
type MessageDoc = {
  _id: string; // same id the clients see
  room: string;
  userId: string; // Better Auth user id
  name: string; // copy of the user's name at send time
  image: string | null; // copy of the avatar URL at send time
  text: string;
  sentAt: Date;
  // Soft delete: hidden from chat, kept for moderation and restore.
  deletedAt?: Date | null;
  deletedBy?: { id: string; name: string } | null;
  deleteReason?: string | null;
};

/** Messages visible in chat: never deleted, or restored (deletedAt unset/null). */
const VISIBLE = { deletedAt: null } as const;

async function messages() {
  return (await getDb()).collection<MessageDoc>("messages");
}

function toChatMessage(doc: MessageDoc): ChatMessage {
  return {
    id: doc._id,
    userId: doc.userId,
    name: doc.name,
    image: doc.image ?? null,
    text: doc.text,
    sentAt: doc.sentAt.toISOString(),
  };
}

export async function saveMessage(room: string, message: ChatMessage) {
  await (await messages()).insertOne({
    _id: message.id,
    room,
    userId: message.userId,
    name: message.name,
    image: message.image,
    text: message.text,
    sentAt: new Date(message.sentAt),
  });
}

/** Returns up to `limit` visible messages sent before `before` (or the latest), oldest first. */
export async function listMessages(
  room: string,
  before?: Date,
  limit = HISTORY_PAGE_SIZE,
): Promise<{ messages: ChatMessage[]; hasMore: boolean }> {
  const docs = await (await messages())
    .find(before ? { room, sentAt: { $lt: before }, ...VISIBLE } : { room, ...VISIBLE })
    .sort({ sentAt: -1 })
    .limit(limit + 1) // one extra tells us whether an older page exists
    .toArray();

  const hasMore = docs.length > limit;
  return { messages: docs.slice(0, limit).reverse().map(toChatMessage), hasMore };
}

// ----------------------------------------------------------------- admin

export type AdminMessage = ChatMessage & {
  room: string;
  deletedAt: string | null;
  deletedBy: { id: string; name: string } | null;
  deleteReason: string | null;
};

export type MessageSearch = {
  room?: string;
  userId?: string;
  q?: string;
  status?: "visible" | "deleted" | "all";
  before?: Date;
  limit?: number;
};

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Newest first, across all rooms, with optional filters. */
export async function searchMessages(search: MessageSearch) {
  const limit = Math.min(search.limit ?? 50, 100);
  const filter: Filter<MessageDoc> = {};
  if (search.room) filter.room = search.room;
  if (search.userId) filter.userId = search.userId;
  if (search.q) filter.text = { $regex: escapeRegex(search.q.slice(0, 100)), $options: "i" };
  if (search.status === "deleted") filter.deletedAt = { $ne: null };
  else if (search.status !== "all") filter.deletedAt = null;
  if (search.before) filter.sentAt = { $lt: search.before };

  const docs = await (await messages()).find(filter).sort({ sentAt: -1 }).limit(limit + 1).toArray();
  return {
    messages: docs.slice(0, limit).map(
      (doc): AdminMessage => ({
        ...toChatMessage(doc),
        room: doc.room,
        deletedAt: doc.deletedAt ? doc.deletedAt.toISOString() : null,
        deletedBy: doc.deletedBy ?? null,
        deleteReason: doc.deleteReason ?? null,
      }),
    ),
    hasMore: docs.length > limit,
  };
}

export async function getMessage(id: string) {
  return (await messages()).findOne({ _id: id });
}

export async function softDeleteMessage(id: string, by: { id: string; name: string }, reason?: string) {
  return (await messages()).findOneAndUpdate(
    { _id: id, deletedAt: null },
    { $set: { deletedAt: new Date(), deletedBy: by, deleteReason: reason || null } },
  );
}

export async function restoreMessage(id: string) {
  return (await messages()).findOneAndUpdate(
    { _id: id, deletedAt: { $ne: null } },
    { $set: { deletedAt: null, deletedBy: null, deleteReason: null } },
  );
}

/** Soft-deletes every visible message in a room. Returns how many were hidden. */
export async function softDeleteRoom(room: string, by: { id: string; name: string }) {
  const res = await (await messages()).updateMany(
    { room, ...VISIBLE },
    { $set: { deletedAt: new Date(), deletedBy: by, deleteReason: "Room history cleared" } },
  );
  return res.modifiedCount;
}

export async function messageStats() {
  const col = await messages();
  const since = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
  since.setUTCHours(0, 0, 0, 0);

  const [total, deleted, perDay, perRoom, perUser] = await Promise.all([
    col.countDocuments(VISIBLE),
    col.countDocuments({ deletedAt: { $ne: null } }),
    col
      .aggregate<{ _id: string; count: number }>([
        { $match: { sentAt: { $gte: since } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$sentAt" } }, count: { $sum: 1 } } },
      ])
      .toArray(),
    col
      .aggregate<{ _id: string; count: number; deleted: number; lastAt: Date }>([
        {
          $group: {
            _id: "$room",
            count: { $sum: { $cond: [{ $eq: [{ $ifNull: ["$deletedAt", null] }, null] }, 1, 0] } },
            deleted: { $sum: { $cond: [{ $eq: [{ $ifNull: ["$deletedAt", null] }, null] }, 0, 1] } },
            lastAt: { $max: "$sentAt" },
          },
        },
      ])
      .toArray(),
    col
      .aggregate<{ _id: string; count: number }>([
        { $match: VISIBLE },
        { $group: { _id: "$userId", count: { $sum: 1 } } },
      ])
      .toArray(),
  ]);

  // Fill in all 7 days, oldest first, so the chart has no gaps.
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(since.getTime() + i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    return { day: d, count: perDay.find((p) => p._id === d)?.count ?? 0 };
  });

  return {
    total,
    deleted,
    days,
    perRoom: perRoom.map((r) => ({ room: r._id, count: r.count, deleted: r.deleted, lastAt: r.lastAt.toISOString() })),
    perUser: Object.fromEntries(perUser.map((u) => [u._id, u.count])) as Record<string, number>,
  };
}
