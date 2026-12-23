import { type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";

/** Shared page title: breadcrumb + icon tile + bold H1 + subtitle + right meta/actions. */
export function PageHeader({
  title,
  description,
  icon: Icon,
  leading,
  meta,
  actions,
  className,
  showBreadcrumbs = true,
}: {
  title: string;
  description?: string;
  icon?: LucideIcon;
  leading?: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  showBreadcrumbs?: boolean;
}) {
  return (
    <div className={cn("mb-5 sm:mb-6", className)}>
      {showBreadcrumbs ? <Breadcrumbs /> : null}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
        <div className="flex items-center gap-3">
          {leading ??
            (Icon ? (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-blue-500 text-white shadow-sm shadow-blue-600/30 ring-1 ring-inset ring-white/20">
                <Icon className="h-[19px] w-[19px]" strokeWidth={2} />
              </span>
            ) : null)}
          <h1 className="truncate text-2xl font-bold tracking-tight text-slate-900 sm:text-[26px]">
            {title}
          </h1>
        </div>
        {description ? (
          <p className="mt-1.5 max-w-2xl text-sm text-slate-500">{description}</p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        {meta}
        {actions}
      </div>
      </div>
    </div>
  );
}

export function PageMetaPill({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <div className="inline-flex items-center gap-1.5 rounded-full border border-[#E4ECF7] bg-white px-3.5 py-1.5 text-[13px] shadow-sm shadow-slate-900/[0.03]">
      <span className="font-medium text-slate-500">{label}</span>
      <span className="num font-bold text-slate-900">{value}</span>
    </div>
  );
}
