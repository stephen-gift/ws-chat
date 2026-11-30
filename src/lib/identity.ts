"use client";

import { useCallback, useEffect, useState } from "react";
import { cleanName, type ChatUser } from "./chat";

const STORAGE_KEY = "ws-chat:identity";

function read(): ChatUser | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ChatUser>;
    const name = cleanName(parsed.name);
    return parsed.id && name ? { id: parsed.id, name } : null;
  } catch {
    return null;
  }
}

/** A lightweight, per-browser identity: a random id plus the display name the user picked. */
export function useIdentity() {
  const [user, setUser] = useState<ChatUser | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setUser(read());
    setReady(true);
  }, []);

  const saveName = useCallback((rawName: string): ChatUser | null => {
    const name = cleanName(rawName);
    if (!name) return null;
    const next: ChatUser = { id: read()?.id ?? crypto.randomUUID(), name };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage can be unavailable (private mode); the identity still works for this tab.
    }
    setUser(next);
    return next;
  }, []);

  return { user, ready, saveName };
}
