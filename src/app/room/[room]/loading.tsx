import { ChatRoomSkeleton } from "@/components/skeletons";

// Shown instantly on navigation while the server resolves the profile for this page.
export default function Loading() {
  return <ChatRoomSkeleton />;
}
