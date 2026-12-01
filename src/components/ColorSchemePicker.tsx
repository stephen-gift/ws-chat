"use client";

import { useEffect, useState } from "react";

/**
 * Colour schemes defined in globals.css as `.theme-<id>` (Emerald is the :root default).
 * Light/dark stays with next-themes; the scheme is a separate class on <html>, because
 * next-themes holds a single theme value and ignores nested providers.
 */
export const COLOR_SCHEMES = [
  { id: "emerald", name: "Emerald Sky", color: "oklch(0.65 0.18 160)" },
  { id: "ocean", name: "Ocean Slate", color: "oklch(0.51 0.14 230)" },
  { id: "rose", name: "Indigo Rose", color: "oklch(0.58 0.22 330)" },
  { id: "crimson", name: "Crimson Slate", color: "oklch(0.55 0.22 25)" },
  { id: "amber", name: "Forest Amber", color: "oklch(0.35 0.08 130)" },
  { id: "gold", name: "Royal Gold", color: "oklch(0.75 0.15 75)" },
  { id: "teal", name: "Teal Coral", color: "oklch(0.60 0.14 190)" },
  { id: "purple", name: "Purple Hue", color: "oklch(0.50 0.18 280)" },
  { id: "steel", name: "Steel Amethyst", color: "oklch(0.45 0.08 260)" },
  { id: "sunset", name: "Sunset Slate", color: "oklch(0.65 0.20 45)" },
] as const;

export type ColorScheme = (typeof COLOR_SCHEMES)[number]["id"];
const DEFAULT_SCHEME: ColorScheme = "emerald";
const STORAGE_KEY = "ws-chat:scheme";

/** Runs in <head> before first paint so the saved scheme applies without a flash. */
export const colorSchemeInitScript = `try{var s=localStorage.getItem("${STORAGE_KEY}");if(s)document.documentElement.classList.add("theme-"+s)}catch(e){}`;

function isScheme(value: unknown): value is ColorScheme {
  return COLOR_SCHEMES.some((s) => s.id === value);
}

function applyScheme(scheme: ColorScheme) {
  const root = document.documentElement;
  root.classList.remove(...COLOR_SCHEMES.map((s) => `theme-${s.id}`));
  root.classList.add(`theme-${scheme}`);
}

export function ColorSchemePicker({ className = "" }: { className?: string }) {
  const [scheme, setScheme] = useState<ColorScheme | null>(null);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(STORAGE_KEY);
    } catch {}
    setScheme(isScheme(saved) ? saved : DEFAULT_SCHEME);
  }, []);

  function choose(next: ColorScheme) {
    setScheme(next);
    applyScheme(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
  }

  return (
    <div role="radiogroup" aria-label="Colour scheme" className={`grid grid-cols-5 gap-2 ${className}`}>
      {COLOR_SCHEMES.map((s) => {
        const active = scheme === s.id;
        return (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={s.name}
            title={s.name}
            disabled={scheme === null}
            onClick={() => choose(s.id)}
            className={`flex h-8 w-8 items-center justify-center rounded-full border-2 transition ${
              active ? "scale-110 border-primary" : "border-transparent hover:scale-105"
            }`}
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full shadow-inner" style={{ backgroundColor: s.color }}>
              {active && (
                <svg viewBox="0 0 24 24" className="h-3 w-3 text-white" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 12l5 5 9-10" />
                </svg>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
