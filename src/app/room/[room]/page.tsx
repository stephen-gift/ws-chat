import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ChatRoom } from "@/components/ChatRoom";
import { isValidRoomSlug } from "@/lib/chat";
import { getProfile } from "@/lib/profile";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ room: string }> }) {
  const { room } = await params;
  return { title: `#${room} · WS Chat` };
}

export default async function RoomPage({ params }: { params: Promise<{ room: string }> }) {
  const { room } = await params;
  if (!isValidRoomSlug(room)) notFound();
  const profile = await getProfile(await headers());
  if (!profile) redirect(`/login?next=/room/${room}`);
  return <ChatRoom room={room} initialProfile={profile} />;
}
