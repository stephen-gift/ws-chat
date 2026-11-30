import { NextResponse, type NextRequest } from "next/server";
import { actorOf, badRequest, errorResponse, requireAdmin } from "@/lib/admin-api";
import { recordAudit } from "@/lib/audit";
import { isValidRoomSlug } from "@/lib/chat";
import { LiveEvent, sendToRoom } from "@/lib/live-events";
import { restoreMessage, searchMessages, softDeleteMessage } from "@/lib/messages";

export const dynamic = "force-dynamic";

// GET /api/admin/messages?room=&userId=&q=&status=visible|deleted|all&before=
export async function GET(request: NextRequest) {
  const admin = await requireAdmin(request);
  if (admin instanceof NextResponse) return admin;

  const p = request.nextUrl.searchParams;
  const room = p.get("room") || undefined;
  const before = p.get("before") ? new Date(p.get("before")!) : undefined;
  const status = (["visible", "deleted", "all"] as const).find((s) => s === p.get("status")) ?? "all";
  if ((room && !isValidRoomSlug(room)) || (before && Number.isNaN(before.getTime()))) {
    return badRequest("Invalid filters");
  }

  try {
    return NextResponse.json(
      await searchMessages({ room, userId: p.get("userId") || undefined, q: p.get("q") || undefined, status, before }),
    );
  } catch (error) {
    return errorResponse(error, "Couldn't load messages");
  }
}

// POST /api/admin/messages { messageId, action: delete|restore, reason? }
export async function POST(request: Request) {
  const admin = await requireAdmin(request);
  if (admin instanceof NextResponse) return admin;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof body?.messageId === "string" ? body.messageId : "";
  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 300) : "";
  if (!id) return badRequest("Invalid message");

  try {
    if (body?.action === "delete") {
      const doc = await softDeleteMessage(id, actorOf(admin), reason);
      if (!doc) return badRequest("Message not found or already deleted", 404);
      await sendToRoom(doc.room, LiveEvent.messageDeleted, { id });
      await recordAudit({
        actor: actorOf(admin),
        action: "message.delete",
        target: { type: "message", id, label: `${doc.name} in #${doc.room}: “${doc.text.slice(0, 60)}”` },
        details: { reason: reason || null, room: doc.room, authorId: doc.userId },
      });
    } else if (body?.action === "restore") {
      const doc = await restoreMessage(id);
      if (!doc) return badRequest("Message not found or not deleted", 404);
      await sendToRoom(doc.room, LiveEvent.messageRestored, {
        id: doc._id,
        userId: doc.userId,
        name: doc.name,
        image: doc.image ?? null,
        text: doc.text,
        sentAt: doc.sentAt.toISOString(),
      });
      await recordAudit({
        actor: actorOf(admin),
        action: "message.restore",
        target: { type: "message", id, label: `${doc.name} in #${doc.room}: “${doc.text.slice(0, 60)}”` },
        details: { room: doc.room },
      });
    } else {
      return badRequest("Unknown action");
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error, "Action failed");
  }
}
