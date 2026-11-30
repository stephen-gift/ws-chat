// Message persistence. Server-only: imports the MongoDB connection.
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
};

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

/** Returns up to `limit` messages sent before `before` (or the latest), oldest first. */
export async function listMessages(
  room: string,
  before?: Date,
  limit = HISTORY_PAGE_SIZE,
): Promise<{ messages: ChatMessage[]; hasMore: boolean }> {
  const docs = await (await messages())
    .find(before ? { room, sentAt: { $lt: before } } : { room })
    .sort({ sentAt: -1 })
    .limit(limit + 1) // one extra tells us whether an older page exists
    .toArray();

  const hasMore = docs.length > limit;
  return { messages: docs.slice(0, limit).reverse().map(toChatMessage), hasMore };
}
