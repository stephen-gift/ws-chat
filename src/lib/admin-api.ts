// Shared helpers for /api/admin/* routes. Server-only.
import { NextResponse } from "next/server";
import { getProfile } from "./profile";
import { can, type Profile } from "./profile-types";

/** The admin making the request (from their Profile), or a 401/403 response to return as-is. */
export async function requireAdmin(request: Request): Promise<Profile | NextResponse> {
  const profile = await getProfile(request);
  if (!profile) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  if (!can(profile, "admin:access")) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  return profile;
}

export const actorOf = (profile: Profile) => ({ id: profile.id, name: profile.name });

export function badRequest(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

/** Turns Better Auth API errors (and anything else) into a JSON error response. */
export function errorResponse(error: unknown, fallback: string) {
  const e = error as { status?: unknown; statusCode?: number; body?: { message?: string }; message?: string };
  const status = typeof e?.statusCode === "number" ? e.statusCode : 500;
  const message = e?.body?.message || (status < 500 ? e?.message : undefined) || fallback;
  if (status >= 500) console.error(fallback, error);
  return NextResponse.json({ error: message }, { status });
}
