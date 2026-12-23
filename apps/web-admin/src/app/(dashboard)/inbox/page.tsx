"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Image as ImageIcon, MessageSquare, Send, Smile, ImagePlus } from "lucide-react";
import { api } from "@/lib/api";
import { useChatInbox } from "@/components/ui/chat-inbox-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { PageHeader, PageMetaPill } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { compressImageFile } from "@/lib/compress-image";
import {
  emitChatTyping,
  joinChatThread,
  leaveChatThread,
} from "@/lib/realtime";
import { cn } from "@/lib/utils";
import { SearchParamsBoundary } from "@/components/ui/search-params-boundary";

type Message = {
  id: string;
  senderName: string;
  senderRole: string;
  text: string;
  imageData?: string | null;
  imageName?: string | null;
  sentAt: string;
};

type Thread = {
  id: string;
  userId?: string;
  userName: string;
  userRole: string;
  lastMessage?: string | null;
  unreadByAdmin: number;
  updatedAt: string;
  messages?: Message[];
};

const EMOJIS = [
  "😀", "😁", "😂", "😊", "😍", "🤝", "👍", "👏",
  "🔥", "🎉", "✅", "📌", "📷", "🙏", "💯", "😎",
];


function messagesFingerprint(msgs?: Message[]) {
  return (msgs || [])
    .map(
      (m) =>
        `${m.id}:${m.imageData ? "1" : "0"}:${(m.text || "").length}`
    )
    .join("|");
}

function isPhotoOnlyText(text?: string | null) {
  const t = (text || "").trim();
  return !t || t === "📷 Photo" || t === "Photo";
}

