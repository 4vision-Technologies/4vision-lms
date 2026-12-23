"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

type Snack = { id: number; message: string; tone?: "success" | "info" | "error" };

type SnackCtx = {
  show: (message: string, tone?: Snack["tone"]) => void;
};

const Ctx = createContext<SnackCtx | null>(null);

export function SnackbarProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Snack[]>([]);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const show = useCallback(
    (message: string, tone: Snack["tone"] = "success") => {
      const id = Date.now() + Math.random();
      setItems((prev) => [...prev.slice(-3), { id, message, tone }]);
      window.setTimeout(() => dismiss(id), 3600);
    },
    [dismiss]
  );

  const value = useMemo(() => ({ show }), [show]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-5 left-1/2 z-[100] flex w-[calc(100vw-2rem)] max-w-[400px] -translate-x-1/2 flex-col gap-2 sm:left-auto sm:right-6 sm:translate-x-0">
        {items.map((item) => {
          const Icon =
            item.tone === "error"
              ? AlertCircle
              : item.tone === "info"
                ? Info
                : CheckCircle2;
          return (
            <div
              key={item.id}
              role="status"
              className={cn(
                "pointer-events-auto flex items-start gap-2.5 rounded-xl border bg-white px-3.5 py-3 text-sm font-medium text-slate-800 shadow-pop animate-pop",
                item.tone === "error" && "border-rose-100",
                item.tone === "info" && "border-sky-100",
                (!item.tone || item.tone === "success") && "border-emerald-100"
              )}
            >
              <Icon
                className={cn(
                  "mt-0.5 h-4 w-4 shrink-0",
                  item.tone === "error" && "text-rose-600",
                  item.tone === "info" && "text-sky-600",
                  (!item.tone || item.tone === "success") && "text-emerald-600"
                )}
                strokeWidth={2.2}
              />
              <span className="min-w-0 flex-1 break-words leading-snug">
                {item.message}
              </span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(item.id)}
                className="-mr-1 rounded-md p-0.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}

export function useSnackbar() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useSnackbar must be used within SnackbarProvider");
  return ctx;
}
