import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AdminScreen } from "@/components/admin/AdminApp";
import { getProfile } from "@/lib/profile";
import { can } from "@/lib/profile-types";

export const metadata = { title: "Admin · WS Chat" };
export const dynamic = "force-dynamic";

// Server-side gate from the Profile: non-admins never receive the admin UI and are
// sent to their own home. Every /api/admin/* route checks the same profile again.
export default async function AdminPage() {
  const profile = await getProfile(await headers());
  if (!profile) redirect("/login?next=/admin");
  if (!can(profile, "admin:access")) redirect(profile.home);
  return <AdminScreen initialProfile={profile} />;
}
