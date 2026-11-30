import { ContinueAfterLogin } from "@/components/ContinueAfterLogin";
import { safeNext } from "@/lib/safe-next";

export const metadata = { title: "Signing you in · WS Chat" };

// Every successful login lands here (Google callback and email sign-in alike).
export default async function ContinuePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <ContinueAfterLogin next={next ? safeNext(next) : null} />;
}
