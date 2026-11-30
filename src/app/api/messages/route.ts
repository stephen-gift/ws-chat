import { NextResponse, type NextRequest } from "next/server";
import { MAX_MESSAGE_LENGTH, channelForRoom, isValidRoomSlug, type ChatMessage } from "@/lib/chat";
import { getSessionUser } from "@/lib/auth";
import { listMessages, saveMessage } from "@/lib/messages";
import { isRoomLocked } from "@/lib/rooms";
import { getPusherServer } from "@/lib/pusher-server";

export const dynamic = "force-dynamic";

const signInRequired = () => NextResponse.json({ error: "Sign in required" }, { status: 401 });

// GET /api/messages?room=general[&before=<ISO timestamp>] → { messages (oldest first), hasMore, locked }
export async function GET(request: NextRequest) {
  if (!(await getSessionUser(request))) return signInRequired();

  const room = request.nextUrl.searchParams.get("room") ?? "";
  const beforeParam = request.nextUrl.searchParams.get("before");
  const before = beforeParam ? new Date(beforeParam) : undefined;

  if (!isValidRoomSlug(room) || (before && Number.isNaN(before.getTime()))) {
    return NextResponse.json({ error: "Invalid room or cursor" }, { status: 400 });
  }

  try {
    const [page, locked] = await Promise.all([listMessages(room, before), isRoomLocked(room)]);
    return NextResponse.json({ ...page, locked });
  } catch (error) {
    console.error("Failed to load history", error);
    return NextResponse.json({ error: "Couldn't load message history" }, { status: 503 });
  }
}

// POST /api/messages { room, text }: the sender comes from the session; any userId/name
// in the body is ignored. Saves to MongoDB first, then broadcasts over Pusher, so
// everything people saw live is also in the history.
export async function POST(request: Request) {
  const user = await getSessionUser(request);
  if (!user) return signInRequired();

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const room = typeof body?.room === "string" ? body.room : "";
  const text = typeof body?.text === "string" ? body.text.trim() : "";

  if (!isValidRoomSlug(room)) {
    return NextResponse.json({ error: "Invalid room" }, { status: 400 });
  }
  if (!text || text.length > MAX_MESSAGE_LENGTH) {
    return NextResponse.json(
      { error: `Messages must be 1–${MAX_MESSAGE_LENGTH} characters` },
      { status: 400 },
    );
  }

  try {
    if (await isRoomLocked(room)) {
      return NextResponse.json({ error: "This room is locked by an admin." }, { status: 423 });
    }
  } catch (error) {
    console.error("Failed to check room state", error);
    return NextResponse.json({ error: "Message couldn't be sent. Try again." }, { status: 503 });
  }

  const message: ChatMessage = {
    id: crypto.randomUUID(),
    userId: user.id,
    name: user.name,
    image: user.image,
    text,
    sentAt: new Date().toISOString(),
  };

  try {
    await saveMessage(room, message);
  } catch (error) {
    console.error("Failed to save message", error);
    return NextResponse.json({ error: "Message couldn't be saved. Try again." }, { status: 503 });
  }

  await getPusherServer().trigger(channelForRoom(room), "message", message);
  return NextResponse.json(message, { status: 201 });
}
