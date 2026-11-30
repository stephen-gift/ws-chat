import { NextResponse } from "next/server";
import { ROOM_PREFIX, roomFromChannel, type RoomSummary } from "@/lib/chat";
import { getPusherServer } from "@/lib/pusher-server";

export const dynamic = "force-dynamic";

type ChannelsResponse = {
  channels: Record<string, { user_count?: number }>;
};

// Active rooms = presence channels Pusher currently has subscribers on.
export async function GET() {
  try {
    const res = await getPusherServer().get({
      path: "/channels",
      params: { filter_by_prefix: ROOM_PREFIX, info: "user_count" },
    });
    if (!res.ok) throw new Error(`Pusher responded ${res.status}`);
    const data = (await res.json()) as ChannelsResponse;

    const rooms: RoomSummary[] = Object.entries(data.channels)
      .map(([channel, info]) => ({ slug: roomFromChannel(channel) ?? "", userCount: info.user_count ?? 0 }))
      .filter((room) => room.slug)
      .sort((a, b) => b.userCount - a.userCount);

    return NextResponse.json({ rooms });
  } catch (error) {
    console.error("Failed to list rooms", error);
    return NextResponse.json({ rooms: [] satisfies RoomSummary[] }, { status: 502 });
  }
}
