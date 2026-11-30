// Better Auth: Google sign-in, with users and sessions stored in MongoDB Atlas.
// Server-only. Collections it manages: user, session, account, verification.
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { nextCookies } from "better-auth/next-js";
import { getMongo } from "./mongodb";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function createAuth(mongo: ReturnType<typeof getMongo>) {
  const { client, db } = mongo;
  return betterAuth({
    // BETTER_AUTH_SECRET and BETTER_AUTH_URL are read from the environment.
    database: mongodbAdapter(db, { client }),
    socialProviders: {
      google: {
        clientId: required("GOOGLE_CLIENT_ID"),
        clientSecret: required("GOOGLE_CLIENT_SECRET"),
        prompt: "select_account", // let people pick which Google account to use
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 days
      updateAge: 60 * 60 * 24, // refresh the expiry at most once a day
      // Keep a short-lived signed copy of the session in a cookie so most API calls
      // (sending messages, Pusher auth) don't need a database lookup.
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    plugins: [nextCookies()],
  });
}

type Auth = ReturnType<typeof createAuth>;
type AuthCache = { auth: Auth; mongo: ReturnType<typeof getMongo> };

const globalForAuth = globalThis as typeof globalThis & { __wsChatAuth?: AuthCache };

/**
 * Created on first use so builds don't need secrets, and reused across requests.
 * Rebuilt if the MongoDB client was replaced after a failed connection.
 */
export function getAuth(): Auth {
  const mongo = getMongo();
  if (globalForAuth.__wsChatAuth?.mongo !== mongo) {
    globalForAuth.__wsChatAuth = { auth: createAuth(mongo), mongo };
  }
  return globalForAuth.__wsChatAuth.auth;
}

export type SessionUser = { id: string; name: string; image: string | null };

/** The signed-in user for an API request, or null. */
export async function getSessionUser(request: Request): Promise<SessionUser | null> {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return null;
  const { id, name, email, image } = session.user;
  return { id, name: name || email.split("@")[0], image: image ?? null };
}
