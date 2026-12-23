"use client";

import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Inbox,
  type LucideIcon,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Pill-style filter tabs used above tables (e.g. All / Published / Draft). */
export function FilterPills({
  options,
  value,
  onChange,
  className,
}: {
  options: { id: string; label: string; count?: number }[];
  value: string;
  onChange: (id: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={cn("pill-tab", active ? "pill-tab-active" : "pill-tab-idle")}
          >
            {opt.label}
            {typeof opt.count === "number" ? (
              <span
                className={cn(
                  "num rounded-full px-1.5 text-[11px] font-bold",
                  active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"
                )}
              >
                {opt.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Sortable <th> for data tables. Place directly inside <tr> of <thead>. */
export function SortHeader({
  label,
  active = false,
  dir = "asc",
  onSort,
  className,
}: {
  label: string;
  active?: boolean;
  dir?: "asc" | "desc";
  onSort: () => void;
  className?: string;
}) {
  return (
    <th className={cn("px-5 py-3", className)}>
      <button
        type="button"
        onClick={onSort}
        className={cn(
          "group inline-flex items-center gap-1 rounded-md text-left uppercase tracking-[0.06em] transition-colors hover:text-blue-700",
          active && "text-blue-700"
        )}
      >
        {label}
        {active ? (
          dir === "asc" ? (
            <ArrowUp className="h-3 w-3" strokeWidth={2.5} />
          ) : (
            <ArrowDown className="h-3 w-3" strokeWidth={2.5} />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 text-slate-300 transition group-hover:text-blue-500" />
        )}
      </button>
    </th>
  );
}

/** Table empty state row. */
export function TableEmptyRow({
  colSpan,
  title,
  description,
  icon: Icon = Inbox,
}: {
  colSpan: number;
  title: string;
  description?: string;
  icon?: LucideIcon;
}) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-5 py-12 text-center">
        <div className="mx-auto flex max-w-xs flex-col items-center gap-2">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-50 text-blue-500">
            <Icon className="h-5 w-5" strokeWidth={1.8} />
          </span>
          <p className="text-sm font-semibold text-slate-700">{title}</p>
          {description ? (
            <p className="text-xs text-slate-400">{description}</p>
          ) : null}
        </div>
      </td>
    </tr>
  );
}

/** Skeleton rows for tables while loading. */
export function TableSkeletonRows({
  rows = 5,
  cols = 5,
}: {
  rows?: number;
  cols?: number;
}) {
  return (
    <>
      {Array.from({ length: rows }).map((_, r) => (
        <tr key={`sk-${r}`} className="border-t border-[#EEF3FA]">
          {Array.from({ length: cols }).map((__, c) => (
            <td key={c} className="px-5 py-4">
              <Skeleton
                className={cn("h-3.5", c === 0 ? "w-36" : c === cols - 1 ? "w-16" : "w-24")}
              />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

/** Client-side pagination footer for tables. */
export function PaginationBar({
  page,
  pageCount,
  total,
  pageSize,
  onPageChange,
  className,
}: {
  page: number;
  pageCount: number;
  total: number;
  pageSize: number;
  onPageChange: (next: number) => void;
  className?: string;
}) {
  if (total === 0) return null;
  const safePage = Math.min(Math.max(1, page), Math.max(1, pageCount));
  const from = (safePage - 1) * pageSize + 1;
  const to = Math.min(total, safePage * pageSize);
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 border-t border-[#EEF3FA] px-5 py-3.5",
        className
      )}
    >
      <p className="text-xs font-medium text-slate-500">
        Showing <span className="num font-bold text-slate-800">{from}–{to}</span> of{" "}
        <span className="num font-bold text-slate-800">{total}</span>
      </p>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          disabled={safePage <= 1}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4ECF7] bg-white px-2.5 text-xs font-semibold text-slate-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 disabled:pointer-events-none disabled:opacity-40"
          aria-label="Previous page"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Prev
        </button>
        <span className="num rounded-lg bg-[#F4F8FE] px-2.5 py-1.5 text-xs font-bold text-slate-700">
          {safePage} / {Math.max(1, pageCount)}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(Math.min(pageCount, safePage + 1))}
          disabled={safePage >= pageCount}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4ECF7] bg-white px-2.5 text-xs font-semibold text-slate-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 disabled:pointer-events-none disabled:opacity-40"
          aria-label="Next page"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
