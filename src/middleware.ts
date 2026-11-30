import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

// Optimistic check only: it looks for the session cookie without verifying it.
// The API routes verify the session properly before doing anything.
export function middleware(request: NextRequest) {
  if (getSessionCookie(request)) return NextResponse.next();

  const room = request.nextUrl.pathname.split("/")[2];
  const lobby = new URL("/", request.url);
  if (room) lobby.searchParams.set("room", room);
  return NextResponse.redirect(lobby);
}

export const config = { matcher: ["/room/:path*"] };
