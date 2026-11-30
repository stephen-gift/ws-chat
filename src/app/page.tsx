import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Lobby } from "@/components/Lobby";
import { getProfile } from "@/lib/profile";

export const dynamic = "force-dynamic";

export default async function Home() {
  const profile = await getProfile(await headers());
  if (!profile) redirect("/login");
  return <Lobby initialProfile={profile} />;
}
