"use client";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

type ThemeChoice = "light" | "system" | "dark";

const OPTIONS: { value: ThemeChoice; label: string; path: string }[] = [
  {
    value: "light",
    label: "Light",
    path: "M12 3v1.5M12 19.5V21M4.22 4.22l1.06 1.06M18.72 18.72l1.06 1.06M3 12h1.5M19.5 12H21M4.22 19.78l1.06-1.06M18.72 5.28l1.06-1.06M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z",
  },
  { value: "system", label: "System", path: "M3 5h18v11H3zM8 20h8M12 16v4" },
  { value: "dark", label: "Dark", path: "M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" },
];

/**
 * Light / System / Dark switch. `labels` shows text next to the icons (sidebars, menus);
 * without it the control is icon-only (headers). Renders a same-size placeholder until
 * mounted, because the saved theme is only known in the browser.
 */
export function ThemeToggle({ labels = false, className = "" }: { labels?: boolean; className?: string }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const current = (mounted ? theme : undefined) as ThemeChoice | undefined;

  return (
    <div
      role="radiogroup"
      aria-label="Colour theme"
      className={`inline-flex items-center rounded-lg border border-zinc-200 bg-zinc-100/70 p-0.5 dark:border-zinc-700 dark:bg-zinc-800/70 ${labels ? "w-full" : ""} ${className}`}
    >
      {OPTIONS.map((o) => {
        const active = current === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={o.label}
            title={o.label}
            disabled={!mounted}
            onClick={() => setTheme(o.value)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition ${labels ? "flex-1" : ""} ${
              active
                ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-950 dark:text-zinc-50"
                : "text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
            }`}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={o.path} />
            </svg>
            {labels && o.label}
          </button>
        );
      })}
    </div>
  );
}
