// The profile returned by GET /api/me: the single source of truth for who the user is,
// what they may do, and where they belong. Shared by server and browser (no server imports).

export type Role = "admin" | "user";

export type Permission =
  | "chat:read"
  | "chat:write"
  | "admin:access"
  | "users:manage"
  | "messages:moderate"
  | "rooms:manage"
  | "audit:read";

export type Profile = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: Role;
  permissions: Permission[];
  /** Where this user lands after login and when sent somewhere they can't go. */
  home: "/admin" | "/";
};

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  user: ["chat:read", "chat:write"],
  admin: ["chat:read", "chat:write", "admin:access", "users:manage", "messages:moderate", "rooms:manage", "audit:read"],
};

export const can = (profile: Profile | null | undefined, permission: Permission) =>
  !!profile?.permissions.includes(permission);

/** Which permission each area of the app needs. */
export function permissionForPath(path: string): Permission {
  return path === "/admin" || path.startsWith("/admin/") ? "admin:access" : "chat:read";
}

/**
 * Where to send a user after login: the page they asked for if their role allows it,
 * otherwise their role's home. `next` must already be a safe same-site path.
 */
export function destinationFor(profile: Profile, next: string | null): string {
  if (next && next !== "/" && can(profile, permissionForPath(next))) return next;
  return profile.home;
}
