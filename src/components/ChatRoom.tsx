"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MAX_MESSAGE_LENGTH, channelForRoom, type ChatMessage, type ChatUser } from "@/lib/chat";
import { useIdentity } from "@/lib/identity";
import { getPusherClient } from "@/lib/pusher-client";
import { Avatar } from "./Avatar";

type Member = { id: string; info: { name: string } };
type TimelineItem =
  | { kind: "message"; message: ChatMessage }
  | { kind: "notice"; id: string; text: string };
type Status = "connecting" | "live" | "error";

const TYPING_SEND_INTERVAL = 1500;
const TYPING_DISPLAY_TIMEOUT = 3000;

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

export function ChatRoom({ room }: { room: string }) {
  const router = useRouter();
  const { user, ready } = useIdentity();
  const [status, setStatus] = useState<Status>("connecting");
  const [members, setMembers] = useState<ChatUser[]>([]);
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [typing, setTyping] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [showMembers, setShowMembers] = useState(false);

  const channelRef = useRef<ReturnType<ReturnType<typeof getPusherClient>["subscribe"]> | null>(null);
  const lastTypingSent = useRef(0);
  const typingTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const bottomRef = useRef<HTMLDivElement>(null);

  // No identity yet: send them to the lobby with this room pre-filled.
  useEffect(() => {
    if (ready && !user) router.replace(`/?room=${room}`);
  }, [ready, user, room, router]);

  useEffect(() => {
    if (!user) return;
    const pusher = getPusherClient(user);
    const channelName = channelForRoom(room);
    const channel = pusher.subscribe(channelName);
    channelRef.current = channel;
    setStatus("connecting");
    setTimeline([]);

    const notice = (text: string) =>
      setTimeline((t) => [...t, { kind: "notice", id: crypto.randomUUID(), text }]);
    const toUser = (m: Member): ChatUser => ({ id: m.id, name: m.info.name });
    const clearTyping = (id: string) => {
      clearTimeout(typingTimers.current[id]);
      setTyping((t) => {
        const next = { ...t };
        delete next[id];
        return next;
      });
    };

    // Pusher re-fires subscription_succeeded after every reconnect, so only the
    // first one in this room counts as joining.
    let joined = false;
    channel.bind("pusher:subscription_succeeded", (all: { each: (fn: (m: Member) => void) => void }) => {
      const list: ChatUser[] = [];
      all.each((m) => list.push(toUser(m)));
      setMembers(list);
      setStatus("live");
      notice(joined ? "Reconnected" : `You joined #${room}`);
      joined = true;
    });
    channel.bind("pusher:subscription_error", () => setStatus("error"));
    channel.bind("pusher:member_added", (m: Member) => {
      setMembers((list) => [...list.filter((u) => u.id !== m.id), toUser(m)]);
      notice(`${m.info.name} joined`);
    });
    channel.bind("pusher:member_removed", (m: Member) => {
      setMembers((list) => list.filter((u) => u.id !== m.id));
      clearTyping(m.id);
      notice(`${m.info.name} left`);
    });
    channel.bind("message", (message: ChatMessage) => {
      clearTyping(message.userId);
      setTimeline((t) => [...t, { kind: "message", message }]);
    });
    channel.bind("client-typing", ({ userId, name }: { userId: string; name: string }) => {
      clearTimeout(typingTimers.current[userId]);
      setTyping((t) => ({ ...t, [userId]: name }));
      typingTimers.current[userId] = setTimeout(() => clearTyping(userId), TYPING_DISPLAY_TIMEOUT);
    });

    // Show "Connecting…" while the socket is down; subscription_succeeded flips it back to live.
    const onStateChange = ({ current }: { current: string }) => {
      if (current !== "connected") setStatus("connecting");
    };
    pusher.connection.bind("state_change", onStateChange);

    const timers = typingTimers.current;
    return () => {
      pusher.connection.unbind("state_change", onStateChange);
      channel.unbind_all();
      pusher.unsubscribe(channelName);
      channelRef.current = null;
      Object.values(timers).forEach(clearTimeout);
      setTyping({});
    };
  }, [user, room]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [timeline.length]);

  function announceTyping() {
    const now = Date.now();
    if (!user || !channelRef.current || now - lastTypingSent.current < TYPING_SEND_INTERVAL) return;
    lastTypingSent.current = now;
    try {
      // Requires "client events" to be enabled in the Pusher app settings.
      channelRef.current.trigger("client-typing", { userId: user.id, name: user.name });
    } catch {
      // Typing is best-effort.
    }
  }

  async function send() {
    const text = draft.trim();
    if (!user || !text || sending) return;
    setSending(true);
    setSendError(null);
    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ room, userId: user.id, name: user.name, text }),
      });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error);
      setDraft("");
    } catch (e) {
      setSendError(e instanceof Error && e.message ? e.message : "Message failed to send.");
    } finally {
      setSending(false);
    }
  }

  if (!user) return null;

  const typingNames = Object.entries(typing)
    .filter(([id]) => id !== user.id)
    .map(([, name]) => name);

  return (
    <div className="flex h-dvh bg-zinc-50 dark:bg-zinc-950">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-zinc-200 bg-white/80 px-4 py-3 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/80">
          <Link
            href="/"
            className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            aria-label="Back to rooms"
          >
            ←
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-semibold text-zinc-900 dark:text-zinc-50"># {room}</h1>
            <p className="flex items-center gap-1.5 text-xs text-zinc-500">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  status === "live" ? "bg-emerald-500" : status === "error" ? "bg-rose-500" : "bg-amber-400"
                }`}
              />
              {status === "live" ? `${members.length} online` : status === "error" ? "Couldn't connect" : "Connecting…"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowMembers((v) => !v)}
            className="rounded-md px-2.5 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 lg:hidden dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            People
          </button>
        </header>

        <main className="flex-1 overflow-y-auto px-4 py-4">
          <ol className="mx-auto flex max-w-3xl flex-col gap-1">
            {timeline.map((item, i) => {
              if (item.kind === "notice") {
                return (
                  <li key={item.id} className="my-2 text-center text-xs text-zinc-400">
                    {item.text}
                  </li>
                );
              }
              const m = item.message;
              const mine = m.userId === user.id;
              const prev = timeline[i - 1];
              const grouped = prev?.kind === "message" && prev.message.userId === m.userId;
              return (
                <li key={m.id} className={`flex items-end gap-2 ${mine ? "flex-row-reverse" : ""} ${grouped ? "" : "mt-3"}`}>
                  {!mine && (grouped ? <span className="w-7 shrink-0" /> : <Avatar name={m.name} seed={m.userId} size="sm" />)}
                  <div className={`flex max-w-[75%] flex-col ${mine ? "items-end" : "items-start"}`}>
                    {!grouped && (
                      <span className="mb-1 px-1 text-xs text-zinc-500">
                        {mine ? "You" : m.name} · {timeFormat.format(new Date(m.sentAt))}
                      </span>
                    )}
                    <p
                      className={`whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-[15px] leading-snug ${
                        mine
                          ? "rounded-br-md bg-indigo-600 text-white"
                          : "rounded-bl-md bg-white text-zinc-900 shadow-sm ring-1 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-100 dark:ring-zinc-700"
                      }`}
                    >
                      {m.text}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
          <div ref={bottomRef} />
        </main>

        <footer className="border-t border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mx-auto max-w-3xl">
            <p className="h-5 text-xs text-zinc-500" aria-live="polite">
              {typingNames.length === 1 && `${typingNames[0]} is typing…`}
              {typingNames.length === 2 && `${typingNames[0]} and ${typingNames[1]} are typing…`}
              {typingNames.length > 2 && "Several people are typing…"}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
              className="flex items-end gap-2"
            >
              <textarea
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  announceTyping();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    send();
                  }
                }}
                rows={1}
                maxLength={MAX_MESSAGE_LENGTH}
                placeholder={`Message #${room}`}
                disabled={status !== "live"}
                className="max-h-40 min-h-[42px] flex-1 resize-none rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
              <button
                type="submit"
                disabled={!draft.trim() || sending || status !== "live"}
                className="h-[42px] rounded-xl bg-indigo-600 px-4 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-40"
              >
                Send
              </button>
            </form>
            {sendError && <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">{sendError}</p>}
          </div>
        </footer>
      </div>

      <aside
        className={`${
          showMembers ? "fixed inset-y-0 right-0 z-10 shadow-xl" : "hidden"
        } w-64 shrink-0 border-l border-zinc-200 bg-white p-4 lg:static lg:block lg:shadow-none dark:border-zinc-800 dark:bg-zinc-900`}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Online · {members.length}</h2>
          <button
            type="button"
            onClick={() => setShowMembers(false)}
            className="text-sm text-zinc-500 lg:hidden"
            aria-label="Close people list"
          >
            ✕
          </button>
        </div>
        <ul className="space-y-2">
          {members.map((m) => (
            <li key={m.id} className="flex items-center gap-2.5">
              <Avatar name={m.name} seed={m.id} size="sm" />
              <span className="truncate text-sm text-zinc-800 dark:text-zinc-200">
                {m.name}
                {m.id === user.id && <span className="text-zinc-400"> (you)</span>}
              </span>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
