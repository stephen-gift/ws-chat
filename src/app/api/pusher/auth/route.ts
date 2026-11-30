import { NextResponse } from "next/server";
import { cleanName, isValidRoomSlug, roomFromChannel } from "@/lib/chat";
import { getPusherServer } from "@/lib/pusher-server";

// pusher-js posts form-encoded: socket_id, channel_name, plus our user_id / user_name params.
export async function POST(request: Request) {
  const form = await request.formData();
  const socketId = form.get("socket_id");
  const channel = form.get("channel_name");
  const userId = form.get("user_id");
  const name = cleanName(form.get("user_name"));

  if (typeof socketId !== "string" || typeof channel !== "string" || typeof userId !== "string" || !name) {
    return NextResponse.json({ error: "Invalid auth request" }, { status: 400 });
  }

  const room = roomFromChannel(channel);
  if (!room || !isValidRoomSlug(room) || userId.length > 64) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const auth = getPusherServer().authorizeChannel(socketId, channel, {
    user_id: userId,
    user_info: { name },
  });
  return NextResponse.json(auth);
}
