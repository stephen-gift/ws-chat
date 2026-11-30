"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api-client";
import { destinationFor } from "@/lib/profile-types";
import { loadProfile } from "@/lib/queries";
import { Splash } from "./RoleGate";

/**
 * After login: call GET /api/me, then route by the profile. Admins go to the admin
 * screens, everyone else to the chat lobby (or the page they originally asked for,
 * if their role allows it).
 */
export function ContinueAfterLogin({ next }: { next: string | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    queryClient.removeQueries(); // nothing cached from a previous user survives a login
    loadProfile(queryClient)
      .then((profile) => !cancelled && router.replace(destinationFor(profile, next)))
      .catch((e) => {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
        else setError(e instanceof Error ? e.message : "Couldn't load your profile.");
      });
    return () => {
      cancelled = true;
    };
  }, [next, queryClient, router]);

  if (error) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-zinc-50 text-sm dark:bg-zinc-950">
        <p className="text-rose-600">{error}</p>
        <button type="button" onClick={() => window.location.reload()} className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white">
          Try again
        </button>
      </div>
    );
  }
  return <Splash label="Signing you in…" />;
}
