"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiError, postJson } from "@/lib/api-client";
import { MAX_MESSAGE_LENGTH, channelForRoom, type ChatMessage, type ChatUser } from "@/lib/chat";
import { signOut } from "@/lib/auth-client";
import type { Profile } from "@/lib/profile-types";
import { disconnectPusher, getPusherClient } from "@/lib/pusher-client";
import { flattenHistory, qk, useRoomHistory, type HistoryData } from "@/lib/queries";
import { rememberRoom } from "@/lib/recent-rooms";
import { Avatar } from "./Avatar";
import { RoleGate } from "./RoleGate";
import { ThemeToggle } from "./ThemeToggle";
import { ChatRoomSkeleton, MemberSkeletons, MessageSkeletons } from "./skeletons";
import { Busy } from "./ui/loading";

type Member = { id: string; info: { name: string; image: string | null } };
/** "pending" = optimistic, waiting for the server; "failed" = can be retried or removed. */
type SendState = { state: "pending" } | { state: "failed"; error: string };
type TimelineItem =
  | { kind: "message"; message: ChatMessage; send?: SendState }
  | { kind: "notice"; id: string; text: string };
type Status = "connecting" | "live" | "error";

const TYPING_SEND_INTERVAL = 1500;
const TYPING_DISPLAY_TIMEOUT = 3000;

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

/** Apply a change to every cached history page for a room. */
function editHistory(data: HistoryData | undefined, fn: (pages: HistoryData["pages"]) => HistoryData["pages"]) {
  return data ? { ...data, pages: fn(data.pages) } : data;
}

/** A chat room, shown to anyone whose profile has chat:read. */
export function ChatRoom({ room, initialProfile }: { room: string; initialProfile: Profile }) {
  return (
    <RoleGate permission="chat:read" initialProfile={initialProfile} next={`/room/${room}`} fallback={<ChatRoomSkeleton />}>
      {(profile) => <ChatRoomView room={room} profile={profile} />}
    </RoleGate>
  );
}

