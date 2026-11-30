# WS Chat

Realtime chat rooms built with Next.js 15, Tailwind CSS v4 and Pusher Channels, deployed on Vercel.
This is the successor to WS-1 (Express + Socket.IO). See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
for how it works and why it changed.

## Features

- Lobby with preset rooms, custom rooms and live "who's online" counts
- Live member list, join/leave notices and typing indicators
- Grouped message bubbles with avatars, light and dark mode, and a mobile layout

## 1. Create a Pusher app

1. Sign up at https://dashboard.pusher.com and create a **Channels** app. Pick the cluster nearest your users.
2. Under **App Settings**, turn on **Enable client events** (needed for typing indicators).
3. Under **App Keys**, copy `app_id`, `key`, `secret` and `cluster`.

## 2. Run locally

```bash
cp .env.example .env.local   # then fill in the four values
npm install
npm run dev                  # http://localhost:3000
```

Open two browser windows with different names to try it.

## 3. Deploy to Vercel

**From the dashboard (recommended)**
1. Push this repo to GitHub.
2. In Vercel, choose **Add New → Project**, then import the repo. It detects Next.js automatically.
3. Under **Environment Variables**, add `PUSHER_APP_ID`, `PUSHER_SECRET`,
   `NEXT_PUBLIC_PUSHER_KEY` and `NEXT_PUBLIC_PUSHER_CLUSTER` for Production and Preview.
4. Click **Deploy**. Every later push to `main` deploys to production, and every PR gets a preview URL.

**From the CLI**
```bash
npm i -g vercel
vercel link
vercel env add PUSHER_APP_ID      # repeat for each variable
vercel --prod
```

`NEXT_PUBLIC_*` values are compiled into the browser bundle, so redeploy after changing them.
`PUSHER_SECRET` stays on the server.
