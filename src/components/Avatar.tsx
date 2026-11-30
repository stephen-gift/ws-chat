"use client";

import Image from "next/image";
import { useState } from "react";

const COLORS = [
  "bg-rose-500",
  "bg-amber-500",
  "bg-emerald-500",
  "bg-sky-500",
  "bg-violet-500",
  "bg-fuchsia-500",
  "bg-teal-500",
  "bg-orange-500",
];

function colorFor(seed: string) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return COLORS[Math.abs(hash) % COLORS.length];
}

/** Google profile photo when there is one, otherwise coloured initials. */
export function Avatar({
  name,
  seed,
  image,
  size = "md",
}: {
  name: string;
  seed: string;
  image?: string | null;
  size?: "sm" | "md";
}) {
  const [broken, setBroken] = useState(false);
  const px = size === "sm" ? 28 : 36;
  const dims = size === "sm" ? "h-7 w-7 text-[11px]" : "h-9 w-9 text-xs";

  if (image && !broken) {
    return (
      <Image
        src={image}
        alt=""
        width={px}
        height={px}
        unoptimized
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className={`${dims} shrink-0 rounded-full object-cover`}
      />
    );
  }

  const initials = name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      aria-hidden
      className={`${dims} ${colorFor(seed)} inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white`}
    >
      {initials}
    </span>
  );
}
