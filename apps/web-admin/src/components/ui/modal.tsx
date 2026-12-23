"use client";

import { useEffect, type ReactNode } from "react";
import { X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const SIZES = {
  sm: "max-w-md",
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-4xl",
} as const;

/** Shared modal shell: overlay, animated panel, escape/backdrop close, header, scroll body, footer. */
export function Modal({
  open,
  onClose,
  title,
  description,
  icon: Icon,
  tone = "blue",
  footer,
  children,
  size = "md",
  dismissible = true,
  headerClassName,
  bodyClassName,
  footerClassName,
  className,
  labelledBy,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  icon?: LucideIcon;
  tone?: "blue" | "rose" | "emerald" | "amber";
  footer?: ReactNode;
  children?: ReactNode;
  size?: keyof typeof SIZES;
  dismissible?: boolean;
  headerClassName?: string;
  bodyClassName?: string;
  footerClassName?: string;
  className?: string;
  labelledBy?: string;
}) {
  useEffect(() => {
    if (!open || !dismissible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, dismissible, onClose]);

  if (!open) return null;

  const iconTone =
    tone === "rose"
      ? "bg-rose-50 text-rose-600 ring-rose-100"
      : tone === "emerald"
        ? "bg-emerald-50 text-emerald-600 ring-emerald-100"
        : tone === "amber"
          ? "bg-amber-50 text-amber-600 ring-amber-100"
          : "bg-blue-50 text-blue-600 ring-blue-100";

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-sm animate-fade-in sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && dismissible) onClose();
      }}
    >
      <div
        className={cn(
          "flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl border border-[#E4ECF7] bg-white shadow-pop animate-pop",
          SIZES[size],
          className
        )}
      >
        {title ? (
          <div
            className={cn(
              "flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6",
              headerClassName
            )}
          >
            <div className="flex min-w-0 items-start gap-3">
              {Icon ? (
                <span
                  className={cn(
                    "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset",
                    iconTone
                  )}
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
                </span>
              ) : null}
              <div className="min-w-0">
                <h2
                  id={labelledBy}
                  className="text-base font-bold tracking-tight text-slate-900"
                >
                  {title}
                </h2>
                {description ? (
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    {description}
                  </p>
                ) : null}
              </div>
            </div>
            {dismissible ? (
              <button
                type="button"
                aria-label="Close"
                onClick={onClose}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        ) : null}

        <div className={cn("min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6", bodyClassName)}>
          {children}
        </div>

        {footer ? (
          <div
            className={cn(
              "flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-[#FAFCFF] px-5 py-4 sm:px-6",
              footerClassName
            )}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
