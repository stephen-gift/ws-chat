import { notFound } from "next/navigation";
import { ChatRoom } from "@/components/ChatRoom";
import { isValidRoomSlug } from "@/lib/chat";

export async function generateMetadata({ params }: { params: Promise<{ room: string }> }) {
  const { room } = await params;
  return { title: `#${room} · WS Chat` };
}

export default async function RoomPage({ params }: { params: Promise<{ room: string }> }) {
  const { room } = await params;
  if (!isValidRoomSlug(room)) notFound();
  return <ChatRoom room={room} />;
}
