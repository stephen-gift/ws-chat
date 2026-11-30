// Full-screen skeletons, shown by the route-level loading.tsx files while the server
// resolves the profile, and by RoleGate while it redirects.
import { LoadingRegion, Skeleton } from "./ui/loading";

export function LobbySkeleton() {
  return (
    <LoadingRegion label="Loading your lobby" className="min-h-dvh bg-zinc-50 dark:bg-zinc-950">
      <div className="border-b border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex max-w-5xl items-center gap-3">
          <Skeleton className="h-8 w-8 rounded-lg" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="ml-auto h-7 w-24 rounded-full" />
        </div>
      </div>
      <div className="mx-auto max-w-5xl space-y-10 px-4 py-8">
        <Skeleton className="h-44 rounded-3xl" />
        <div className="space-y-3">
          <Skeleton className="h-5 w-32" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}
          </div>
        </div>
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="space-y-2 lg:col-span-3">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 rounded-xl" />)}
          </div>
          <div className="space-y-2 lg:col-span-2">
            {[0, 1].map((i) => <Skeleton key={i} className="h-11 rounded-xl" />)}
          </div>
        </div>
      </div>
    </LoadingRegion>
  );
}

/** Message-bubble placeholders, alternating sides, used for room history. */
export function MessageSkeletons({ count = 6 }: { count?: number }) {
  const widths = ["w-48", "w-64", "w-36", "w-72", "w-52", "w-40"];
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      {Array.from({ length: count }, (_, i) => {
        const mine = i % 3 === 2;
        return (
          <div key={i} className={`flex items-end gap-2 ${mine ? "flex-row-reverse" : ""}`}>
            {!mine && <Skeleton className="h-7 w-7 shrink-0 rounded-full" />}
            <div className={`flex flex-col gap-1.5 ${mine ? "items-end" : ""}`}>
              <Skeleton className="h-3 w-24" />
              <Skeleton className={`h-9 rounded-2xl ${widths[i % widths.length]} max-w-[60vw]`} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ChatRoomSkeleton() {
  return (
    <LoadingRegion label="Loading room" className="flex h-dvh bg-zinc-50 dark:bg-zinc-950">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
          <Skeleton className="h-7 w-7 rounded-md" />
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-16" />
          </div>
        </div>
        <div className="flex-1 overflow-hidden px-4 py-6">
          <MessageSkeletons />
        </div>
        <div className="border-t border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mx-auto flex max-w-3xl gap-2 pt-5">
            <Skeleton className="h-[42px] flex-1 rounded-xl" />
            <Skeleton className="h-[42px] w-16 rounded-xl" />
          </div>
        </div>
      </div>
      <div className="hidden w-64 border-l border-zinc-200 bg-white p-4 lg:block dark:border-zinc-800 dark:bg-zinc-900">
        <MemberSkeletons />
      </div>
    </LoadingRegion>
  );
}

export function MemberSkeletons({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3">
      <Skeleton className="h-3 w-20" />
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-2.5">
          <Skeleton className="h-7 w-7 rounded-full" />
          <Skeleton className={`h-3.5 ${i % 2 ? "w-20" : "w-28"}`} />
        </div>
      ))}
    </div>
  );
}

/** Table placeholder with the same row rhythm as DataTable. */
export function TableSkeleton({ rows = 5, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <LoadingRegion label="Loading table">
      <div className="border-b border-zinc-200 px-4 py-2.5 dark:border-zinc-800">
        <div className="flex gap-6">{Array.from({ length: cols }, (_, i) => <Skeleton key={i} className="h-3 w-16" />)}</div>
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex items-center gap-6 border-b border-zinc-100 px-4 py-3.5 last:border-0 dark:border-zinc-800/60">
          <div className="flex w-56 items-center gap-3">
            <Skeleton className="h-7 w-7 shrink-0 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-3 w-36" />
            </div>
          </div>
          {Array.from({ length: cols - 2 }, (_, c) => <Skeleton key={c} className="h-3.5 w-14" />)}
          <Skeleton className="ml-auto h-7 w-24 rounded-md" />
        </div>
      ))}
    </LoadingRegion>
  );
}

export function AdminSkeleton() {
  return (
    <LoadingRegion label="Loading admin console" className="min-h-dvh bg-zinc-50 lg:flex dark:bg-zinc-950">
      <div className="hidden w-64 shrink-0 flex-col border-r border-zinc-200 bg-white p-5 lg:flex dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center gap-3">
          <Skeleton className="h-9 w-9 rounded-xl" />
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
        <div className="mt-8 space-y-3">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-8 rounded-lg" />)}</div>
      </div>
      <div className="flex-1 px-4 py-8 lg:px-6">
        <div className="mx-auto max-w-6xl space-y-6">
          <div className="space-y-2">
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-4 w-72" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}</div>
          <Skeleton className="h-60 rounded-2xl" />
        </div>
      </div>
    </LoadingRegion>
  );
}

export function LoginSkeleton() {
  return (
    <LoadingRegion label="Loading sign-in" className="grid min-h-dvh bg-zinc-50 lg:grid-cols-2 dark:bg-zinc-950">
      <div className="hidden bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 lg:block" />
      <div className="flex items-center justify-center px-4">
        <div className="w-full max-w-sm space-y-4">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-56" />
          <Skeleton className="mt-6 h-11 rounded-lg" />
          <Skeleton className="h-9 rounded-lg" />
          <Skeleton className="h-11 rounded-lg" />
          <Skeleton className="h-11 rounded-lg" />
          <Skeleton className="h-11 rounded-lg" />
        </div>
      </div>
    </LoadingRegion>
  );
}
