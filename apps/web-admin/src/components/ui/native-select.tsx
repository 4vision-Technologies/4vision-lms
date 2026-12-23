"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export const selectFieldClass =
  "h-10 w-full appearance-none rounded-xl border border-[#DCE6F5] bg-white px-3.5 pr-9 text-sm text-slate-800 shadow-sm shadow-slate-900/[0.02] transition-colors hover:border-blue-200 focus:border-blue-300 focus:outline-none focus:ring-4 focus:ring-blue-500/10 disabled:cursor-not-allowed disabled:opacity-60";

/** Styled native select matching the admin design system form controls. */
export const NativeSelect = React.forwardRef<
  HTMLSelectElement,
  React.ComponentProps<"select"> & { wrapperClassName?: string }
>(({ className, wrapperClassName, children, ...props }, ref) => (
  <div className={cn("relative w-full", wrapperClassName)}>
    <select ref={ref} className={cn(selectFieldClass, className)} {...props}>
      {children}
    </select>
    <ChevronDown
      className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
      aria-hidden
    />
  </div>
));
NativeSelect.displayName = "NativeSelect";

/** Label + control + helper text wrapper for consistent form rows. */
export function FormField({
  label,
  htmlFor,
  hint,
  optional,
  children,
  className,
}: {
  label: React.ReactNode;
  htmlFor?: string;
  hint?: React.ReactNode;
  optional?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label
        htmlFor={htmlFor}
        className="flex items-center gap-1 text-sm font-semibold text-slate-700"
      >
        {label}
        {optional ? (
          <span className="text-xs font-normal text-slate-400">(optional)</span>
        ) : null}
      </label>
      {children}
      {hint ? (
        <p className="text-xs leading-relaxed text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}
