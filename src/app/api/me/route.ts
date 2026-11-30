import { NextResponse } from "next/server";
import { getProfile } from "@/lib/profile";

export const dynamic = "force-dynamic";

// GET /api/me → the signed-in user's Profile (identity, role, permissions, home route).
// Always read fresh from the database, so role changes and bans apply immediately.
export async function GET(request: Request) {
  const profile = await getProfile(request);
  if (!profile) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  return NextResponse.json(profile, { headers: { "Cache-Control": "no-store" } });
}
