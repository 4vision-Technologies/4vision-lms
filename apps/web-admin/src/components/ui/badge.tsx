import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold leading-5 ring-1 ring-inset",
  {
    variants: {
      variant: {
        default: "bg-blue-50 text-blue-700 ring-blue-100",
        secondary: "bg-slate-50 text-slate-600 ring-slate-200/70",
        success: "bg-emerald-50 text-emerald-700 ring-emerald-100",
        warning: "bg-amber-50 text-amber-700 ring-amber-100",
        danger: "bg-rose-50 text-rose-700 ring-rose-100",
        outline: "border-0 bg-transparent text-slate-700 ring-slate-200",
        info: "bg-sky-50 text-sky-700 ring-sky-100",
      },
    },
    defaultVariants: { variant: "default" },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}
