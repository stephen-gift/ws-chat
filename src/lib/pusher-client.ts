"use client";

import PusherJs from "pusher-js";

let client: PusherJs | null = null;
let clientUserId: string | null = null;

/**
 * One shared browser connection per signed-in user. /api/pusher/auth reads the
 * session cookie (sent automatically, same origin) to decide who the member is.
 */
export function getPusherClient(userId: string): PusherJs {
  if (client && clientUserId === userId) return client;
  client?.disconnect();

  client = new PusherJs(process.env.NEXT_PUBLIC_PUSHER_KEY!, {
    cluster: process.env.NEXT_PUBLIC_PUSHER_CLUSTER!,
    channelAuthorization: { endpoint: "/api/pusher/auth", transport: "ajax" },
  });
  clientUserId = userId;
  return client;
}

export function disconnectPusher() {
  client?.disconnect();
  client = null;
  clientUserId = null;
}
