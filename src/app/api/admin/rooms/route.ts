import { NextResponse } from "next/server";
import { actorOf, badRequest, errorResponse, requireAdmin } from "@/lib/admin-api";
import { recordAudit } from "@/lib/audit";
import { DEFAULT_ROOMS, ROOM_PREFIX, isValidRoomSlug, roomFromChannel } from "@/lib/chat";
import { LiveEvent, sendToRoom } from "@/lib/live-events";
import { messageStats, softDeleteRoom } from "@/lib/messages";
import { getPusherServer } from "@/lib/pusher-server";
import { listRoomDocs, markRoomCleared, setRoomLocked } from "@/lib/rooms";

export const dynamic = "force-dynamic";

// GET /api/admin/rooms → every known room with message counts, live users and lock state
export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (admin instanceof NextResponse) return admin;

  try {
    const [stats, docs, online] = await Promise.all([messageStats(), listRoomDocs(), onlineByRoom()]);
    const slugs = new Set([...DEFAULT_ROOMS, ...stats.perRoom.map((r) => r.room), ...docs.map((d) => d._id), ...Object.keys(online)]);
    const rooms = [...slugs].map((slug) => {
      const s = stats.perRoom.find((r) => r.room === slug);
      const d = docs.find((r) => r._id === slug);
      return {
        slug,
        messages: s?.count ?? 0,
        deleted: s?.deleted ?? 0,
        lastMessageAt: s?.lastAt ?? null,
        online: online[slug] ?? 0,
        locked: d?.locked === true,
        lockedBy: d?.lockedBy?.name ?? null,
        lockedAt: d?.lockedAt?.toISOString() ?? null,
      };
    });
    rooms.sort((a, b) => b.online - a.online || b.messages - a.messages || a.slug.localeCompare(b.slug));
    return NextResponse.json({ rooms });
  } catch (error) {
    return errorResponse(error, "Couldn't load rooms");
  }
}

// POST /api/admin/rooms { room, action: lock|unlock|clear }
export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (admin instanceof NextResponse) return admin;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const room = typeof body?.room === "string" ? body.room : "";
  if (!isValidRoomSlug(room)) return badRequest("Invalid room");
  const target = { type: "room" as const, id: room, label: `#${room}` };

  try {
    switch (body?.action) {
      case "lock":
      case "unlock": {
        const locked = body.action === "lock";
        await setRoomLocked(room, locked, actorOf(admin));
        await sendToRoom(room, LiveEvent.roomUpdated, { locked });
        await recordAudit({ actor: actorOf(admin), action: locked ? "room.lock" : "room.unlock", target });
        break;
      }
      case "clear": {
        const hidden = await softDeleteRoom(room, actorOf(admin));
        await markRoomCleared(room);
        await sendToRoom(room, LiveEvent.roomCleared, {});
        await recordAudit({ actor: actorOf(admin), action: "room.clear", target, details: { messagesHidden: hidden } });
        break;
      }
      default:
        return badRequest("Unknown action");
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Action failed");
  }
}

async function onlineByRoom(): Promise<Record<string, number>> {
  try {
    const res = await getPusherServer().get({ path: "/channels", params: { filter_by_prefix: ROOM_PREFIX, info: "user_count" } });
    if (!res.ok) return {};
    const { channels } = (await res.json()) as { channels: Record<string, { user_count?: number }> };
    return Object.fromEntries(
      Object.entries(channels).flatMap(([ch, info]) => {
        const slug = roomFromChannel(ch);
        return slug ? [[slug, info.user_count ?? 0]] : [];
      }),
    );
  } catch {
    return {};
  }
}
