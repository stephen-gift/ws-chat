# Architecture

> 📊 Diagrams of the full flow (architecture, sequence, data model): [FLOW.md](FLOW.md)

WS Chat is a rewrite of the WS-1 Socket.IO chat app for Vercel.

## Why the architecture changed

WS-1 ran one long-lived Express + Socket.IO process that held every socket
connection and all room state in memory. Vercel runs code as short-lived
serverless functions, which can't hold a WebSocket open. So the persistent
connection moves to **Pusher Channels** (a managed WebSocket service), and our
server code shrinks to three small, stateless API routes.

```
┌────────────── Browser ──────────────┐            ┌──────── Vercel ────────┐
│ Next.js UI (Lobby, ChatRoom)        │  HTTPS     │ /api/pusher/auth       │
│ pusher-js  ─────────────────────────┼──────────▶ │ /api/messages          │
│   ▲  subscribe presence-room-<slug> │            │ /api/rooms             │
│   │  client-typing (peer to peer)   │            └──────────┬─────────────┘
└───┼─────────────────────────────────┘                       │ REST (secret)
    │            WebSocket                                     ▼
    └──────────────────────────────────────────────  Pusher Channels
                                                               │
                                        /api/messages ─────────┴──▶ MongoDB Atlas (history)
   Google OAuth ◀──▶ /api/auth/* (Better Auth) ───────────────────▶ MongoDB Atlas (users, sessions)
```

## Mapping from WS-1

| WS-1 (Socket.IO)                  | WS Chat (Pusher)                                      |
| --------------------------------- | ----------------------------------------------------- |
| `UsersState` in server memory     | Presence channel members (held by Pusher)             |
| `enterRoom` event                 | Subscribe to `presence-room-<slug>`                   |
| `userList` broadcast              | `pusher:subscription_succeeded` / `member_added` / `member_removed` |
| `roomList` broadcast              | `GET /api/rooms` (Pusher channels API, polled every 10 s) |
| `message` event                   | `POST /api/messages` → server triggers `message`      |
| `activity` (typing)               | `client-typing` client event, throttled to 1 per 1.5 s |
| Admin join/leave messages         | Generated on each client from member events           |
| Identified by name                | Google account via Better Auth; id/name/photo from the session |

## Flows

**Signing in**
1. The lobby calls `signIn.social({ provider: "google", callbackURL })`. Better Auth redirects to Google.
2. Google redirects back to `/api/auth/callback/google`. Better Auth creates or updates the `user` and
   `account` documents, creates a `session`, and sets an HTTP-only session cookie plus a 5-minute
   signed cookie cache.
3. `src/middleware.ts` sends anyone without a session cookie from `/room/*` to the lobby (an optimistic
   check; the API routes verify the session properly).

**Joining a room**
1. A signed-in user picks a room and is routed to `/room/<slug>`.
2. `ChatRoom` opens a pusher-js connection and subscribes to `presence-room-<slug>`.
3. Pusher calls `POST /api/pusher/auth` with the socket id (the session cookie rides along).
   The route reads the session (401 if none), validates the room, then signs
   `{ user_id, user_info: { name, image } }` from the session with the app secret.
4. Pusher sends `subscription_succeeded` with the current members, and everyone else gets `member_added`.

**Sending a message**
1. The composer POSTs `{ room, text }` to `/api/messages`.
2. The route reads the sender from the session (401 if none; any `userId`/`name` in the body is
   ignored), validates the room and length (1–1000 characters), and stamps an id and server time.
3. It **saves the message to MongoDB first**. If that fails it returns 503 and nothing is
   broadcast, so the live view and the history never disagree.
4. It triggers `message` on the channel. Every subscriber, including the sender, receives and
   renders it.

**Loading history**
1. On entering a room, `ChatRoom` calls `GET /api/messages?room=<slug>` → the latest 50 messages,
   oldest first, plus `hasMore`.
2. "Load earlier messages" calls it again with `before=<oldest sentAt>` (cursor pagination on the
   `{ room: 1, sentAt: -1 }` index).
3. Live messages that arrive while history loads are de-duplicated by id.

## Database

MongoDB Atlas, database `ws-chat` (override with `MONGODB_DB`).

Better Auth owns `user`, `session`, `account` and `verification` (created on first sign-in). App code
reads users only through the session.

`messages` collection:

| Field    | Type   | Notes                                    |
| -------- | ------ | ---------------------------------------- |
| `_id`    | string | UUID, the same id clients see            |
| `room`   | string | room slug                                |
| `userId` | string | Better Auth `user` id                    |
| `name`   | string | user's name at send time (kept if they rename) |
| `image`  | string \| null | avatar URL at send time          |
| `text`   | string | 1–1000 characters                        |
| `sentAt` | Date   | server time                              |

Indexes `room_sentAt` on `{ room: 1, sentAt: -1 }` (history) and `userId_sentAt` on
`{ userId: 1, sentAt: -1 }` (per-user queries) are created automatically on each cold start
(`createIndexes` is idempotent).

