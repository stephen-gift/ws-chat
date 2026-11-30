"use client";

import { createAuthClient } from "better-auth/react";

// Same-origin, so no baseURL is needed.
export const authClient = createAuthClient();

export const { useSession, signIn, signOut } = authClient;

export function signInWithGoogle(callbackURL = "/") {
  return signIn.social({ provider: "google", callbackURL });
}
