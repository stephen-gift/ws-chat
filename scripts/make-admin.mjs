// One-time bootstrap: promote an existing user (who has signed in at least once) to admin.
// Usage: npm run make-admin -- you@example.com
// After that, admins can promote others from /admin.
import { MongoClient } from "mongodb";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error("Usage: npm run make-admin -- <email>");
  process.exit(1);
}
if (!process.env.MONGODB_URI) {
  console.error("MONGODB_URI is not set (expected in .env.local).");
  process.exit(1);
}

const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 20_000 });
try {
  const db = client.db(process.env.MONGODB_DB || "ws-chat");
  const user = await db.collection("user").findOne({ email });
  if (!user) {
    console.error(`No user with email ${email}. Sign in with Google once first.`);
    process.exitCode = 1;
  } else if (user.role === "admin") {
    console.log(`${user.name} is already an admin.`);
  } else {
    await db.collection("user").updateOne({ _id: user._id }, { $set: { role: "admin", updatedAt: new Date() } });
    await db.collection("auditLog").insertOne({
      at: new Date(),
      actor: { id: "cli", name: "make-admin script" },
      action: "user.set-role",
      target: { type: "user", id: String(user._id), label: user.name },
      details: { role: "admin" },
    });
    console.log(`${user.name} is now an admin. Sign out and back in, or reload, to see /admin.`);
  }
} finally {
  await client.close();
}
