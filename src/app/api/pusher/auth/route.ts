import { NextResponse } from "next/server";
import { isValidRoomSlug, roomFromChannel } from "@/lib/chat";
import { getSessionUser } from "@/lib/auth";
import { getPusherServer } from "@/lib/pusher-server";

// pusher-js posts form-encoded socket_id + channel_name, with the session cookie attached.
// The member identity comes from the session, never from the request body.
export async function POST(request: Request) {
  const user = await getSessionUser(request);
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const form = await request.formData();
  const socketId = form.get("socket_id");
  const channel = form.get("channel_name");
  if (typeof socketId !== "string" || typeof channel !== "string") {
    return NextResponse.json({ error: "Invalid auth request" }, { status: 400 });
  }

  const room = roomFromChannel(channel);
  if (!room || !isValidRoomSlug(room)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const auth = getPusherServer().authorizeChannel(socketId, channel, {
    user_id: user.id,
    user_info: { name: user.name, image: user.image },
  });
  return NextResponse.json(auth);
}
