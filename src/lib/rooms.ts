// Room settings. Server-only. A room exists implicitly once someone opens it; a document
// in `rooms` is only created when an admin changes something (e.g. locks it).
import { getDb } from "./mongodb";

export type RoomDoc = {
  _id: string; // room slug
  locked: boolean;
  lockedAt?: Date;
  lockedBy?: { id: string; name: string };
  clearedAt?: Date;
};

async function rooms() {
  return (await getDb()).collection<RoomDoc>("rooms");
}

export async function getRoom(slug: string): Promise<RoomDoc | null> {
  return (await rooms()).findOne({ _id: slug });
}

export async function isRoomLocked(slug: string): Promise<boolean> {
  return (await getRoom(slug))?.locked === true;
}

export async function setRoomLocked(slug: string, locked: boolean, by: { id: string; name: string }) {
  await (await rooms()).updateOne(
    { _id: slug },
    locked
      ? { $set: { locked: true, lockedAt: new Date(), lockedBy: by } }
      : { $set: { locked: false }, $unset: { lockedAt: "", lockedBy: "" } },
    { upsert: true },
  );
}

export async function markRoomCleared(slug: string) {
  await (await rooms()).updateOne(
    { _id: slug },
    { $set: { clearedAt: new Date() }, $setOnInsert: { locked: false } },
    { upsert: true },
  );
}

export async function listRoomDocs(): Promise<RoomDoc[]> {
  return (await rooms()).find().toArray();
}