function ChatRoomView({ room, profile }: { room: string; profile: Profile }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  // Identity comes from the Profile (GET /api/me). Effects key off the id, not the object,
  // so a profile refresh doesn't resubscribe to Pusher.
  const userId: string | null = profile.id;
  const user: ChatUser | null = { id: profile.id, name: profile.name, image: profile.image };
  const [status, setStatus] = useState<Status>("connecting");
  const [members, setMembers] = useState<ChatUser[]>([]);
  // Live items since joining: messages from Pusher, optimistic sends, and notices.
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [typing, setTyping] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState("");
  const [showMembers, setShowMembers] = useState(false);

  // Saved history comes from TanStack Query (cached per room, paged with "Load earlier").
  const historyKey = qk.history(room);
  const historyQuery = useRoomHistory(room, !!userId);
  const history = flattenHistory(historyQuery.data);
  const locked = historyQuery.data?.pages[0]?.locked ?? false;
  const historyState = historyQuery.isPending ? "loading" : historyQuery.isError ? "error" : "ready";

  const channelRef = useRef<ReturnType<ReturnType<typeof getPusherClient>["subscribe"]> | null>(null);
  const lastTypingSent = useRef(0);
  const typingTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const membersRef = useRef<ChatUser[]>([]);
  membersRef.current = members;
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (historyQuery.isSuccess) rememberRoom(room);
  }, [historyQuery.isSuccess, room]);

  useEffect(() => {
    if (!userId) return;
    const pusher = getPusherClient(userId);
    const channelName = channelForRoom(room);
    const channel = pusher.subscribe(channelName);
    const key = qk.history(room);
    channelRef.current = channel;
    setStatus("connecting");
    setTimeline([]);

    const notice = (text: string) =>
      setTimeline((t) => [...t, { kind: "notice", id: crypto.randomUUID(), text }]);
    const toUser = (m: Member): ChatUser => ({ id: m.id, name: m.info.name, image: m.info.image ?? null });
    const clearTyping = (id: string) => {
      clearTimeout(typingTimers.current[id]);
      setTyping((t) => {
        const next = { ...t };
        delete next[id];
        return next;
      });
    };
    const setLocked = (locked: boolean) =>
      queryClient.setQueryData<HistoryData>(key, (d) =>
        editHistory(d, (pages) => pages.map((p, i) => (i === 0 ? { ...p, locked } : p))),
      );

    // Pusher re-fires subscription_succeeded after every reconnect, so only the
    // first one in this room counts as joining. On a REconnect we also refetch
    // history to pick up anything sent while the socket was down.
    let joined = false;
    channel.bind("pusher:subscription_succeeded", (all: { each: (fn: (m: Member) => void) => void }) => {
      const list: ChatUser[] = [];
      all.each((m) => list.push(toUser(m)));
      setMembers(list);
      setStatus("live");
      if (joined) queryClient.invalidateQueries({ queryKey: key });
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

    // ---- admin actions (see src/lib/live-events.ts): edit the Query cache directly ----
    channel.bind("message-deleted", ({ id }: { id: string }) => {
      queryClient.setQueryData<HistoryData>(key, (d) =>
        editHistory(d, (pages) => pages.map((p) => ({ ...p, messages: p.messages.filter((m) => m.id !== id) }))),
      );
      setTimeline((t) => t.filter((item) => item.kind !== "message" || item.message.id !== id));
    });
    channel.bind("message-restored", (message: ChatMessage) =>
      queryClient.setQueryData<HistoryData>(key, (d) =>
        editHistory(d, (pages) =>
          pages.some((p) => p.messages.some((m) => m.id === message.id))
            ? pages
            : pages.map((p, i) =>
                i === 0 ? { ...p, messages: [...p.messages, message].sort((a, b) => a.sentAt.localeCompare(b.sentAt)) } : p,
              ),
        ),
      ),
    );
    channel.bind("room-updated", ({ locked }: { locked: boolean }) => {
      setLocked(locked);
      notice(locked ? "An admin locked this room. It's read-only for now." : "An admin unlocked this room.");
    });
    channel.bind("room-cleared", () => {
      queryClient.setQueryData<HistoryData>(key, (d) =>
        editHistory(d, (pages) => [{ ...pages[0], messages: [], hasMore: false }]),
      );
      setTimeline((t) => t.filter((item) => item.kind === "notice"));
      notice("An admin cleared this room's history.");
    });
    channel.bind("user-removed", ({ userId: removedId, reason }: { userId: string; reason: string }) => {
      if (removedId !== userId) return; // someone else; Pusher will send member_removed
      disconnectPusher();
      queryClient.clear(); // drop everything cached for this user
      signOut().finally(() => router.replace(`/login?${reason === "banned" ? "error=banned" : "signedOut=1"}`));
    });

    channel.bind("message", (message: ChatMessage) => {
      clearTyping(message.userId);
      setTimeline((t) => {
        if (t.some((item) => item.kind === "message" && item.message.id === message.id)) return t;
        // Pusher often delivers our own message before the POST response: swap it in for
        // the matching "Sending…" placeholder instead of showing it twice.
        const pending = t.findIndex(
          (item) =>
            item.kind === "message" &&
            item.send?.state === "pending" &&
            item.message.userId === message.userId &&
            item.message.text === message.text,
        );
        if (pending === -1) return [...t, { kind: "message", message }];
        const next = [...t];
        next[pending] = { kind: "message", message };
        return next;
      });
    });
    // Pusher stamps client events on presence channels with the sender's authenticated
    // user_id, so we trust that rather than anything in the payload.
    channel.bind("client-typing", (_data: unknown, metadata?: { user_id?: string }) => {
      const senderId = metadata?.user_id;
      const name = membersRef.current.find((m) => m.id === senderId)?.name;
      if (!senderId || !name) return;
      clearTimeout(typingTimers.current[senderId]);
      setTyping((t) => ({ ...t, [senderId]: name }));
      typingTimers.current[senderId] = setTimeout(() => clearTyping(senderId), TYPING_DISPLAY_TIMEOUT);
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
  }, [userId, room, router, queryClient]);

  // Stick to the bottom for new live items and once history first arrives,
  // but not when older pages are prepended.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [timeline.length, historyState]);

  // Optimistic send: the bubble appears immediately as "Sending…", then is swapped for
  // the server's copy (or marked failed with Retry / Remove).
  const sendMessage = useMutation({
    mutationFn: ({ text }: { text: string; tempId: string }) =>
      postJson<ChatMessage>("/api/messages", { room, text }),
    onMutate: ({ text, tempId }) => {
      if (!user) return;
      const optimistic: ChatMessage = { id: tempId, userId: user.id, name: user.name, image: user.image, text, sentAt: new Date().toISOString() };
      setTimeline((t) => [
        ...t.filter((item) => item.kind !== "message" || item.message.id !== tempId),
        { kind: "message", message: optimistic, send: { state: "pending" } },
      ]);
    },
    onSuccess: (saved, { tempId }) =>
      setTimeline((t) => {
        const already = t.some((item) => item.kind === "message" && item.message.id === saved.id);
        return already
          ? t.filter((item) => item.kind !== "message" || item.message.id !== tempId) // Pusher beat us
          : t.map((item) => (item.kind === "message" && item.message.id === tempId ? { kind: "message", message: saved } : item));
      }),
    onError: (error, { tempId }) => {
      const message = error instanceof ApiError ? error.message : "Message failed to send.";
      setTimeline((t) =>
        t.map((item) =>
          item.kind === "message" && item.message.id === tempId ? { ...item, send: { state: "failed", error: message } } : item,
        ),
      );
      if (error instanceof ApiError && error.status === 423) {
        queryClient.invalidateQueries({ queryKey: historyKey }); // pick up the lock state
      }
    },
  });

  function announceTyping() {
    const now = Date.now();
    if (!user || !channelRef.current || now - lastTypingSent.current < TYPING_SEND_INTERVAL) return;
    lastTypingSent.current = now;
    try {
      // Requires "client events" to be enabled in the Pusher app settings.
      channelRef.current.trigger("client-typing", {});
    } catch {
      // Typing is best-effort.
    }
  }

  function send() {
    const text = draft.trim();
    if (!user || !text) return;
    setDraft("");
    sendMessage.mutate({ text, tempId: `temp-${crypto.randomUUID()}` });
  }

  function retry(item: Extract<TimelineItem, { kind: "message" }>) {
    sendMessage.mutate({ text: item.message.text, tempId: item.message.id });
  }

  function discard(id: string) {
    setTimeline((t) => t.filter((item) => item.kind !== "message" || item.message.id !== id));
  }

  if (!user) return null;

  const historyIds = new Set(history.map((m) => m.id));
  const items: TimelineItem[] = [
    ...history.map((message) => ({ kind: "message" as const, message })),
    ...timeline.filter((item) => item.kind === "notice" || !historyIds.has(item.message.id)),
  ];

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
              {locked && (
                <span className="ml-1 rounded-full bg-amber-100 px-1.5 py-px text-[10px] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                  🔒 Locked
                </span>
              )}
            </p>
          </div>
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setShowMembers((v) => !v)}
            className="rounded-md px-2.5 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 lg:hidden dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            People
          </button>
        </header>

        <main className="flex-1 overflow-y-auto px-4 py-4">
          <div className="mx-auto mb-2 max-w-3xl text-center text-xs text-zinc-400">
            {historyState === "error" && "Couldn't load earlier messages."}
            {historyState === "error" && (
              <button type="button" onClick={() => historyQuery.refetch()} className="ml-1 underline">
                Retry
              </button>
            )}
            {historyState === "ready" && historyQuery.hasNextPage && (
              <button
                type="button"
                onClick={() => historyQuery.fetchNextPage()}
                disabled={historyQuery.isFetchingNextPage}
                className="rounded-full border border-zinc-200 px-3 py-1 text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <Busy busy={historyQuery.isFetchingNextPage} idle="Load earlier messages" working="Loading earlier…" />
              </button>
            )}
          </div>
          {historyState === "loading" && (
            <div role="status" aria-live="polite" className="mb-4">
              <span className="sr-only">Loading messages</span>
              <MessageSkeletons count={5} />
            </div>
          )}
          {historyState === "ready" && !items.some((i) => i.kind === "message") && (
            <div className="mx-auto mb-6 mt-10 max-w-sm text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-xl dark:bg-indigo-500/10">👋</div>
              <p className="font-medium text-zinc-900 dark:text-zinc-100">No messages in #{room} yet</p>
              <p className="mt-1 text-sm text-zinc-500">{locked ? "This room is locked, so nobody can post right now." : "Say hello to get the conversation started."}</p>
            </div>
          )}
          <ol className="mx-auto flex max-w-3xl flex-col gap-1">
            {items.map((item, i) => {
              if (item.kind === "notice") {
                return (
                  <li key={item.id} className="my-2 text-center text-xs text-zinc-400">
                    {item.text}
                  </li>
                );
              }
              const m = item.message;
              const mine = m.userId === user.id;
              const prev = items[i - 1];
              const grouped = prev?.kind === "message" && prev.message.userId === m.userId;
              return (
                <li key={m.id} className={`flex items-end gap-2 ${mine ? "flex-row-reverse" : ""} ${grouped ? "" : "mt-3"}`}>
                  {!mine && (grouped ? <span className="w-7 shrink-0" /> : <Avatar name={m.name} seed={m.userId} image={m.image} size="sm" />)}
                  <div className={`flex max-w-[75%] flex-col ${mine ? "items-end" : "items-start"}`}>
                    {!grouped && (
                      <span className="mb-1 px-1 text-xs text-zinc-500">
                        {mine ? "You" : m.name} · {timeFormat.format(new Date(m.sentAt))}
                      </span>
                    )}
                    <p
                      className={`whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-[15px] leading-snug transition-opacity ${
                        mine
                          ? "rounded-br-md bg-indigo-600 text-white"
                          : "rounded-bl-md bg-white text-zinc-900 shadow-sm ring-1 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-100 dark:ring-zinc-700"
                      } ${item.send?.state === "pending" ? "opacity-60" : ""} ${item.send?.state === "failed" ? "ring-2 ring-rose-500" : ""}`}
                    >
                      {m.text}
                    </p>
                    {item.send?.state === "pending" && <span className="mt-0.5 px-1 text-[11px] text-zinc-400">Sending…</span>}
                    {item.send?.state === "failed" && (
                      <span className="mt-0.5 flex flex-wrap items-center justify-end gap-2 px-1 text-[11px] text-rose-600 dark:text-rose-400">
                        {item.send.error}
                        <button type="button" onClick={() => retry(item)} className="font-medium underline">Retry</button>
                        <button type="button" onClick={() => discard(m.id)} className="text-zinc-500 underline">Remove</button>
                      </span>
                    )}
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
                placeholder={locked ? "This room is locked by an admin" : status === "live" ? `Message #${room}` : status === "error" ? "Couldn't connect to the room" : "Connecting…"}
                disabled={status !== "live" || locked}
                className="max-h-40 min-h-[42px] flex-1 resize-none rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
              <button
                type="submit"
                disabled={!draft.trim() || status !== "live" || locked}
                className="h-[42px] rounded-xl bg-indigo-600 px-4 text-sm font-medium text-white transition hover:bg-indigo-500 disabled:opacity-40"
              >
                Send
              </button>
            </form>
          </div>
        </footer>
      </div>

      <aside
        className={`${
          showMembers ? "fixed inset-y-0 right-0 z-10 shadow-xl" : "hidden"
        } w-64 shrink-0 border-l border-zinc-200 bg-white p-4 lg:static lg:block lg:shadow-none dark:border-zinc-800 dark:bg-zinc-900`}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{status === "live" ? `Online · ${members.length}` : "Online"}</h2>
          <button
            type="button"
            onClick={() => setShowMembers(false)}
            className="text-sm text-zinc-500 lg:hidden"
            aria-label="Close people list"
          >
            ✕
          </button>
        </div>
        {status !== "live" && members.length === 0 && <MemberSkeletons count={3} />}
        <ul className="space-y-2">
          {members.map((m) => (
            <li key={m.id} className="flex items-center gap-2.5">
              <Avatar name={m.name} seed={m.id} image={m.image} size="sm" />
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
