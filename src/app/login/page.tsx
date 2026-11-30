import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LoginScreen } from "@/components/LoginScreen";
import { emailPasswordEnabled } from "@/lib/auth";
import { getProfile } from "@/lib/profile";
import { destinationFor } from "@/lib/profile-types";
import { safeNext } from "@/lib/safe-next";

export const metadata = { title: "Sign in · WS Chat" };
export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; signedOut?: string }>;
}) {
  const { next, error, signedOut } = await searchParams;
  const requested = next ? safeNext(next) : null;
  // Already signed in: route by profile, exactly as after a fresh login.
  const profile = await getProfile(await headers());
  if (profile) redirect(destinationFor(profile, requested));

  return (
    <LoginScreen
      next={requested}
      error={error ?? null}
      signedOut={signedOut === "1"}
      emailEnabled={emailPasswordEnabled()}
    />
  );
}