**Connection management (`src/lib/mongodb.ts`)**: serverless functions must not open a
connection per request. One `MongoClient` is created per function instance and cached on
`globalThis`; its pool is capped at 10 connections, idle connections close after 5 s, and the
client is registered with Vercel's `attachDatabasePool` so idle connections are released before
an instance is suspended. The client connects explicitly and server selection times out after
10 s, so a misconfigured URI or blocked IP fails with a 503 instead of hanging the function.

If that **first** connection fails, the MongoDB driver closes the client permanently ("Topology is
closed"). So on failure the cached client is discarded and the next request builds a fresh one;
`getAuth()` notices the new client and rebuilds Better Auth on it.

**Typing indicator**: the browser triggers `client-typing` directly on the channel. Receivers take
the sender from Pusher's `metadata.user_id` (set from the authenticated member), not the payload.
Pusher only allows client events on private/presence channels, and they must be
switched on in the app settings.

**Leaving**: on unmount or a closed tab, Pusher drops the subscription and sends
`member_removed` to the room. Nothing needs cleaning up on the server.

## Project layout

```
src/
  app/
    page.tsx                 Lobby route
    room/[room]/page.tsx     Chat room route (validates slug)
    api/auth/[...all]/route.ts Better Auth (sign-in, Google callback, sign-out)
    api/pusher/auth/route.ts Presence channel authorisation (session required)
    api/messages/route.ts    GET history, POST validate + save + broadcast
    api/rooms/route.ts       List active rooms with user counts
  components/                Lobby, ChatRoom, Avatar (client components)
  middleware.ts              Redirects signed-out visitors away from /room/*
  lib/
    chat.ts                  Shared types, limits, slug/channel helpers
    mongodb.ts               Cached Atlas client + index setup (server only)
    auth.ts                  Better Auth config + getSessionUser (server only)
    auth-client.ts           useSession / signIn / signOut for the UI
    messages.ts              Save / list messages (API routes only)
    pusher-client.ts         Browser connection singleton
    pusher-server.ts         Server SDK (holds the secret; API routes only)
```

## Profile: the source of truth for routing

`GET /api/me` returns the signed-in user's **Profile**:

```json
{ "id": "…", "name": "Ada", "email": "ada@example.com", "image": null,
  "role": "admin" | "user",
  "permissions": ["chat:read", "chat:write", "admin:access", …],
  "home": "/admin" | "/" }
```

- **Built in one place** (`src/lib/profile.ts`, from the database session with the cookie cache
  bypassed). `/api/me`, the server-rendered pages (`/`, `/room/*`, `/admin`, `/login`) and every
  `/api/admin/*` guard all call `getProfile()`, so they can't disagree.
- **Roles → permissions → home** live in `src/lib/profile-types.ts` (`ROLE_PERMISSIONS`).
  Admins land on `/admin`; users on `/`. Admins keep `chat:*`, so they can still open rooms.
- **After every login** (Google callback or email) the browser goes to `/auth/continue`, which
  calls `/api/me` and routes with `destinationFor(profile, next)`: the requested page if the role
  allows it, otherwise the role's home. Visiting `/login` while signed in does the same.
- **On the client**, `useProfile()` (TanStack Query, key `["me","profile"]`) is the only source of
  identity. Server pages pass the profile in as initial data (no loading flash). It refetches on
  focus and every 60 s; `<RoleGate permission=…>` wraps each screen and redirects to `/login`
  (signed out / banned) or to `profile.home` (missing permission) as soon as the profile changes.

## Admin

- **Who:** users with `role: "admin"` (Better Auth admin plugin). Bootstrap with
  `npm run make-admin -- <email>`; afterwards admins promote others from `/admin`.
- **Permissions:** a custom admin role allows only `user: list, get, ban, set-role` and
  `session: list, revoke`, with no impersonation, password setting or deletion.
- **Gate:** `/admin` checks the role server-side; every `/api/admin/*` route re-checks it
  (`requireAdmin`). All API routes read the session from the database (cookie cache bypassed), so a
  ban or revoked session takes effect on the next request.
- **Live effects over Pusher** (`src/lib/live-events.ts`): `message-deleted`, `message-restored`,
  `room-updated` (lock), `room-cleared`, `user-removed` (banned/signed out → the browser signs out
  and leaves; the server has already deleted their sessions).
- **Soft delete:** messages get `deletedAt / deletedBy / deleteReason`; chat only shows
  `deletedAt: null`. Clearing a room soft-deletes all of its messages. Restore is per message.
- **Collections:** `rooms` (`_id` = slug, `locked`, `lockedBy`, `lockedAt`, `clearedAt`) and
  `auditLog` (`at`, `actor`, `action`, `target`, `details`, indexed by `at`).

## Known limits and next steps

- **History is kept forever.** To expire old messages, add a TTL index, e.g.
  `{ sentAt: 1 }, { expireAfterSeconds: 2592000 }` for 30 days.
- **Email sign-up isn't verified.** Add a mail provider (e.g. Resend) and `requireEmailVerification`.
- **Preview deployments can't sign in.** Google needs exact redirect URIs. Better Auth's
  `oAuthProxy` plugin can route preview sign-ins through production.
- **No rate limiting.** Add a per-user rate limit in `/api/messages` (the `userId_sentAt` index
  makes a "messages in the last minute" count cheap).
- **Pusher free tier:** 100 concurrent connections and 200k messages per day.
