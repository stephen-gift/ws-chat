"use client";

import PusherJs from "pusher-js";
import type { ChatUser } from "./chat";

let client: PusherJs | null = null;
let clientUserId: string | null = null;

/**
 * Returns one shared browser connection per identity. The identity is sent to
 * /api/pusher/auth, which signs it so it shows up in the room's member list.
 */
export function getPusherClient(user: ChatUser): PusherJs {
  if (client && clientUserId === user.id) return client;
  client?.disconnect();

  client = new PusherJs(process.env.NEXT_PUBLIC_PUSHER_KEY!, {
    cluster: process.env.NEXT_PUBLIC_PUSHER_CLUSTER!,
    channelAuthorization: {
      endpoint: "/api/pusher/auth",
      transport: "ajax",
      params: { user_id: user.id, user_name: user.name },
    },
  });
  clientUserId = user.id;
  return client;
}
