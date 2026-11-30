// Server-side MongoDB Atlas connection. Only import this from server code.
//
// Serverless functions can't open a fresh connection per request: Atlas would run out
// of connections quickly. So we create ONE MongoClient per function instance, cache it on
// globalThis (which also survives hot reloads in `next dev`), and hand its pool to
// Vercel's attachDatabasePool so idle connections are closed before the instance suspends.
// Both our own collections and Better Auth's (user, session, account, verification) share it.
import { attachDatabasePool } from "@vercel/functions";
import { MongoClient, type Db } from "mongodb";

type Mongo = { client: MongoClient; db: Db; ready: Promise<Db> };

const globalForMongo = globalThis as typeof globalThis & { __wsChatMongo?: Mongo };

function connect(): Mongo {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("Missing environment variable MONGODB_URI");

  const client = new MongoClient(uri, {
    appName: "ws-chat",
    maxPoolSize: 10, // per function instance; Atlas M0 allows 500 connections in total
    maxIdleTimeMS: 5_000, // let idle connections close so suspended instances don't hold them
    serverSelectionTimeoutMS: 10_000, // fail within 10 s if Atlas is unreachable (e.g. IP not allowed)
  });
  attachDatabasePool(client);

  const db = client.db(process.env.MONGODB_DB || "ws-chat");
  // Connect explicitly. If the driver's FIRST connection attempt fails, it closes the client
  // for good and every later query throws "Topology is closed". So on failure we discard
  // this client entirely; the next request builds a fresh one (and getAuth() follows).
  const ready = client
    .connect()
    .then(() => ensureIndexes(db))
    .then(() => db);
  ready.catch(() => {
    if (globalForMongo.__wsChatMongo?.client === client) globalForMongo.__wsChatMongo = undefined;
    client.close().catch(() => {});
  });
  return { client, db, ready };
}

/** createIndexes is idempotent, so running it once per cold start is safe and cheap. */
async function ensureIndexes(db: Db) {
  await Promise.all([
    db.collection("messages").createIndexes([
      // Room history, newest first: serves GET /api/messages?room=...&before=...
      { key: { room: 1, sentAt: -1 }, name: "room_sentAt" },
      // A user's messages: moderation, "my messages", per-user rate limits.
      { key: { userId: 1, sentAt: -1 }, name: "userId_sentAt" },
      // Admin message list across all rooms, newest first.
      { key: { sentAt: -1 }, name: "sentAt" },
    ]),
    // Admin audit log, newest first.
    db.collection("auditLog").createIndexes([{ key: { at: -1 }, name: "at" }]),
  ]);
}

/** The shared client and database handle (no network round trip). */
export function getMongo(): Mongo {
  globalForMongo.__wsChatMongo ??= connect();
  return globalForMongo.__wsChatMongo;
}

/** The database, once our indexes exist. Use this for app collections. */
export function getDb(): Promise<Db> {
  return getMongo().ready;
}
