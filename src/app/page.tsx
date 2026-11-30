import { Lobby } from "@/components/Lobby";
import { toRoomSlug } from "@/lib/chat";

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ room?: string }>;
}) {
  const { room } = await searchParams;
  return <Lobby initialRoom={room ? toRoomSlug(room) : null} />;
}
