import { cn } from "@/lib/utils";

const TONES = {
  blue: "bg-gradient-to-r from-blue-600 to-blue-500",
  emerald: "bg-gradient-to-r from-emerald-600 to-emerald-400",
  amber: "bg-gradient-to-r from-amber-500 to-amber-400",
  sky: "bg-gradient-to-r from-sky-600 to-sky-400",
  rose: "bg-gradient-to-r from-rose-600 to-rose-400",
  slate: "bg-slate-400",
} as const;

export function Progress({
  value,
  max = 100,
  tone = "blue",
  className,
  trackClassName,
}: {
  value: number;
  max?: number;
  tone?: keyof typeof TONES;
  className?: string;
  trackClassName?: string;
}) {
  const pct = max <= 0 ? 0 : Math.min(100, Math.max(0, (value / max) * 100));
  return (
    <div
      className={cn(
        "h-2 w-full overflow-hidden rounded-full bg-slate-100",
        trackClassName,
        className
      )}
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-700 ease-out", TONES[tone])}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
