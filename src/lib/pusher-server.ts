// Server-side Pusher client. Only import this from API routes: it holds the app secret.
import Pusher from "pusher";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

let instance: Pusher | null = null;

export function getPusherServer(): Pusher {
  if (!instance) {
    instance = new Pusher({
      appId: required("PUSHER_APP_ID"),
      key: required("NEXT_PUBLIC_PUSHER_KEY"),
      secret: required("PUSHER_SECRET"),
      cluster: required("NEXT_PUBLIC_PUSHER_CLUSTER"),
      useTLS: true,
    });
  }
  return instance;
}
