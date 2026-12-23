"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Home } from "lucide-react";
import { breadcrumbsForPath } from "@/lib/breadcrumbs";
import { cn } from "@/lib/utils";

/** Consistent breadcrumb trail rendered above page headers. */
export function Breadcrumbs({ className }: { className?: string }) {
  const pathname = usePathname() || "/";
  const crumbs = breadcrumbsForPath(pathname);
  if (crumbs.length === 0) return null;

  return (
    <nav
      aria-label="Breadcrumb"
      className={cn(
        "mb-2.5 flex flex-wrap items-center gap-1 text-xs font-medium text-slate-500",
        className
      )}
    >
      <Link
        href="/"
        aria-label="Dashboard"
        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-blue-50 hover:text-blue-700"
      >
        <Home className="h-3.5 w-3.5" />
      </Link>
      {crumbs.map((crumb, i) => {
        const isLast = i === crumbs.length - 1;
        return (
          <span key={`${crumb.label}-${i}`} className="inline-flex items-center gap-1">
            <ChevronRight className="h-3 w-3 text-slate-300" aria-hidden />
            {crumb.href && !isLast ? (
              <Link
                href={crumb.href}
                className="rounded-md px-1 py-0.5 transition hover:bg-blue-50 hover:text-blue-700"
              >
                {crumb.label}
              </Link>
            ) : (
              <span
                aria-current={isLast ? "page" : undefined}
                className={cn(isLast && "font-semibold text-slate-700")}
              >
                {crumb.label}
              </span>
            )}
          </span>
        );
      })}
    </nav>
  );
}
