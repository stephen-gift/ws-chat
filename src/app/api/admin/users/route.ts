import { ObjectId } from "mongodb";
import { NextResponse, type NextRequest } from "next/server";
import { actorOf, badRequest, errorResponse, requireAdmin } from "@/lib/admin-api";
import { recordAudit } from "@/lib/audit";
import { getAuth } from "@/lib/auth";
import { kickUser } from "@/lib/live-events";
import { getDb } from "@/lib/mongodb";

export const dynamic = "force-dynamic";

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

type UserDoc = {
  _id: ObjectId;
  name: string;
  email: string;
  image?: string | null;
  role?: string;
  banned?: boolean | null;
  banReason?: string | null;
  createdAt: Date;
};

// GET /api/admin/users?q=&filter=all|admins|banned&offset=&limit= (max 200) → newest first
export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (admin instanceof NextResponse) return admin;

  const params = request.nextUrl.searchParams;
  const q = params.get("q")?.trim().slice(0, 100) ?? "";
  const filter = params.get("filter") ?? "all";
  const offset = Math.max(0, Number(params.get("offset")) || 0);
  const limit = Math.min(200, Math.max(1, Number(params.get("limit")) || 50));

  try {
    const db = await getDb();
    const query: Record<string, unknown> = {};
    if (q) query.$or = [{ name: { $regex: escapeRegex(q), $options: "i" } }, { email: { $regex: escapeRegex(q), $options: "i" } }];
    if (filter === "admins") query.role = "admin";
    if (filter === "banned") query.banned = true;

    const [docs, total] = await Promise.all([
      db.collection<UserDoc>("user").find(query).sort({ createdAt: -1 }).skip(offset).limit(limit).toArray(),
      db.collection("user").countDocuments(query),
    ]);
    const ids = docs.map((d) => String(d._id));

    const [messageCounts, sessionCounts] = await Promise.all([
      db
        .collection("messages")
        .aggregate<{ _id: string; count: number; lastAt: Date }>([
          { $match: { userId: { $in: ids }, deletedAt: null } },
          { $group: { _id: "$userId", count: { $sum: 1 }, lastAt: { $max: "$sentAt" } } },
        ])
        .toArray(),
      db
        .collection("session")
        .aggregate<{ _id: unknown; count: number }>([
          { $match: { userId: { $in: docs.map((d) => d._id) }, expiresAt: { $gt: new Date() } } },
          { $group: { _id: "$userId", count: { $sum: 1 } } },
        ])
        .toArray(),
    ]);

    return NextResponse.json({
      total,
      offset,
      hasMore: offset + docs.length < total,
      users: docs.map((d) => {
        const id = String(d._id);
        const msgs = messageCounts.find((m) => m._id === id);
        return {
          id,
          name: d.name,
          email: d.email,
          image: d.image ?? null,
          role: d.role ?? "user",
          banned: d.banned === true,
          banReason: d.banReason ?? null,
          createdAt: d.createdAt.toISOString(),
          messageCount: msgs?.count ?? 0,
          lastMessageAt: msgs?.lastAt?.toISOString() ?? null,
          activeSessions: sessionCounts.find((s) => String(s._id) === id)?.count ?? 0,
          isYou: id === admin.id,
        };
      }),
    });
  } catch (error) {
    return errorResponse(error, "Couldn't load users");
  }
}

// POST /api/admin/users { userId, action: ban|unban|set-role|revoke-sessions, reason?, role? }
export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (admin instanceof NextResponse) return admin;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const userId = typeof body?.userId === "string" ? body.userId : "";
  const action = body?.action;
  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 300) : "";
  if (!ObjectId.isValid(userId)) return badRequest("Invalid user");
  if (userId === admin.id && action !== "revoke-sessions") {
    return badRequest("You can't change your own role or ban yourself.");
  }

  try {
    const target = await (await getDb()).collection<UserDoc>("user").findOne({ _id: new ObjectId(userId) });
    if (!target) return badRequest("User not found", 404);
    const auth = getAuth();
    const headers = request.headers; // Better Auth re-checks the admin's permissions
    const audit = (a: Parameters<typeof recordAudit>[0]["action"], details?: Record<string, unknown>) =>
      recordAudit({ actor: actorOf(admin), action: a, target: { type: "user", id: userId, label: target.name }, details });

    switch (action) {
      case "ban": {
        if (target.role === "admin") return badRequest("Remove their admin role before banning them.");
        // Better Auth marks them banned AND deletes all their sessions.
        await auth.api.banUser({ body: { userId, banReason: reason || undefined }, headers });
        const kickedFrom = await kickUser(userId, "banned").catch(() => []);
        await audit("user.ban", { reason: reason || null, kickedFrom });
        break;
      }
      case "unban":
        await auth.api.unbanUser({ body: { userId }, headers });
        await audit("user.unban");
        break;
      case "set-role": {
        const role = body?.role;
        if (role !== "admin" && role !== "user") return badRequest("Role must be admin or user");
        if (target.banned && role === "admin") return badRequest("Unban them before making them an admin.");
        await auth.api.setRole({ body: { userId, role }, headers });
        await audit("user.set-role", { from: target.role ?? "user", to: role });
        break;
      }
      case "revoke-sessions": {
        await auth.api.revokeUserSessions({ body: { userId }, headers });
        const kickedFrom = userId === admin.id ? [] : await kickUser(userId, "signed-out").catch(() => []);
        await audit("user.revoke-sessions", { kickedFrom });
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
