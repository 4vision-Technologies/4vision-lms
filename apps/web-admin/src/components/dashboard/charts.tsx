"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

export type MonthPoint = { label: string; value: number; secondary?: number };
export type DayPoint = {
  label: string;
  present: number;
  absent: number;
  late: number;
  rate: number;
};
export type ActivitySlice = { label: string; value: number; color: string };
export type CoursePerf = {
  id: string;
  title: string;
  enrolled: number;
  rating: number;
  published: boolean;
  category?: string;
};

type TooltipEntry = {
  name?: string;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
};

function TooltipBox({
  active,
  payload,
  label,
  money,
  suffix,
}: {
  active?: boolean;
  payload?: TooltipEntry[];
  label?: string | number;
  money?: boolean;
  suffix?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-[#E4ECF7] bg-white px-3 py-2.5 shadow-pop">
      {label !== undefined ? (
        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">
          {label}
        </p>
      ) : null}
      <div className="space-y-1">
        {payload.map((entry, i) => (
          <div key={i} className="flex items-center justify-between gap-4 text-xs">
            <span className="flex items-center gap-1.5 font-medium text-slate-500">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color || "#2563EB" }}
              />
              {entry.name}
            </span>
            <span className="num font-bold text-slate-900">
              {money
                ? `Rs ${Number(entry.value ?? 0).toLocaleString()}`
                : `${Number(entry.value ?? 0).toLocaleString()}${suffix ?? ""}`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function EnrollmentChart({ data }: { data: MonthPoint[] }) {
  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="enrollFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2563EB" stopOpacity={0.28} />
              <stop offset="100%" stopColor="#2563EB" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="#E8EFF9" strokeDasharray="4 4" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={10} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={46} />
          <Tooltip
            cursor={{ stroke: "#BFDBFE", strokeWidth: 1.5 }}
            content={<TooltipBox />}
          />
          <Area
            type="monotone"
            dataKey="value"
            name="New students"
            stroke="#2563EB"
            strokeWidth={2.5}
            fill="url(#enrollFill)"
            activeDot={{ r: 5, strokeWidth: 2.5, stroke: "#fff", fill: "#2563EB" }}
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RevenueChart({ data }: { data: MonthPoint[] }) {
  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }} barGap={4}>
          <CartesianGrid vertical={false} stroke="#E8EFF9" strokeDasharray="4 4" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={10} />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={54}
            tickFormatter={(v: number) =>
              v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)
            }
          />
          <Tooltip
            cursor={{ fill: "rgba(37, 99, 235, 0.05)" }}
            content={<TooltipBox money />}
          />
          <Bar
            dataKey="value"
            name="Collected"
            fill="#2563EB"
            radius={[6, 6, 0, 0]}
            maxBarSize={26}
          />
          <Bar
            dataKey="secondary"
            name="Pending"
            fill="#BFDBFE"
            radius={[6, 6, 0, 0]}
            maxBarSize={26}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function AttendanceChart({ data }: { data: DayPoint[] }) {
  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="attendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10B981" stopOpacity={0.26} />
              <stop offset="100%" stopColor="#10B981" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="#E8EFF9" strokeDasharray="4 4" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={10} />
          <YAxis
            domain={[0, 100]}
            tickFormatter={(v: number) => `${v}%`}
            tickLine={false}
            axisLine={false}
            width={46}
          />
          <Tooltip
            cursor={{ stroke: "#A7F3D0", strokeWidth: 1.5 }}
            content={<TooltipBox suffix="%" />}
          />
          <Area
            type="monotone"
            dataKey="rate"
            name="Attendance rate"
            stroke="#059669"
            strokeWidth={2.5}
            fill="url(#attendFill)"
            activeDot={{ r: 5, strokeWidth: 2.5, stroke: "#fff", fill: "#059669" }}
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StudentActivityDonut({
  slices,
  total,
  emptyLabel = "No students yet",
}: {
  slices: ActivitySlice[];
  total: number;
  emptyLabel?: string;
}) {
  const visible = slices.filter((s) => s.value > 0);
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <div className="relative h-[170px] w-[170px] shrink-0">
        {total > 0 && visible.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={visible}
                dataKey="value"
                nameKey="label"
                innerRadius={56}
                outerRadius={80}
                paddingAngle={3}
                stroke="none"
              >
                {visible.map((s) => (
                  <Cell key={s.label} fill={s.color} />
                ))}
              </Pie>
              <Tooltip content={<TooltipBox />} />
            </PieChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex h-full w-full items-center justify-center rounded-full border-[12px] border-slate-100">
            <span className="text-xs font-medium text-slate-400">{emptyLabel}</span>
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="num text-2xl font-bold tracking-tight text-slate-900">
            {total.toLocaleString()}
          </span>
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Students
          </span>
        </div>
      </div>
      <div className="w-full flex-1 space-y-2.5">
        {slices.map((s) => (
          <div key={s.label} className="flex items-center justify-between gap-2 text-sm">
            <span className="flex items-center gap-2 font-medium text-slate-600">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: s.color }}
              />
              {s.label}
            </span>
            <span className="num font-bold text-slate-900">
              {s.value.toLocaleString()}
              <span className="ml-1 text-[11px] font-medium text-slate-400">
                {total > 0 ? `${Math.round((s.value / total) * 100)}%` : "0%"}
              </span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function CoursePerformanceList({
  items,
  emptyLabel = "No courses yet",
}: {
  items: CoursePerf[];
  emptyLabel?: string;
}) {
  const max = Math.max(1, ...items.map((c) => c.enrolled));
  if (items.length === 0) {
    return (
      <div className="flex h-[240px] items-center justify-center text-sm text-slate-400">
        {emptyLabel}
      </div>
    );
  }
  return (
    <div className="space-y-3.5">
      {items.map((c, idx) => {
        const pct = Math.max(4, Math.round((c.enrolled / max) * 100));
        return (
          <div key={c.id} className="space-y-1.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-2 truncate text-[13px] font-semibold text-slate-800">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-blue-50 text-[10px] font-bold text-blue-700">
                    {idx + 1}
                  </span>
                  <span className="truncate">{c.title}</span>
                  {!c.published ? (
                    <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-500">
                      Draft
                    </span>
                  ) : null}
                </p>
                {c.category ? (
                  <p className="mt-0.5 pl-7 text-[11px] font-medium text-slate-400">
                    {c.category}
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center gap-3 text-xs">
                <span className="num font-bold text-slate-800">
                  {c.enrolled}
                  <span className="ml-1 font-medium text-slate-400">enrolled</span>
                </span>
                <span className="flex items-center gap-0.5 rounded-full bg-amber-50 px-1.5 py-0.5 font-bold text-amber-700 ring-1 ring-inset ring-amber-100">
                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                  {Number(c.rating ?? 0).toFixed(1)}
                </span>
              </div>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={cn(
                  "h-full rounded-full bg-gradient-to-r from-blue-600 to-sky-400 transition-[width] duration-700 ease-out",
                  !c.published && "from-slate-400 to-slate-300"
                )}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
