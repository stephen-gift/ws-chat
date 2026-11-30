// Better Auth: Google sign-in, with users and sessions stored in MongoDB Atlas.
// Server-only. Collections it manages: user, session, account, verification.
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { nextCookies } from "better-auth/next-js";
import { admin } from "better-auth/plugins";
import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/admin/access";
import { getMongo } from "./mongodb";

// Admins get only what the admin screen needs. Deliberately NOT granted:
// impersonation, deleting accounts, creating users, setting passwords/emails.
const ac = createAccessControl(defaultStatements);
const roles = {
  admin: ac.newRole({ user: ["list", "get", "ban", "set-role"], session: ["list", "revoke"] }),
  user: ac.newRole({ user: [], session: [] }),
};

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

const https = (host?: string) => (host ? `https://${host}` : undefined);

function baseURL() {
  return (
    process.env.BETTER_AUTH_URL ||
    https(process.env.VERCEL_PROJECT_PRODUCTION_URL) || // e.g. ws-chat-iota.vercel.app
    https(process.env.VERCEL_URL) ||
    "http://localhost:3000"
  );
}

function trustedOrigins() {
  return [
    https(process.env.VERCEL_PROJECT_PRODUCTION_URL),
    https(process.env.VERCEL_URL), // this exact deployment
    https(process.env.VERCEL_BRANCH_URL), // stable per-branch preview URL
    ...(process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? "").split(","),
  ]
    .map((o) => o?.trim())
    .filter((o): o is string => !!o);
}

export const emailPasswordEnabled = () => process.env.EMAIL_PASSWORD_ENABLED !== "false";

function createAuth(mongo: ReturnType<typeof getMongo>) {
  const { client, db } = mongo;
  return betterAuth({
    // BETTER_AUTH_SECRET is read from the environment. The base URL is BETTER_AUTH_URL,
    // falling back to Vercel's production domain so a missing env var can't break sign-in.
    baseURL: baseURL(),
    database: mongodbAdapter(db, { client }),
    // Origins allowed to call /api/auth: the base URL plus this deployment's Vercel URLs
    // and anything in BETTER_AUTH_TRUSTED_ORIGINS (comma-separated).
    trustedOrigins: trustedOrigins(),
    // Email + password, WITHOUT email verification (no email provider yet). Handy for
    // test accounts (e.g. @yopmail.com). Turn off with EMAIL_PASSWORD_ENABLED=false.
    emailAndPassword: {
      enabled: emailPasswordEnabled(),
      minPasswordLength: 8,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    account: {
      // Unverified sign-ups mean anyone could register someone else's address. Never
      // auto-link a Google sign-in onto an existing account with the same email, or a
      // squatter's password would open the real owner's account.
      accountLinking: { disableImplicitLinking: true },
    },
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
      // A short-lived signed copy of the session in a cookie. Only the browser's
      // useSession() relies on it; API routes always check the database (see
      // getSessionUser) so bans and revoked sessions take effect immediately.
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    plugins: [
      // Adds user.role / banned / banReason / banExpires and blocks banned users from
      // signing in. Banning also deletes all of the user's sessions.
      admin({
        ac,
        roles,
        defaultRole: "user",
        adminRoles: ["admin"],
        bannedUserMessage: "This account has been banned from WS Chat.",
      }),
      nextCookies(),
    ],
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

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: string;
};

/**
 * The signed-in user for a request, or null. Always checked against the database
 * (cookie cache bypassed), so a banned user or revoked session is refused right away.
 */
export async function getSessionUser(request: Request | Headers): Promise<SessionUser | null> {
  const headers = request instanceof Headers ? request : request.headers;
  const session = await getAuth().api.getSession({
    headers,
    query: { disableCookieCache: true },
  });
  if (!session) return null;
  const { id, name, email, image, role, banned } = session.user;
  if (banned) return null;
  return { id, name: name || email.split("@")[0], email, image: image ?? null, role: role ?? "user" };
}

export const isAdmin = (user: SessionUser | null): user is SessionUser => user?.role === "admin";
