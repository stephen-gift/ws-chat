import { NextResponse } from "next/server";
import {
  MAX_MESSAGE_LENGTH,
  channelForRoom,
  cleanName,
  isValidRoomSlug,
  type ChatMessage,
} from "@/lib/chat";
import { getPusherServer } from "@/lib/pusher-server";

// Messages go through the server (not client events) so they are validated and
// timestamped in one place, and so persistence can be added here later.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const room = typeof body?.room === "string" ? body.room : "";
  const userId = typeof body?.userId === "string" ? body.userId : "";
  const name = cleanName(body?.name);
  const text = typeof body?.text === "string" ? body.text.trim() : "";

  if (!isValidRoomSlug(room) || !userId || userId.length > 64 || !name) {
    return NextResponse.json({ error: "Invalid sender or room" }, { status: 400 });
  }
  if (!text || text.length > MAX_MESSAGE_LENGTH) {
    return NextResponse.json(
      { error: `Messages must be 1–${MAX_MESSAGE_LENGTH} characters` },
      { status: 400 },
    );
  }

  const message: ChatMessage = {
    id: crypto.randomUUID(),
    userId,
    name,
    text,
    sentAt: new Date().toISOString(),
  };

  await getPusherServer().trigger(channelForRoom(room), "message", message);
  return NextResponse.json(message, { status: 201 });
}
