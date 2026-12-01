"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { ApiError } from "@/lib/api-client";
import { can, type Permission, type Profile } from "@/lib/profile-types";
import { useProfile } from "@/lib/queries";

/**
 * Client-side route guard driven by the Profile. Renders children only when the
 * profile has `permission`; otherwise sends signed-out users to /login and everyone
 * else to their role's home. (Server pages and API routes enforce the same rules.)
 */
export function RoleGate({
  permission,
  initialProfile,
  next,
  fallback,
  children,
}: {
  permission: Permission;
  initialProfile: Profile;
  next: string;
  /** What to show while the profile is (re)loading or a redirect is under way. */
  fallback?: ReactNode;
  children: (profile: Profile) => ReactNode;
}) {
  const router = useRouter();
  const { data: profile, error } = useProfile(initialProfile);
  const signedOut = error instanceof ApiError && error.status === 401;
  const allowed = !!profile && !signedOut && can(profile, permission);

  useEffect(() => {
    if (signedOut) router.replace(`/login?next=${encodeURIComponent(next)}`);
    else if (profile && !can(profile, permission)) router.replace(profile.home);
  }, [signedOut, profile, permission, next, router]);

  if (!allowed) {
    // Redirecting away (signed out / lost permission) vs. still waiting for the profile.
    return signedOut || profile ? <Splash label={signedOut ? "Signing you out…" : "Redirecting…"} /> : (fallback ?? <Splash />);
  }
  return <>{children(profile)}</>;
}

export function Splash({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex min-h-dvh items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
        <div className="flex h-12 w-12 animate-pulse items-center justify-center rounded-2xl bg-primary text-xl text-primary-foreground shadow-lg shadow-primary/30">💬</div>
        {label}
      </div>
    </div>
  );
}
