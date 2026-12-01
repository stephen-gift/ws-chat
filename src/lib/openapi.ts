// OpenAPI 3.1 description of the WS Chat HTTP API, served at /api/openapi.json and
// rendered by Swagger UI at /docs. Keep it next to the routes it describes: when a route's
// request or response changes, update the matching path here.
import { DEFAULT_ROOMS, MAX_MESSAGE_LENGTH, ROOM_PREFIX } from "./chat";

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema: object, example?: unknown) => ({
  "application/json": example === undefined ? { schema } : { schema, example },
});
const response = (description: string, schema?: object, example?: unknown) =>
  schema ? { description, content: json(schema, example) } : { description };
const error = (description: string, example: string) => response(description, ref("Error"), { error: example });

const unauthorized = { $ref: "#/components/responses/Unauthorized" };
const forbidden = { $ref: "#/components/responses/AdminsOnly" };
const ok = response("Done.", ref("Ok"), { ok: true });

const cursor = (description: string) => ({
  name: "before",
  in: "query",
  required: false,
  description,
  schema: { type: "string", format: "date-time" },
});

const SLUG_PATTERN = "^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$";

export const openApiSpec = {
  openapi: "3.1.0",
  info: {
    title: "WS Chat API",
    version: "1.0.0",
    description: [
      "Realtime chat rooms on Next.js, Pusher and MongoDB Atlas.",
      "",
      "**Authentication.** Every endpoint except `GET /api/rooms` needs a signed-in session. Sessions are",
      "the Better Auth cookie set by the `/api/auth/*` endpoints, so **sign in to the app in this browser**",
      "and the *Try it out* buttons send your cookie automatically.",
      "",
      "**Admin endpoints** (`/api/admin/*`) also need the `admin` role; everyone else gets `403`. Every",
      "admin action is written to the audit log.",
      "",
      "**Realtime.** Messages, typing and presence travel over Pusher presence channels named",
      `\`${ROOM_PREFIX}<slug>\`. The HTTP API saves to MongoDB first and then broadcasts, so history and`,
      "the live feed always agree.",
      "",
      "**Errors** use one shape, `{ \"error\": \"…\" }`, except the Better Auth endpoints (see that tag).",
    ].join("\n"),
  },
  servers: [{ url: "/", description: "This deployment" }],
  tags: [
    { name: "Auth", description: "Sign-in, sign-up and sessions, provided by Better Auth." },
    { name: "Me", description: "The signed-in user." },
    { name: "Chat", description: "Room history, sending messages and live rooms." },
    { name: "Realtime", description: "Pusher channel authorisation." },
    { name: "Admin", description: "Moderation console. Requires the `admin` role." },
  ],
  security: [{ sessionCookie: [] }],
  paths: {
    // ------------------------------------------------------------------ Auth (Better Auth)
    "/api/auth/sign-in/social": {
      post: {
        tags: ["Auth"],
        summary: "Start Google sign-in",
        description:
          "Returns the Google consent URL to send the browser to. Google redirects back to `/api/auth/callback/google`, which sets the session cookie.",
        security: [],
        requestBody: {
          required: true,
          content: json(
            {
              type: "object",
              required: ["provider"],
              properties: {
                provider: { type: "string", enum: ["google"] },
                callbackURL: { type: "string", description: "Same-site path to land on after sign-in.", example: "/auth/continue" },
              },
            },
            { provider: "google", callbackURL: "/auth/continue" },
          ),
        },
        responses: {
          "200": response("Redirect URL for Google.", {
            type: "object",
            properties: { url: { type: "string", format: "uri" }, redirect: { type: "boolean" } },
          }),
        },
      },
    },
    "/api/auth/sign-in/email": {
      post: {
        tags: ["Auth"],
        summary: "Sign in with email and password",
        description: "Only when email + password is enabled (`EMAIL_PASSWORD_ENABLED` is not `false`). Sets the session cookie.",
        security: [],
        requestBody: {
          required: true,
          content: json(
            {
              type: "object",
              required: ["email", "password"],
              properties: {
                email: { type: "string", format: "email" },
                password: { type: "string", format: "password", minLength: 8, maxLength: 128 },
                rememberMe: { type: "boolean", default: true },
              },
            },
            { email: "test@yopmail.com", password: "••••••••" },
          ),
        },
        responses: {
          "200": response("Signed in; the session cookie is set.", ref("AuthResult")),
          "401": response("Wrong email or password.", ref("AuthError")),
          "403": response("Account banned.", ref("AuthError")),
        },
      },
    },
    "/api/auth/sign-up/email": {
      post: {
        tags: ["Auth"],
        summary: "Create an account with email and password",
        description: "No email verification (there's no email provider yet). Signs the new user in straight away.",
        security: [],
        requestBody: {
          required: true,
          content: json({
            type: "object",
            required: ["name", "email", "password"],
            properties: {
              name: { type: "string" },
              email: { type: "string", format: "email" },
              password: { type: "string", format: "password", minLength: 8, maxLength: 128 },
            },
          }),
        },
        responses: {
          "200": response("Account created and signed in.", ref("AuthResult")),
          "422": response("Email already in use, or invalid input.", ref("AuthError")),
        },
      },
    },
    "/api/auth/get-session": {
      get: {
        tags: ["Auth"],
        summary: "Current session",
        description: "The raw Better Auth session, or `null` when signed out. Prefer `GET /api/me` in app code.",
        security: [],
        responses: {
          "200": response("Session and user, or null.", {
            oneOf: [{ type: "null" }, { type: "object", properties: { session: { type: "object" }, user: { type: "object" } } }],
          }),
        },
      },
    },
    "/api/auth/sign-out": {
      post: {
        tags: ["Auth"],
        summary: "Sign out",
        description: "Deletes the session and clears the cookie.",
        responses: { "200": response("Signed out.", { type: "object", properties: { success: { type: "boolean" } } }) },
      },
    },

    // ------------------------------------------------------------------ Me
    "/api/me": {
      get: {
        tags: ["Me"],
        summary: "My profile",
        description:
          "Who you are, your role and permissions, and where you belong after login. Always read fresh from the database (`Cache-Control: no-store`), so role changes and bans apply immediately.",
        responses: { "200": response("Your profile.", ref("Profile")), "401": unauthorized },
      },
    },
    "/api/me/rooms": {
      get: {
        tags: ["Me"],
        summary: "My recent rooms",
        description:
          "Up to 8 rooms you've posted in (most recent first), plus any extra slugs passed in `also` (rooms the browser remembers visiting), each with its latest visible message.",
        parameters: [
          {
            name: "also",
            in: "query",
            required: false,
            description: "Comma-separated room slugs to include as well. Invalid slugs are ignored; at most 8 are used.",
            schema: { type: "string" },
            example: "general,dev",
          },
        ],
        responses: {
          "200": response("Room previews.", {
            type: "object",
            required: ["rooms"],
            properties: { rooms: { type: "array", items: ref("RoomPreview") } },
          }),
          "401": unauthorized,
          "503": error("Database unavailable.", "Couldn't load your rooms"),
        },
      },
    },

    // ------------------------------------------------------------------ Chat
    "/api/rooms": {
      get: {
        tags: ["Chat"],
        summary: "Live rooms",
        description: "Rooms that currently have people connected (Pusher presence channels), busiest first. Public.",
        security: [],
        responses: {
          "200": response(
            "Live rooms.",
            { type: "object", required: ["rooms"], properties: { rooms: { type: "array", items: ref("RoomSummary") } } },
            { rooms: [{ slug: "general", userCount: 3 }] },
          ),
          "502": response("Pusher unreachable; `rooms` is empty.", {
            type: "object",
            properties: { rooms: { type: "array", items: ref("RoomSummary"), maxItems: 0 } },
          }),
        },
      },
    },
    "/api/messages": {
      get: {
        tags: ["Chat"],
        summary: "Room history",
        description:
          "One page of visible messages, **oldest first** within the page. For older history, pass the `sentAt` of the first message you have as `before` while `hasMore` is true.",
        parameters: [
          { $ref: "#/components/parameters/RoomQuery" },
          cursor("Only messages sent before this time (the oldest `sentAt` you already have)."),
        ],
        responses: {
          "200": response("A page of history.", {
            type: "object",
            required: ["messages", "hasMore", "locked"],
            properties: {
              messages: { type: "array", items: ref("ChatMessage") },
              hasMore: { type: "boolean", description: "True when older messages exist." },
              locked: { type: "boolean", description: "True when an admin has locked the room (read-only)." },
            },
          }),
          "400": error("Invalid room slug or cursor.", "Invalid room or cursor"),
          "401": unauthorized,
          "503": error("Database unavailable.", "Couldn't load message history"),
        },
      },
      post: {
        tags: ["Chat"],
        summary: "Send a message",
        description:
          "Saves the message, then broadcasts it as a `message` event on the room's Pusher channel. The sender comes from the session; any `userId` or `name` in the body is ignored.",
        requestBody: {
          required: true,
          content: json(
            {
              type: "object",
              required: ["room", "text"],
              properties: {
                room: ref("RoomSlug"),
                text: { type: "string", minLength: 1, maxLength: MAX_MESSAGE_LENGTH, description: "Trimmed before validation." },
              },
            },
            { room: "general", text: "Hello everyone 👋" },
          ),
        },
        responses: {
          "201": response("The saved message, as broadcast.", ref("ChatMessage")),
          "400": error("Invalid room, or text empty / too long.", `Messages must be 1–${MAX_MESSAGE_LENGTH} characters`),
          "401": unauthorized,
          "423": error("The room is locked by an admin.", "This room is locked by an admin."),
          "503": error("Database unavailable; nothing was sent.", "Message couldn't be saved. Try again."),
        },
      },
    },

    // ------------------------------------------------------------------ Realtime
    "/api/pusher/auth": {
      post: {
        tags: ["Realtime"],
        summary: "Authorise a Pusher presence channel",
        description:
          "Called by `pusher-js` when joining a room channel. The member identity (`user_id`, `user_info`) comes from the session, never from the request.",
        requestBody: {
          required: true,
          content: {
            "application/x-www-form-urlencoded": {
              schema: {
                type: "object",
                required: ["socket_id", "channel_name"],
                properties: {
                  socket_id: { type: "string", example: "1234.5678" },
                  channel_name: { type: "string", example: `${ROOM_PREFIX}general` },
                },
              },
            },
          },
        },
        responses: {
          "200": response("Pusher auth signature and channel data.", {
            type: "object",
            properties: { auth: { type: "string" }, channel_data: { type: "string", description: "JSON-encoded member info." } },
          }),
          "400": error("Missing socket_id or channel_name.", "Invalid auth request"),
          "401": unauthorized,
          "403": error("Not a room channel.", "Forbidden"),
        },
      },
    },

    // ------------------------------------------------------------------ Admin
    "/api/admin/stats": {
      get: {
        tags: ["Admin"],
        summary: "Overview numbers",
        responses: {
          "200": response("Headline stats.", ref("AdminStats")),
          "401": unauthorized,
          "403": forbidden,
          "500": error("Database error.", "Couldn't load stats"),
        },
      },
    },
    "/api/admin/users": {
      get: {
        tags: ["Admin"],
        summary: "List users",
        description: "Newest first, with message and active-session counts.",
        parameters: [
          { name: "q", in: "query", description: "Case-insensitive match on name or email (max 100 chars).", schema: { type: "string" } },
          { name: "filter", in: "query", schema: { type: "string", enum: ["all", "admins", "banned"], default: "all" } },
          { name: "offset", in: "query", schema: { type: "integer", minimum: 0, default: 0 } },
          { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 200, default: 50 } },
        ],
        responses: {
          "200": response("A page of users.", {
            type: "object",
            required: ["total", "offset", "hasMore", "users"],
            properties: {
              total: { type: "integer" },
              offset: { type: "integer" },
              hasMore: { type: "boolean" },
              users: { type: "array", items: ref("AdminUser") },
            },
          }),
          "401": unauthorized,
          "403": forbidden,
        },
      },
      post: {
        tags: ["Admin"],
        summary: "Moderate a user",
        description: [
          "- `ban`: marks them banned, signs them out everywhere and kicks them from live rooms. Admins must be demoted first.",
          "- `unban`",
          "- `set-role`: `role` is `admin` or `user`. Banned users can't be made admin.",
          "- `revoke-sessions`: signs them out everywhere.",
          "",
          "You can't ban yourself or change your own role (revoking your own sessions is allowed).",
        ].join("\n"),
        requestBody: {
          required: true,
          content: json(
            {
              type: "object",
              required: ["userId", "action"],
              properties: {
                userId: { type: "string", description: "User id (MongoDB ObjectId)." },
                action: { type: "string", enum: ["ban", "unban", "set-role", "revoke-sessions"] },
                reason: { type: "string", maxLength: 300, description: "For `ban`. Shown in the audit log." },
                role: { type: "string", enum: ["admin", "user"], description: "Required for `set-role`." },
              },
            },
            { userId: "665f1c2e9a1b2c3d4e5f6a7b", action: "ban", reason: "Spam" },
          ),
        },
        responses: {
          "200": ok,
          "400": error("Invalid user, unknown action, or a disallowed change.", "Remove their admin role before banning them."),
          "401": unauthorized,
          "403": forbidden,
          "404": error("No such user.", "User not found"),
        },
      },
    },
    "/api/admin/messages": {
      get: {
        tags: ["Admin"],
        summary: "Search messages",
        description: "Across all rooms, newest first, 50 per page. Page back with `before` = the last `sentAt` you have.",
        parameters: [
          { name: "room", in: "query", schema: ref("RoomSlug") },
          { name: "userId", in: "query", schema: { type: "string" } },
          { name: "q", in: "query", description: "Case-insensitive text match (max 100 chars).", schema: { type: "string" } },
          { name: "status", in: "query", schema: { type: "string", enum: ["visible", "deleted", "all"], default: "all" } },
          cursor("Only messages sent before this time."),
        ],
        responses: {
          "200": response("A page of messages.", {
            type: "object",
            required: ["messages", "hasMore"],
            properties: { messages: { type: "array", items: ref("AdminMessage") }, hasMore: { type: "boolean" } },
          }),
          "400": error("Invalid room slug or cursor.", "Invalid filters"),
          "401": unauthorized,
          "403": forbidden,
        },
      },
      post: {
        tags: ["Admin"],
        summary: "Delete or restore a message",
        description:
          "Soft delete: the message disappears from the room live (`message-deleted` event) but is kept for moderation. `restore` brings it back (`message-restored`).",
        requestBody: {
          required: true,
          content: json(
            {
              type: "object",
              required: ["messageId", "action"],
              properties: {
                messageId: { type: "string" },
                action: { type: "string", enum: ["delete", "restore"] },
                reason: { type: "string", maxLength: 300 },
              },
            },
            { messageId: "3f2b8c1e-…", action: "delete", reason: "Off-topic" },
          ),
        },
        responses: {
          "200": ok,
          "400": error("Missing messageId or unknown action.", "Unknown action"),
          "401": unauthorized,
          "403": forbidden,
          "404": error("Not found, or already in that state.", "Message not found or already deleted"),
        },
      },
    },
    "/api/admin/rooms": {
      get: {
        tags: ["Admin"],
        summary: "List rooms",
        description: `Every known room (defaults ${DEFAULT_ROOMS.map((r) => `\`${r}\``).join(", ")}, rooms with messages, and live rooms), busiest first.`,
        responses: {
          "200": response("Rooms.", { type: "object", required: ["rooms"], properties: { rooms: { type: "array", items: ref("AdminRoom") } } }),
          "401": unauthorized,
          "403": forbidden,
        },
      },
      post: {
        tags: ["Admin"],
        summary: "Lock, unlock or clear a room",
        description: "`lock` makes the room read-only. `clear` soft-deletes every visible message in it. People in the room see the change live.",
        requestBody: {
          required: true,
          content: json(
            {
              type: "object",
              required: ["room", "action"],
              properties: { room: ref("RoomSlug"), action: { type: "string", enum: ["lock", "unlock", "clear"] } },
            },
            { room: "random", action: "lock" },
          ),
        },
        responses: {
          "200": ok,
          "400": error("Invalid room or unknown action.", "Invalid room"),
          "401": unauthorized,
          "403": forbidden,
        },
      },
    },
    "/api/admin/audit": {
      get: {
        tags: ["Admin"],
        summary: "Audit log",
        description: "Every admin action, newest first, 50 per page. Page back with `before` = the last `at` you have.",
        parameters: [cursor("Only entries recorded before this time.")],
        responses: {
          "200": response("A page of audit entries.", {
            type: "object",
            required: ["entries", "hasMore"],
            properties: { entries: { type: "array", items: ref("AuditEntry") }, hasMore: { type: "boolean" } },
          }),
          "400": error("Invalid cursor.", "Invalid cursor"),
          "401": unauthorized,
          "403": forbidden,
        },
      },
    },
  },
  components: {
    securitySchemes: {
      sessionCookie: {
        type: "apiKey",
        in: "cookie",
        name: "better-auth.session_token",
        description:
          "Set by signing in. Over HTTPS the cookie is named `__Secure-better-auth.session_token`. Browsers send it automatically on same-site requests.",
      },
    },
    parameters: {
      RoomQuery: { name: "room", in: "query", required: true, schema: { $ref: "#/components/schemas/RoomSlug" } },
    },
    responses: {
      Unauthorized: error("Not signed in, session expired, or banned.", "Sign in required"),
      AdminsOnly: error("Signed in but not an admin.", "Admins only"),
    },
    schemas: {
      Error: { type: "object", required: ["error"], properties: { error: { type: "string" } } },
      Ok: { type: "object", required: ["ok"], properties: { ok: { type: "boolean", const: true } } },
      AuthError: {
        type: "object",
        description: "Better Auth's error shape.",
        properties: { message: { type: "string" }, code: { type: "string" } },
      },
      AuthResult: {
        type: "object",
        properties: { token: { type: "string" }, user: { type: "object" }, redirect: { type: "boolean" }, url: { type: "string" } },
      },
      RoomSlug: {
        type: "string",
        pattern: SLUG_PATTERN,
        minLength: 1,
        maxLength: 32,
        description: "Lowercase letters, digits and inner hyphens.",
        example: "general",
      },
      Actor: { type: "object", required: ["id", "name"], properties: { id: { type: "string" }, name: { type: "string" } } },
      Profile: {
        type: "object",
        required: ["id", "name", "email", "image", "role", "permissions", "home"],
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          email: { type: "string", format: "email" },
          image: { type: ["string", "null"], format: "uri" },
          role: { type: "string", enum: ["admin", "user"] },
          permissions: {
            type: "array",
            items: {
              type: "string",
              enum: ["chat:read", "chat:write", "admin:access", "users:manage", "messages:moderate", "rooms:manage", "audit:read"],
            },
          },
          home: { type: "string", enum: ["/admin", "/"], description: "Where this user lands after login." },
        },
      },
      ChatMessage: {
        type: "object",
        required: ["id", "userId", "name", "image", "text", "sentAt"],
        properties: {
          id: { type: "string", format: "uuid" },
          userId: { type: "string" },
          name: { type: "string" },
          image: { type: ["string", "null"], description: "Avatar at send time." },
          text: { type: "string", maxLength: MAX_MESSAGE_LENGTH },
          sentAt: { type: "string", format: "date-time" },
        },
      },
      RoomSummary: {
        type: "object",
        required: ["slug", "userCount"],
        properties: { slug: { $ref: "#/components/schemas/RoomSlug" }, userCount: { type: "integer", minimum: 0 } },
      },
      RoomPreview: {
        type: "object",
        required: ["slug", "myMessages", "myLastAt", "last", "locked"],
        properties: {
          slug: { $ref: "#/components/schemas/RoomSlug" },
          myMessages: { type: "integer", description: "How many visible messages you've sent there." },
          myLastAt: { type: ["string", "null"], format: "date-time" },
          last: {
            type: ["object", "null"],
            description: "Latest visible message in the room (text cut to 120 chars).",
            properties: { name: { type: "string" }, text: { type: "string" }, sentAt: { type: "string", format: "date-time" } },
          },
          locked: { type: "boolean" },
        },
      },
      AdminStats: {
        type: "object",
        properties: {
          users: {
            type: "object",
            properties: {
              total: { type: "integer" },
              admins: { type: "integer" },
              banned: { type: "integer" },
              new7d: { type: "integer", description: "Sign-ups in the last 7 days." },
              activeSessions: { type: "integer" },
            },
          },
          messages: {
            type: "object",
            properties: {
              total: { type: "integer", description: "Visible messages." },
              deleted: { type: "integer" },
              days: {
                type: "array",
                description: "Messages per day for the last 7 days (UTC), oldest first.",
                items: { type: "object", properties: { day: { type: "string", format: "date" }, count: { type: "integer" } } },
              },
            },
          },
          live: {
            type: "object",
            description: "From Pusher; both null when Pusher is unreachable.",
            properties: { rooms: { type: ["integer", "null"] }, online: { type: ["integer", "null"] } },
          },
        },
      },
      AdminUser: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          email: { type: "string", format: "email" },
          image: { type: ["string", "null"] },
          role: { type: "string", enum: ["admin", "user"] },
          banned: { type: "boolean" },
          banReason: { type: ["string", "null"] },
          createdAt: { type: "string", format: "date-time" },
          messageCount: { type: "integer" },
          lastMessageAt: { type: ["string", "null"], format: "date-time" },
          activeSessions: { type: "integer" },
          isYou: { type: "boolean" },
        },
      },
      AdminMessage: {
        allOf: [
          { $ref: "#/components/schemas/ChatMessage" },
          {
            type: "object",
            properties: {
              room: { $ref: "#/components/schemas/RoomSlug" },
              deletedAt: { type: ["string", "null"], format: "date-time" },
              deletedBy: { oneOf: [{ type: "null" }, { $ref: "#/components/schemas/Actor" }] },
              deleteReason: { type: ["string", "null"] },
            },
          },
        ],
      },
      AdminRoom: {
        type: "object",
        properties: {
          slug: { $ref: "#/components/schemas/RoomSlug" },
          messages: { type: "integer", description: "Visible messages." },
          deleted: { type: "integer" },
          lastMessageAt: { type: ["string", "null"], format: "date-time" },
          online: { type: "integer" },
          locked: { type: "boolean" },
          lockedBy: { type: ["string", "null"], description: "Name of the admin who locked it." },
          lockedAt: { type: ["string", "null"], format: "date-time" },
        },
      },
      AuditEntry: {
        type: "object",
        required: ["id", "at", "actor", "action", "target"],
        properties: {
          id: { type: "string" },
          at: { type: "string", format: "date-time" },
          actor: { $ref: "#/components/schemas/Actor" },
          action: {
            type: "string",
            enum: [
              "user.ban",
              "user.unban",
              "user.set-role",
              "user.revoke-sessions",
              "message.delete",
              "message.restore",
              "room.lock",
              "room.unlock",
              "room.clear",
            ],
          },
          target: {
            type: "object",
            properties: {
              type: { type: "string", enum: ["user", "message", "room"] },
              id: { type: "string" },
              label: { type: "string" },
            },
          },
          details: { type: "object", additionalProperties: true },
        },
      },
    },
  },
} as const;
