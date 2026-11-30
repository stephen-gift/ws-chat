# WS Chat

Realtime chat rooms built with Next.js 15, Tailwind CSS v4, Pusher Channels, MongoDB Atlas and Better Auth (Google sign-in), deployed on Vercel.
This is the successor to WS-1 (Express + Socket.IO). See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
for how it works and why it changed, and [docs/FLOW.md](docs/FLOW.md) for end-to-end diagrams. 

## Features

- Sign in with Google, or email + password (no verification yet, handy for `@yopmail.com` test accounts)
- Lobby with your recent rooms (latest message preview), popular rooms and who's live now
- Admin dashboard at `/admin`: stats, users (ban, roles, sign out), message moderation (soft delete/restore), room lock/clear, audit log
- Lobby with preset rooms, custom rooms and live "who's online" counts
- Live member list, join/leave notices and typing indicators
- Message history saved in MongoDB Atlas, with "Load earlier messages"
- Grouped message bubbles with avatars, light and dark mode, and a mobile layout

## 1. Create a Pusher app

1. Sign up at https://dashboard.pusher.com and create a **Channels** app. Pick the cluster nearest your users.
2. Under **App Settings**, turn on **Enable client events** (needed for typing indicators).
3. Under **App Keys**, copy `app_id`, `key`, `secret` and `cluster`.

## 2. Create a MongoDB Atlas database

1. Sign in at https://cloud.mongodb.com and create a project (e.g. `ws-chat`).
2. **Create a cluster:** choose the free **M0** tier and pick **AWS / us-east-1** so it sits next to
   Vercel's default region (`iad1`) and Pusher `mt1`.
3. **Database Access → Add New Database User:** password auth, a generated password, role
   **Read and write to any database** (or scope it to the `ws-chat` database). Save the password.
4. **Network Access → Add IP Address:** Vercel functions don't have fixed IPs, so add
   `0.0.0.0/0` (allow from anywhere). The database user's password is what protects it.
   For local development you can also add your current IP.
5. **Connect → Drivers → Node.js:** copy the connection string and put the user's password in it:
   `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority`
   (URL-encode the password if it contains `@ : / ? #`).

The app creates the `messages` collection and its index on first use; there's no migration step.

**Shortcut on Vercel:** Project → Storage → *MongoDB Atlas* (Marketplace integration) creates the
cluster and sets `MONGODB_URI` for you, and manages the network access automatically.

## 3. Set up Google sign-in

1. In https://console.cloud.google.com create a project, then open **Google Auth Platform**.
2. **Branding / Audience:** app name "WS Chat", user type **External**. While the app is in
   **Testing**, only the accounts under **Audience → Test users** can sign in; add your team there.
   **Publish** the app when you go live.
3. **Clients → Create client → Web application**, with:
   - Authorized JavaScript origins: `http://localhost:3000`, `https://<your-app>.vercel.app`
   - Authorized redirect URIs: `http://localhost:3000/api/auth/callback/google`,
     `https://<your-app>.vercel.app/api/auth/callback/google`
4. Copy the client ID and secret into `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`. Google only shows
   the secret once.
5. Generate `BETTER_AUTH_SECRET` with `openssl rand -base64 32` and set `BETTER_AUTH_URL` to the
   app's URL.

Better Auth creates its `user`, `session`, `account` and `verification` collections in the same
MongoDB database on first sign-in.

**Preview deployments:** Google doesn't accept wildcard redirect URIs, so sign-in only works on
URLs you've registered (localhost and production), not on per-commit preview URLs.

## 4. Run locally

```bash
cp .env.example .env.local   # then fill in the Pusher, MongoDB, Google and Better Auth values
npm install
npm run dev                  # http://localhost:3000
```

Sign in with two different Google accounts (e.g. a normal and a private window) to try it.

## Profile-driven routing

After login the app calls `GET /api/me` for the user's profile (role, permissions, home) and
routes from it: **admins land on the admin console, everyone else on the chat lobby.** Every page
and screen is gated on that same profile. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#profile-the-source-of-truth-for-routing).

## Admins

1. Sign in once (Google or email) so your user exists.
2. Promote yourself: `npm run make-admin -- you@example.com`
3. Reload: an **🛡️ Admin** button appears in the lobby. From `/admin` you can promote others.

Admins can only list users, ban/unban, change roles and revoke sessions (no impersonation,
password changes or account deletion). Every admin action lands in the `auditLog` collection.

## Email + password

Enabled by default with **no email verification**: anyone can register any address. Set
`EMAIL_PASSWORD_ENABLED=false` in production until verification emails (e.g. Resend) are added.
Google sign-in never auto-links onto an existing email/password account, so a squatted address
can't take over the real owner's Google login.

## 5. Deploy to Vercel

**From the dashboard (recommended)**
1. Push this repo to GitHub.
2. In Vercel, choose **Add New → Project**, then import the repo. It detects Next.js automatically.
3. Under **Environment Variables**, add `PUSHER_APP_ID`, `PUSHER_SECRET`,
   `NEXT_PUBLIC_PUSHER_KEY`, `NEXT_PUBLIC_PUSHER_CLUSTER`, `MONGODB_URI`, `MONGODB_DB`,
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `BETTER_AUTH_SECRET` and
   `BETTER_AUTH_URL` (`https://<your-app>.vercel.app`) for Production.
4. Click **Deploy**. Every later push to `main` deploys to production, and every PR gets a preview URL.

**From the CLI**
```bash
npm i -g vercel
vercel link
vercel env add PUSHER_APP_ID      # repeat for each variable
vercel --prod
```

`NEXT_PUBLIC_*` values are compiled into the browser bundle, so redeploy after changing them.
`PUSHER_SECRET`, `GOOGLE_CLIENT_SECRET`, `BETTER_AUTH_SECRET` and `MONGODB_URI` stay on the server.
