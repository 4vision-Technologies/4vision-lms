import Link from "next/link";
import { type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type StatTone =
  | "blue"
  | "emerald"
  | "amber"
  | "violet"
  | "sky"
  | "rose"
  | "slate";

const TONES: Record<
  StatTone,
  { tile: string; value: string; glow: string }
> = {
  blue: {
    tile: "bg-blue-50 text-blue-600 ring-blue-100",
    value: "text-slate-900",
    glow: "from-blue-500/[0.06]",
  },
  emerald: {
    tile: "bg-emerald-50 text-emerald-600 ring-emerald-100",
    value: "text-slate-900",
    glow: "from-emerald-500/[0.06]",
  },
  amber: {
    tile: "bg-amber-50 text-amber-600 ring-amber-100",
    value: "text-slate-900",
    glow: "from-amber-500/[0.06]",
  },
  violet: {
    tile: "bg-violet-50 text-violet-600 ring-violet-100",
    value: "text-slate-900",
    glow: "from-violet-500/[0.06]",
  },
  sky: {
    tile: "bg-sky-50 text-sky-600 ring-sky-100",
    value: "text-slate-900",
    glow: "from-sky-500/[0.06]",
  },
  rose: {
    tile: "bg-rose-50 text-rose-600 ring-rose-100",
    value: "text-slate-900",
    glow: "from-rose-500/[0.06]",
  },
  slate: {
    tile: "bg-slate-100 text-slate-600 ring-slate-200",
    value: "text-slate-900",
    glow: "from-slate-500/[0.05]",
  },
};

/** Reusable KPI statistic card used across dashboard and modules. */
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "blue",
  href,
  className,
  loading = false,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: LucideIcon;
  tone?: StatTone;
  href?: string;
  className?: string;
  loading?: boolean;
}) {
  const t = TONES[tone];
  const body = (
    <div
      className={cn(
        "glass-card glass-card-interactive relative h-full overflow-hidden p-4 sm:p-5",
        className
      )}
    >
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b to-transparent",
          t.glow
        )}
        aria-hidden
      />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-bold uppercase tracking-[0.07em] text-slate-400">
            {label}
          </p>
          {loading ? (
            <div className="mt-2 h-8 w-24 animate-pulse rounded-lg bg-slate-100" />
          ) : (
            <p
              className={cn(
                "num mt-1.5 text-2xl font-extrabold tracking-tight sm:text-[27px]",
                t.value
              )}
            >
              {value}
            </p>
          )}
        </div>
        {Icon ? (
          <span
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset",
              t.tile
            )}
          >
            <Icon className="h-[19px] w-[19px]" strokeWidth={2} />
          </span>
        ) : null}
      </div>
      {hint ? (
        <p className="relative mt-2 truncate text-xs font-medium text-slate-500">
          {hint}
        </p>
      ) : null}
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block focus-visible:outline-none">
        {body}
      </Link>
    );
  }
  return body;
}