function formatTime(raw?: string) {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 16);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function InboxPageInner() {
  const searchParams = useSearchParams();
  const userIdParam = searchParams.get("userId")?.trim() || "";
  const { refresh } = useChatInbox();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [active, setActive] = useState<Thread | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [previewSrc, setPreviewSrc] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const sendingRef = useRef(false);
  const openedUserRef = useRef<string | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const joinedThreadRef = useRef<string | null>(null);

  const scrollMessagesToEnd = useCallback(() => {
    const el = messagesRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, []);

  const loadList = useCallback(async () => {
    try {
      const rows = await api<Thread[]>("/support/chats");
      setThreads(rows);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load chats");
    } finally {
      setListLoading(false);
    }
  }, []);

  const openThread = useCallback(
    async (id: string) => {
      if (joinedThreadRef.current && joinedThreadRef.current !== id) {
        leaveChatThread(joinedThreadRef.current);
        emitChatTyping({
          threadId: joinedThreadRef.current,
          typing: false,
          userId: active?.userId,
        });
      }
      setSelectedId(id);
      setShowEmoji(false);
      try {
        await api(`/support/chats/${id}/read`, { method: "POST" });
        const full = await api<Thread>(`/support/chats/${id}`);
        setActive(full);
        joinChatThread(id);
        joinedThreadRef.current = id;
        await loadList();
        await refresh();
        requestAnimationFrame(() => scrollMessagesToEnd());
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to open chat");
      }
    },
    [active?.userId, loadList, refresh, scrollMessagesToEnd]
  );

  useEffect(() => {
    return () => {
      if (joinedThreadRef.current) {
        leaveChatThread(joinedThreadRef.current);
        emitChatTyping({
          threadId: joinedThreadRef.current,
          typing: false,
          userId: active?.userId,
        });
      }
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onComposerChange(value: string) {
    setText(value);
    if (!selectedId) return;
    emitChatTyping({
      threadId: selectedId,
      userId: active?.userId,
      typing: true,
    });
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      emitChatTyping({
        threadId: selectedId,
        userId: active?.userId,
        typing: false,
      });
    }, 1400);
  }

  useEffect(() => {
    void loadList();
    const id = window.setInterval(() => void loadList(), 8000);
    return () => window.clearInterval(id);
  }, [loadList]);

  // Deep-link from Students / Users / Interns: open or create chat with user.
  useEffect(() => {
    if (!userIdParam) return;
    if (openedUserRef.current === userIdParam) return;
    openedUserRef.current = userIdParam;
    void (async () => {
      try {
        const thread = await api<Thread & { id: string }>("/support/chats/open", {
          method: "POST",
          body: JSON.stringify({ userId: userIdParam }),
        });
        await loadList();
        await openThread(thread.id);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not open chat");
      }
    })();
  }, [userIdParam, loadList, openThread]);

  useEffect(() => {
    if (!selectedId) return;
    const id = window.setInterval(() => {
      if (sendingRef.current) return;
      void (async () => {
        try {
          const full = await api<Thread>(`/support/chats/${selectedId}`);
          setActive((prev) => {
            if (
              prev &&
              messagesFingerprint(prev.messages) ===
                messagesFingerprint(full.messages)
            ) {
              return prev;
            }
            return full;
          });
        } catch {
          /* ignore */
        }
      })();
    }, 4000);
    return () => window.clearInterval(id);
  }, [selectedId]);

  useEffect(() => {
    scrollMessagesToEnd();
  }, [active?.messages?.length, scrollMessagesToEnd]);

  const unreadTotal = threads.reduce((sum, t) => sum + (t.unreadByAdmin || 0), 0);

  async function sendPayload(payload: {
    text?: string;
    imageData?: string;
    imageName?: string;
  }) {
    if (!selectedId || sending) return;
    setSending(true);
    sendingRef.current = true;
    setShowEmoji(false);

    const optimisticId = `local-${Date.now()}`;
    const optimistic: Message = {
      id: optimisticId,
      senderName: "Admin",
      senderRole: "ADMIN",
      text: payload.text || (payload.imageData ? "📷 Photo" : ""),
      imageData: payload.imageData,
      imageName: payload.imageName,
      sentAt: new Date().toISOString(),
    };
    setActive((prev) =>
      prev
        ? { ...prev, messages: [...(prev.messages || []), optimistic] }
        : prev
    );

    try {
      const full = await api<Thread>(`/support/chats/${selectedId}/messages`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setActive(full);
      setText("");
      await loadList();
      await refresh();
    } catch (err) {
      setActive((prev) =>
        prev
          ? {
              ...prev,
              messages: (prev.messages || []).filter(
                (m) => m.id !== optimisticId
              ),
            }
          : prev
      );
      setError(err instanceof Error ? err.message : "Send failed");
    } finally {
      setSending(false);
      sendingRef.current = false;
    }
  }

  async function onSend(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    await sendPayload({ text: text.trim() });
  }

  async function onPickImage(file: File | null) {
    if (!file || !selectedId) return;
    if (!file.type.startsWith("image/")) {
      setError("Only images are supported");
      return;
    }
    try {
      const { dataUrl, name } = await compressImageFile(file);
      await sendPayload({
        text: text.trim() || undefined,
        imageData: dataUrl,
        imageName: name,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Image upload failed");
    }
  }

  return (
    <>
      <PageHeader
        icon={MessageSquare}
        title="Chat Inbox"
        description="Reply to students and staff in real time. Photos open full size."
        meta={
          <>
            <PageMetaPill label="Chats" value={threads.length} />
            {unreadTotal > 0 ? (
              <PageMetaPill label="Unread" value={unreadTotal} />
            ) : null}
          </>
        }
      />
      {/* Fixed WhatsApp-style pane — only thread list + messages scroll */}
      <div
        className="grid min-h-[520px] gap-3 lg:grid-cols-[300px_minmax(0,1fr)]"
        style={{ height: "calc(100vh - 12.75rem)" }}
      >
        <div className="glass-card flex min-h-0 flex-col overflow-hidden">
          <div className="shrink-0 border-b border-[#E4ECF7] px-4 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Conversations</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Tap a chat. Photos open full size.
            </p>
            {error ? (
              <p className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs text-rose-600">
                {error}
              </p>
            ) : null}
          </div>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
            {listLoading && threads.length === 0
              ? Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3 px-3 py-3">
                    <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3.5 w-2/3" />
                      <Skeleton className="h-3 w-full" />
                    </div>
                  </div>
                ))
              : null}
            {threads.map((t) => {
              const activeRow = selectedId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => void openThread(t.id)}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-xl px-3 py-3 text-left transition",
                    activeRow
                      ? "bg-[#2563EB] text-white shadow-sm shadow-blue-600/25"
                      : "hover:bg-[#F4F8FE]"
                  )}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {t.userName}
                      <span
                        className={cn(
                          "ml-1 font-normal",
                          activeRow ? "text-blue-100" : "text-slate-400"
                        )}
                      >
                        , {t.userRole}
                      </span>
                    </p>
                    <p
                      className={cn(
                        "truncate text-xs",
                        activeRow ? "text-blue-100" : "text-slate-500"
                      )}
                    >
                      {t.lastMessage || "No messages yet"}
                    </p>
                  </div>
                  {t.unreadByAdmin > 0 ? (
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold",
                        activeRow
                          ? "bg-white text-blue-700"
                          : "bg-blue-600 text-white"
                      )}
                    >
                      {t.unreadByAdmin}
                    </span>
                  ) : null}
                </button>
              );
            })}
            {!listLoading && threads.length === 0 && !error ? (
              <div className="flex flex-col items-center gap-2 px-3 py-10 text-center">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F4F8FE] text-slate-400">
                  <MessageSquare className="h-4 w-4" />
                </span>
                <p className="text-sm font-medium text-slate-600">No chats yet</p>
                <p className="text-xs text-slate-500">
                  New student messages will appear here.
                </p>
              </div>
            ) : null}
          </div>
        </div>

        <div className="glass-card flex min-h-0 flex-col overflow-hidden">
          {!active ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F4F8FE] text-slate-400">
                <MessageSquare className="h-5 w-5" />
              </span>
              <p className="text-sm font-semibold text-slate-900">
                Select a conversation
              </p>
              <p className="max-w-xs text-xs text-slate-500">
                Pick a chat from the list to read messages and reply as admin.
              </p>
            </div>
          ) : (
            <>
              <div className="shrink-0 border-b border-[#E4ECF7] px-4 py-3">
                <p className="text-sm font-semibold text-slate-900">
                  {active.userName}, {active.userRole}
                </p>
                <p className="text-xs text-slate-500">
                  Fee screenshots and photos. Click image to enlarge.
                </p>
              </div>

              <div
                ref={messagesRef}
                className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-[#F8FBFF] px-4 py-4"
              >
                {(active.messages || []).map((m) => {
                  const mine = m.senderRole === "ADMIN";
                  const showText = !isPhotoOnlyText(m.text) || !m.imageData;
                  return (
                    <div
                      key={m.id}
                      className={cn(
                        "flex",
                        mine ? "justify-end" : "justify-start"
                      )}
                    >
                      <div
                        className={cn(
                          "max-w-[min(85%,28rem)] rounded-2xl px-3 py-2 text-sm shadow-sm",
                          mine
                            ? "rounded-br-md bg-[#2563EB] text-white"
                            : "rounded-bl-md border border-[#E4ECF7] bg-white text-slate-800"
                        )}
                      >
                        <p
                          className={cn(
                            "mb-1 flex items-center justify-between gap-3 text-[11px]",
                            mine ? "text-blue-100" : "text-slate-400"
                          )}
                        >
                          <span>{m.senderName}</span>
                          <span>{formatTime(m.sentAt)}</span>
                        </p>
                        {m.imageData ? (
                          <button
                            type="button"
                            className="mb-1 block w-full text-left focus:outline-none focus:ring-2 focus:ring-blue-400"
                            onClick={() => setPreviewSrc(m.imageData || null)}
                            title="Open full size"
                          >
                            <span
                              className={cn(
                                "flex max-h-64 items-center justify-center overflow-hidden rounded-xl",
                                mine ? "bg-black/20" : "bg-slate-100"
                              )}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                key={`img-${m.id}`}
                                src={m.imageData}
                                alt={m.imageName || "Photo"}
                                className="max-h-64 max-w-full cursor-zoom-in object-contain"
                                loading="eager"
                              />
                            </span>
                            <span
                              className={cn(
                                "mt-1 block text-center text-[11px]",
                                mine ? "text-blue-100" : "text-slate-400"
                              )}
                            >
                              Tap to view full screenshot
                            </span>
                          </button>
                        ) : null}
                        {showText && m.text ? (
                          <p className="whitespace-pre-wrap leading-relaxed">
                            {m.text}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
                {(active.messages || []).length === 0 ? (
                  <p className="py-10 text-center text-sm text-slate-500">
                    No messages in this conversation yet.
                  </p>
                ) : null}
              </div>

              {showEmoji ? (
                <div className="flex shrink-0 flex-wrap gap-1 border-t border-[#E4ECF7] bg-white px-3 py-2">
                  {EMOJIS.map((e) => (
                    <button
                      key={e}
                      type="button"
                      className="rounded-lg px-2 py-1 text-lg hover:bg-slate-100"
                      onClick={() => setText((t) => t + e)}
                    >
                      {e}
                    </button>
                  ))}
                </div>
              ) : null}

              <form
                onSubmit={onSend}
                className="flex shrink-0 items-center gap-2 border-t border-[#E4ECF7] bg-white p-3"
              >
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    e.target.value = "";
                    void onPickImage(f);
                  }}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  disabled={sending}
                  aria-label="Insert emoji"
                  title="Emoji"
                  onClick={() => setShowEmoji((v) => !v)}
                >
                  <Smile className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  disabled={sending}
                  aria-label="Attach image"
                  title="Attach image"
                  onClick={() => fileRef.current?.click()}
                >
                  <ImagePlus className="h-4 w-4" />
                </Button>
                <Input
                  value={text}
                  onChange={(e) => onComposerChange(e.target.value)}
                  placeholder="Reply as admin…"
                  className="h-10"
                />
                <Button type="submit" disabled={sending || !text.trim()}>
                  <Send className="mr-1.5 h-3.5 w-3.5" />
                  {sending ? "…" : "Send"}
                </Button>
              </form>
            </>
          )}
        </div>
      </div>

      <Modal
        open={Boolean(previewSrc)}
        onClose={() => setPreviewSrc(null)}
        title="Screenshot / photo"
        description="Full-size attachment from this conversation"
        icon={ImageIcon}
        tone="blue"
        size="xl"
        bodyClassName="bg-[#F8FBFF]"
        footer={
          <div className="flex w-full items-center justify-end gap-2">
            {previewSrc ? (
              <a
                href={previewSrc}
                download="chat-photo.jpg"
                className="inline-flex h-10 items-center rounded-xl border border-[#DCE6F5] bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-blue-200 hover:bg-blue-50/60 hover:text-blue-700"
              >
                Download
              </a>
            ) : null}
            <Button type="button" onClick={() => setPreviewSrc(null)}>
              Close
            </Button>
          </div>
        }
      >
        {previewSrc ? (
          <div className="flex items-center justify-center overflow-auto">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewSrc}
              alt="Full size"
              className="mx-auto max-h-[70vh] w-auto max-w-full object-contain"
            />
          </div>
        ) : null}
      </Modal>
    </>
  );
}

export default function InboxPage() {
  return (
    <SearchParamsBoundary>
      <InboxPageInner />
    </SearchParamsBoundary>
  );
}
