// Builds the Profile for a request. Server-only. Every server-side role decision (pages,
// /api/me, /api/admin/*) goes through here so they can never disagree.
import { getSessionUser, type SessionUser } from "./auth";
import { ROLE_PERMISSIONS, type Profile, type Role } from "./profile-types";

export function profileFor(user: SessionUser): Profile {
  const role: Role = user.role === "admin" ? "admin" : "user";
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.image,
    role,
    permissions: ROLE_PERMISSIONS[role],
    home: role === "admin" ? "/admin" : "/",
  };
}

/** The signed-in user's profile, or null (signed out, banned or session revoked). */
export async function getProfile(request: Request | Headers): Promise<Profile | null> {
  const user = await getSessionUser(request);
  return user ? profileFor(user) : null;
}
