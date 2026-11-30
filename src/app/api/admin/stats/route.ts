import { NextResponse } from "next/server";
import { requireAdmin, errorResponse } from "@/lib/admin-api";
import { ROOM_PREFIX } from "@/lib/chat";
import { messageStats } from "@/lib/messages";
import { getDb } from "@/lib/mongodb";
import { getPusherServer } from "@/lib/pusher-server";

export const dynamic = "force-dynamic";

// GET /api/admin/stats → headline numbers for the Overview tab
export async function GET(request: Request) {
  const admin = await requireAdmin(request);
  if (admin instanceof NextResponse) return admin;

  try {
    const db = await getDb();
    const users = db.collection("user");
    const [totalUsers, admins, banned, activeSessions, newUsers7d, messages, live] = await Promise.all([
      users.countDocuments(),
      users.countDocuments({ role: "admin" }),
      users.countDocuments({ banned: true }),
      db.collection("session").countDocuments({ expiresAt: { $gt: new Date() } }),
      users.countDocuments({ createdAt: { $gte: new Date(Date.now() - 7 * 864e5) } }),
      messageStats(),
      liveRooms(),
    ]);

    return NextResponse.json({
      users: { total: totalUsers, admins, banned, new7d: newUsers7d, activeSessions },
      messages: { total: messages.total, deleted: messages.deleted, days: messages.days },
      live,
    });
  } catch (error) {
    return errorResponse(error, "Couldn't load stats");
  }
}

async function liveRooms() {
  try {
    const res = await getPusherServer().get({
      path: "/channels",
      params: { filter_by_prefix: ROOM_PREFIX, info: "user_count" },
    });
    if (!res.ok) throw new Error(`Pusher ${res.status}`);
    const { channels } = (await res.json()) as { channels: Record<string, { user_count?: number }> };
    const counts = Object.values(channels).map((c) => c.user_count ?? 0);
    return { rooms: counts.length, online: counts.reduce((a, b) => a + b, 0) };
  } catch {
    return { rooms: null, online: null }; // Pusher unreachable: show "—" rather than fail
  }
}
