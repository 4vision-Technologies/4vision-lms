"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSnackbar } from "@/components/ui/snackbar";
import {
  hrefForNotification,
  useNotifications,
} from "@/components/ui/notifications-provider";
import type { AppNotification } from "@/types";

const TYPE_LABEL: Record<string, string> = {
  attendance: "Attendance",
  fee: "Fees",
  task: "Task",
  project: "Project",
  system: "System",
  chat: "Chat",
  report: "Report",
  complain: "Complain",
  survey: "Survey",
  leave: "Leave",
  general: "Support",
};

function timeAgo(iso: string) {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "";
  const diff = Math.max(0, Date.now() - then);
  const min = Math.floor(diff / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function NotificationsBell() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const { notes, unread, markRead, markAllRead } = useNotifications();
  const { show } = useSnackbar();

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function onMarkAll() {
    markAllRead();
    show("Notifications marked as read");
  }

  function openNote(n: AppNotification) {
    markRead(n.id);
    setOpen(false);
    router.push(hrefForNotification(n));
  }

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "relative flex h-10 w-10 items-center justify-center rounded-xl border border-[#E4ECF7] bg-white text-slate-600 shadow-sm shadow-slate-900/[0.03] transition-all duration-200 hover:border-blue-200 hover:bg-blue-50/60 hover:text-blue-700",
          open && "border-blue-200 bg-blue-50/70 text-blue-700"
        )}
        aria-expanded={open}
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
      >
        <Bell className="h-[18px] w-[18px]" strokeWidth={2} />
        {unread > 0 ? (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-white">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="absolute right-0 z-50 mt-2 w-[min(380px,calc(100vw-1.5rem))] origin-top-right overflow-hidden rounded-2xl border border-[#E4ECF7] bg-white shadow-pop animate-pop">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <div className="flex items-center gap-2">
              <p className="text-sm font-bold text-slate-900">Notifications</p>
              {unread > 0 ? (
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 ring-1 ring-inset ring-blue-100">
                  {unread} new
                </span>
              ) : null}
            </div>
            {unread > 0 || notes.length > 0 ? (
              <button
                type="button"
                onClick={onMarkAll}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-blue-600 transition hover:bg-blue-50"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            ) : null}
          </div>
          <div className="max-h-[360px] overflow-y-auto">
            {notes.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <p className="text-sm font-medium text-slate-600">You&apos;re all caught up</p>
                <p className="mt-1 text-xs text-slate-400">New alerts will appear here.</p>
              </div>
            ) : (
              notes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => openNote(n)}
                  className={cn(
                    "flex w-full items-start gap-3 border-b border-slate-50 px-4 py-3 text-left transition hover:bg-blue-50/50",
                    !n.read && "bg-blue-50/30"
                  )}
                >
                  <span
                    className={cn(
                      "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                      n.read ? "bg-slate-200" : "bg-blue-600"
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-slate-900">
                      {n.title}
                    </span>
                    {n.body ? (
                      <span className="mt-0.5 line-clamp-2 block text-xs leading-relaxed text-slate-500">
                        {n.body}
                      </span>
                    ) : null}
                    <span className="mt-1.5 block text-[11px] font-medium text-slate-400">
                      {TYPE_LABEL[n.type] ?? n.type} · {timeAgo(n.createdAt)}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
