"use client";

import { adminClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

// Same-origin, so no baseURL is needed. adminClient adds role/banned to session.user.
export const authClient = createAuthClient({ plugins: [adminClient()] });

export const { useSession, signIn, signOut } = authClient;

export function signInWithGoogle(callbackURL = "/auth/continue") {
  // Banned users and other failures come back to the lobby with ?error=...
  return signIn.social({ provider: "google", callbackURL, errorCallbackURL: "/login" });
}
