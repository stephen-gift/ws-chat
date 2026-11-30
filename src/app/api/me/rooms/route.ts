import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { isValidRoomSlug } from "@/lib/chat";
import { getDb } from "@/lib/mongodb";

export const dynamic = "force-dynamic";

export type RoomPreview = {
  slug: string;
  myMessages: number;
  myLastAt: string | null;
  last: { name: string; text: string; sentAt: string } | null;
  locked: boolean;
};

// GET /api/me/rooms[?also=a,b,c] → rooms I've posted in (newest first), plus any extra
// slugs the browser remembers visiting, each with its latest visible message.
export async function GET(request: NextRequest) {
  const user = await getSessionUser(request);
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const also = (request.nextUrl.searchParams.get("also") ?? "")
    .split(",")
    .filter(isValidRoomSlug)
    .slice(0, 8);

  try {
    const db = await getDb();
    const messages = db.collection("messages");
    const mine = await messages
      .aggregate<{ _id: string; count: number; lastAt: Date }>([
        { $match: { userId: user.id, deletedAt: null } },
        { $group: { _id: "$room", count: { $sum: 1 }, lastAt: { $max: "$sentAt" } } },
        { $sort: { lastAt: -1 } },
        { $limit: 8 },
      ])
      .toArray();

    const slugs = [...new Set([...mine.map((m) => m._id), ...also])];
    const [latest, roomDocs] = await Promise.all([
      messages
        .aggregate<{ _id: string; name: string; text: string; sentAt: Date }>([
          { $match: { room: { $in: slugs }, deletedAt: null } },
          { $sort: { sentAt: -1 } },
          { $group: { _id: "$room", name: { $first: "$name" }, text: { $first: "$text" }, sentAt: { $first: "$sentAt" } } },
        ])
        .toArray(),
      db.collection<{ _id: string; locked?: boolean }>("rooms").find({ _id: { $in: slugs } }).toArray(),
    ]);

    const rooms: RoomPreview[] = slugs.map((slug) => {
      const m = mine.find((r) => r._id === slug);
      const l = latest.find((r) => r._id === slug);
      return {
        slug,
        myMessages: m?.count ?? 0,
        myLastAt: m?.lastAt.toISOString() ?? null,
        last: l ? { name: l.name, text: l.text.slice(0, 120), sentAt: l.sentAt.toISOString() } : null,
        locked: roomDocs.find((d) => d._id === slug)?.locked === true,
      };
    });
    return NextResponse.json({ rooms });
  } catch (error) {
    console.error("Failed to load my rooms", error);
    return NextResponse.json({ error: "Couldn't load your rooms" }, { status: 503 });
  }
}
