// Loading primitives shared by every screen. Skeletons mirror the real layout so content
// doesn't jump when it arrives; spinners mark work in progress on a specific control.
import type { ReactNode } from "react";

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`animate-pulse rounded-md bg-zinc-200/80 dark:bg-zinc-800 ${className}`} />;
}

export function Spinner({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent opacity-70 ${className}`}
    />
  );
}

/** Wraps a skeleton region so screen readers announce "Loading" once instead of reading shapes. */
export function LoadingRegion({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Text + spinner for a button that is doing something. */
export function Busy({ busy, idle, working }: { busy: boolean; idle: ReactNode; working: ReactNode }) {
  return busy ? (
    <span className="inline-flex items-center gap-1.5">
      <Spinner />
      {working}
    </span>
  ) : (
    <>{idle}</>
  );
}
