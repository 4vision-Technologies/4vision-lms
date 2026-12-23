"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  BriefcaseBusiness,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Flag,
  FolderKanban,
  GraduationCap,
  ListTodo,
  MessageSquare,
  Radio,
  RefreshCw,
  Star,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { UserAvatar } from "@/components/ui/user-avatar";
import { StatRing } from "@/components/ui/stat-ring";
import { api, getAdminUser } from "@/lib/api";
import { roleLabel } from "@/lib/roles";
import { feeStatusLabel } from "@/lib/fee-display";
import { cn } from "@/lib/utils";
import { useNotifications } from "@/components/ui/notifications-provider";
import { useAdminActivity } from "@/components/ui/admin-activity-provider";
import { useSnackbar } from "@/components/ui/snackbar";
import { DashboardSkeleton } from "@/components/ui/skeleton";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import {
  AttendanceChart,
  CoursePerformanceList,
  EnrollmentChart,
  RevenueChart,
  StudentActivityDonut,
  type ActivitySlice,
  type CoursePerf,
  type DayPoint,
  type MonthPoint,
} from "@/components/dashboard/charts";

type Overview = {
  students: number;
  interns: number;
  staff: number;
  teachers?: number;
  allUsers: number;
  newStudentsThisMonth: number;
  avgCourseRating: number;
  coursesCount: number;
  surveyResponses: number;
  attendanceTodayPercent: number;
  feesPending: number;
  openStaffTasks: number;
  openInternProjects: number;
  attendanceTodayCount?: number;
};

type AttendanceRow = {
  id: string;
  personId?: string;
  personName: string;
  role: string;
  status: string;
  date?: string;
  checkInAt?: string | null;
  checkOutAt?: string | null;
  courseTitle?: string | null;
};

type FeeRow = {
  id: string;
  studentId?: string;
  studentName: string;
  courseTitle: string;
  amount: number;
  amountPaid?: number;
  remainingBalance?: number;
  status: string;
  dueDate?: string;
  month?: string;
};

type SubmissionRow = {
  id: string;
  amount: number;
  status: string;
  createdAt: string;
  screenshotName?: string | null;
  student?: { id: string; fullName: string; email?: string } | null;
  feeCase?: { id: string; courseTitle: string; month?: string } | null;
};

type UserRow = {
  id: string;
  name?: string;
  fullName?: string;
  email: string;
  accountType: string;
  track?: string | null;
  status?: string;
  profileImage?: string | null;
  createdAt?: string;
};

type CourseRow = {
  id: string;
  title: string;
  category?: string;
  published: boolean;
  enrolledCount?: number;
  rating?: number;
  batch?: string | null;
  durationMonths?: number;
};

type Activity = {
  openTickets: number;
  reports: number;
  complains: number;
  surveys: number;
  feesAwaitingReview: number;
  leavePending: number;
  chatUnread: number;
  chatUnreadThreads: number;
  recentTickets: {
    id: string;
    kind: string;
    title: string;
    userName: string;
    userId: string;
    status: string;
    createdAt: string;
  }[];
  recentSurveys: {
    id: string;
    userName: string;
    userId: string;
    surveyTitle: string;
    submittedAt: string;
  }[];
};

const STAT_TONES = {
  blue: { tile: "bg-blue-50 text-blue-600 ring-blue-100", link: "group-hover:text-blue-600" },
  emerald: {
    tile: "bg-emerald-50 text-emerald-600 ring-emerald-100",
    link: "group-hover:text-emerald-600",
  },
  amber: { tile: "bg-amber-50 text-amber-600 ring-amber-100", link: "group-hover:text-amber-600" },
  sky: { tile: "bg-sky-50 text-sky-600 ring-sky-100", link: "group-hover:text-sky-600" },
  indigo: {
    tile: "bg-indigo-50 text-indigo-600 ring-indigo-100",
    link: "group-hover:text-indigo-600",
  },
  rose: { tile: "bg-rose-50 text-rose-600 ring-rose-100", link: "group-hover:text-rose-600" },
} as const;

type Tone = keyof typeof STAT_TONES;

function safe<T>(p: Promise<T>, fallback: T): Promise<T> {
  return p.catch(() => fallback);
}

function dateKey(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function lastMonths(count: number) {
  const out: { key: string; label: string }[] = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({
      key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      label: d.toLocaleString(undefined, { month: "short" }),
    });
  }
  return out;
}

function lastDays(count: number) {
  const out: { key: string; label: string }[] = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    out.push({
      key: dateKey(d),
      label: d.toLocaleString(undefined, { weekday: "short" }),
    });
  }
  return out;
}

function attendanceBadge(status: string) {
  const s = status.toUpperCase();
  if (s === "PRESENT" || s === "CHECKED_OUT")
    return { label: s === "CHECKED_OUT" ? "Checked out" : "Present", variant: "success" as const };
  if (s === "LATE") return { label: "Late", variant: "warning" as const };
  if (s === "ABSENT") return { label: "Absent", variant: "danger" as const };
  if (s === "LEAVE") return { label: "On leave", variant: "info" as const };
  return { label: status, variant: "secondary" as const };
}

function timeAgo(iso?: string | null) {
  if (!iso) return "";
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "";
  const diff = Math.max(0, Date.now() - then);
  const min = Math.floor(diff / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d ago`;
  return new Date(iso).toLocaleDateString();
}

function SectionHeading({
  title,
  subtitle,
  icon: Icon,
}: {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
}) {
  return (
    <div className="mb-4 flex items-start gap-3">
      {Icon ? (
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-inset ring-blue-100">
          <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
        </span>
      ) : null}
      <div className="min-w-0">
        <h2 className="text-[17px] font-bold tracking-tight text-slate-900">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-[13px] text-slate-500">{subtitle}</p> : null}
      </div>
    </div>
  );
}

function CardTitleRow({
  title,
  subtitle,
  href,
  hrefLabel,
}: {
  title: string;
  subtitle?: string;
  href?: string;
  hrefLabel?: string;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 className="text-[15px] font-bold tracking-tight text-slate-900">{title}</h3>
        {subtitle ? <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p> : null}
      </div>
      {href ? (
        <Link
          href={href}
          className="inline-flex items-center gap-0.5 text-xs font-semibold text-blue-600 transition hover:text-blue-700 hover:underline"
        >
          {hrefLabel ?? "View all"}
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      ) : null}
    </div>
  );
}

export default function DashboardPage() {
  const { unread } = useNotifications();
  const { chatUnread: unreadMessages } = useAdminActivity();
  const { show } = useSnackbar();
  const [overview, setOverview] = useState<Overview | null>(null);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [fees, setFees] = useState<FeeRow[]>([]);
  const [studentsList, setStudentsList] = useState<UserRow[]>([]);
  const [people, setPeople] = useState<UserRow[]>([]);
  const [courses, setCourses] = useState<CourseRow[]>([]);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [submissions, setSubmissions] = useState<SubmissionRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const admin = getAdminUser();
  const name = admin?.name || admin?.fullName || "Admin";

  const loadCore = useCallback(async () => {
    const today = new Date();
    const todayKey = dateKey(today);
    const weekStart = dateKey(
      new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6)
    );

    const [ov, att, feeList, stuResp, usersResp, courseList, act, subs] =
      await Promise.all([
        api<Overview>("/reports/overview"),
        safe(
          api<AttendanceRow[]>(
            `/attendance?startDate=${weekStart}&endDate=${todayKey}`
          ),
          []
        ),
        safe(api<FeeRow[]>("/fees"), []),
        safe(
          api<{ items: UserRow[]; total?: number }>(
            "/users?accountType=STUDENT&pageSize=200"
          ),
          { items: [] as UserRow[] }
        ),
        safe(api<{ items: UserRow[] }>("/users?pageSize=12"), {
          items: [] as UserRow[],
        }),
        safe(api<CourseRow[]>("/courses?all=1"), []),
        safe(api<Activity>("/support/activity-summary"), null as Activity | null),
        safe(
          api<SubmissionRow[]>("/fees/submissions?status=PENDING_VERIFICATION"),
          []
        ),
      ]);

    setOverview(ov);
    setAttendance(att);
    setFees(feeList);
    setStudentsList(stuResp.items ?? []);
    setPeople(usersResp.items ?? []);
    setCourses(Array.isArray(courseList) ? courseList : []);
    setActivity(act);
    setSubmissions(Array.isArray(subs) ? subs : []);
    setLastUpdated(new Date());
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await loadCore();
      } catch (e) {
        if (!cancelled)
          setError(e instanceof Error ? e.message : "Failed to load");
      }
    })();
    const id = window.setInterval(() => {
      loadCore().catch(() => {});
    }, 45000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [loadCore]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadCore();
      setError(null);
      show("Dashboard refreshed");
    } catch (e) {
      show(e instanceof Error ? e.message : "Refresh failed", "error");
    } finally {
      setRefreshing(false);
    }
  }, [loadCore, show]);

  const students = overview?.students ?? 0;
  const teachers = overview?.teachers ?? overview?.staff ?? 0;
  const interns = overview?.interns ?? 0;
  const allUsers = overview?.allUsers ?? students + teachers + interns;
  const rating = overview?.avgCourseRating ?? 0;
  const newStudents = overview?.newStudentsThisMonth ?? 0;
  const attendancePct = overview?.attendanceTodayPercent ?? 0;
  const todayKey = dateKey(new Date());

  const todayAttendance = useMemo(
    () => attendance.filter((a) => a.date === todayKey),
    [attendance, todayKey]
  );

  const revenue = useMemo(() => {
    let collected = 0;
    let pending = 0;
    for (const f of fees) {
      collected += Math.max(0, f.amountPaid ?? 0);
      pending += Math.max(
        0,
        f.remainingBalance ?? Math.max(0, f.amount - (f.amountPaid ?? 0))
      );
    }
    return { collected, pending };
  }, [fees]);

  const publishedCourses = useMemo(
    () => courses.filter((c) => c.published).length,
    [courses]
  );
  const activeCourses = publishedCourses || overview?.coursesCount || 0;
  const draftCourses = Math.max(0, courses.length - publishedCourses);

  const enrollSeries: MonthPoint[] = useMemo(() => {
    const months = lastMonths(6);
    const counts = new Map<string, number>();
    for (const s of studentsList) {
      const key = (s.createdAt || "").slice(0, 7);
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return months.map((m) => ({ label: m.label, value: counts.get(m.key) ?? 0 }));
  }, [studentsList]);

  const revenueSeries: MonthPoint[] = useMemo(() => {
    const months = lastMonths(6);
    const collected = new Map<string, number>();
    const pending = new Map<string, number>();
    for (const f of fees) {
      const key = (f.dueDate || "").slice(0, 7);
      if (!key) continue;
      collected.set(key, (collected.get(key) ?? 0) + Math.max(0, f.amountPaid ?? 0));
      pending.set(
        key,
        (pending.get(key) ?? 0) +
          Math.max(0, f.remainingBalance ?? Math.max(0, f.amount - (f.amountPaid ?? 0)))
      );
    }
    return months.map((m) => ({
      label: m.label,
      value: collected.get(m.key) ?? 0,
      secondary: pending.get(m.key) ?? 0,
    }));
  }, [fees]);

  const attendanceSeries: DayPoint[] = useMemo(() => {
    const days = lastDays(7);
    return days.map((d) => {
      let present = 0;
      let late = 0;
      let absent = 0;
      let leave = 0;
      for (const a of attendance) {
        if (a.date !== d.key) continue;
        const st = (a.status || "").toUpperCase();
        if (st === "PRESENT" || st === "CHECKED_OUT") present += 1;
        else if (st === "LATE") late += 1;
        else if (st === "ABSENT") absent += 1;
        else if (st === "LEAVE") leave += 1;
      }
      const total = present + late + absent + leave;
      const rate = total > 0 ? Math.round(((present + late) / total) * 100) : 0;
      return {
        label: d.label,
        present: present + late,
        absent,
        late,
        rate,
      };
    });
  }, [attendance]);

  const studentSlices: ActivitySlice[] = useMemo(() => {
    const source = studentsList;
    const count = (statuses: string[]) =>
      source.filter((u) => statuses.includes((u.status || "").toUpperCase()))
        .length;
    const active = count(["ACTIVE"]);
    const emailSent = count(["EMAIL_SENT"]);
    const invited = count(["INVITED"]);
    const inactive = count(["INACTIVE", "SUSPENDED"]);
    const known = active + emailSent + invited + inactive;
    const other = Math.max(0, source.length - known);
    return [
      { label: "Active", value: active, color: "#10B981" },
      { label: "Email sent", value: emailSent, color: "#0EA5E9" },
      { label: "Invited", value: invited, color: "#F59E0B" },
      { label: "Inactive", value: inactive + other, color: "#94A3B8" },
    ];
  }, [studentsList]);

  const coursePerformance: CoursePerf[] = useMemo(
    () =>
      [...courses]
        .sort((a, b) => (b.enrolledCount ?? 0) - (a.enrolledCount ?? 0))
        .slice(0, 6)
        .map((c) => ({
          id: c.id,
          title: c.title,
          enrolled: c.enrolledCount ?? 0,
          rating: c.rating ?? 0,
          published: c.published,
          category: c.category,
        })),
    [courses]
  );

  const todayPresent = todayAttendance.filter((a) =>
    ["PRESENT", "LATE", "CHECKED_OUT"].includes((a.status || "").toUpperCase())
  ).length;
  const todayCheckedOut = todayAttendance.filter(
    (a) => Boolean(a.checkOutAt) || a.status === "CHECKED_OUT"
  ).length;
  const todayTotal = todayAttendance.length || overview?.attendanceTodayCount || 0;
  const peakEnroll = Math.max(1, ...enrollSeries.map((m) => m.value));
  const surveyRate =
    students > 0
      ? Math.min(100, Math.round(((overview?.surveyResponses ?? 0) / students) * 100))
      : 0;

  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const dateLine = now.toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const firstName = name.split(" ")[0] || "Admin";

  const statCards: {
    label: string;
    value: string;
    icon: LucideIcon;
    tone: Tone;
    href: string;
    hint: string;
    hintTone?: "emerald" | "amber" | "slate" | "blue";
  }[] = [
    {
      label: "Total Users",
      value: allUsers.toLocaleString(),
      icon: Users,
      tone: "blue",
      href: "/users",
      hint: `${students.toLocaleString()} students · ${teachers.toLocaleString()} teachers · ${interns.toLocaleString()} interns`,
      hintTone: "slate",
    },
    {
      label: "Total Students",
      value: students.toLocaleString(),
      icon: GraduationCap,
      tone: "sky",
      href: "/students",
      hint:
        newStudents > 0
          ? `+${newStudents} new this month`
          : "No new students this month",
      hintTone: newStudents > 0 ? "emerald" : "slate",
    },
    {
      label: "Total Teachers",
      value: teachers.toLocaleString(),
      icon: BriefcaseBusiness,
      tone: "emerald",
      href: "/staff",
      hint:
        (overview?.openStaffTasks ?? 0) > 0
          ? `${overview?.openStaffTasks} open tasks`
          : "Instructors & mentors",
      hintTone: "slate",
    },
    {
      label: "Total Interns",
      value: interns.toLocaleString(),
      icon: FolderKanban,
      tone: "amber",
      href: "/interns",
      hint:
        (overview?.openInternProjects ?? 0) > 0
          ? `${overview?.openInternProjects} open projects`
          : "Internship roster",
      hintTone: "slate",
    },
    {
      label: "Total Revenue",
      value: `Rs ${revenue.collected.toLocaleString()}`,
      icon: Wallet,
      tone: "indigo",
      href: "/fees",
      hint:
        revenue.pending > 0
          ? `Rs ${revenue.pending.toLocaleString()} pending`
          : "All fees collected",
      hintTone: revenue.pending > 0 ? "amber" : "emerald",
    },
    {
      label: "Active Courses",
      value: activeCourses.toLocaleString(),
      icon: BookOpen,
      tone: "rose",
      href: "/courses",
      hint: `${publishedCourses} published${draftCourses > 0 ? ` · ${draftCourses} draft` : ""}`,
      hintTone: "slate",
    },
  ];

  const supportCards: {
    label: string;
    value: number;
    href: string;
    icon: LucideIcon;
    tone: Tone;
  }[] = [
    {
      label: "Fee submissions",
      value: activity?.feesAwaitingReview ?? 0,
      href: "/fees",
      icon: Wallet,
      tone: "amber",
    },
    {
      label: "Open reports",
      value: activity?.reports ?? 0,
      href: "/feedback",
      icon: Flag,
      tone: "rose",
    },
    {
      label: "Complaints",
      value: activity?.complains ?? 0,
      href: "/feedback",
      icon: AlertCircle,
      tone: "rose",
    },
    {
      label: "Survey responses",
      value: activity?.surveys ?? overview?.surveyResponses ?? 0,
      href: "/feedback",
      icon: ClipboardCheck,
      tone: "emerald",
    },
    {
      label: "Unread messages",
      value: activity?.chatUnread ?? unreadMessages,
      href: "/inbox",
      icon: MessageSquare,
      tone: "blue",
    },
  ];

  const pendingFees = useMemo(
    () =>
      fees
        .filter((f) =>
          ["SENT", "DUE", "PARTIAL", "OVERDUE"].includes((f.status || "").toUpperCase())
        )
        .slice(0, 5),
    [fees]
  );

  const pulseRows: {
    label: string;
    sublabel: string;
    value: number;
    max: number;
    tone: "blue" | "emerald" | "amber" | "sky" | "rose";
  }[] = [
    {
      label: "Today's attendance",
      sublabel: `${todayPresent} present of ${todayTotal} records`,
      value: todayPresent,
      max: Math.max(1, todayTotal),
      tone: "blue",
    },
    {
      label: "Average rating",
      sublabel: `${rating.toFixed(1)} out of 5.0`,
      value: rating,
      max: 5,
      tone: "emerald",
    },
    {
      label: "New student enrollments",
      sublabel: `${newStudents} joined this month`,
      value: newStudents,
      max: peakEnroll,
      tone: "sky",
    },
    {
      label: "Attendance records",
      sublabel: `${todayCheckedOut} of ${todayTotal} checked out`,
      value: todayCheckedOut,
      max: Math.max(1, todayTotal),
      tone: "amber",
    },
    {
      label: "Survey statistics",
      sublabel: `${overview?.surveyResponses ?? 0} responses · ${surveyRate}% of students`,
      value: overview?.surveyResponses ?? 0,
      max: Math.max(1, students),
      tone: "rose",
    },
  ];

  if (!overview && !error) {
    return <DashboardSkeleton />;
  }

  if (!overview && error) {
    return (
      <div className="glass-card flex flex-col items-center gap-3 p-10 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
          <AlertCircle className="h-6 w-6" />
        </span>
        <p className="text-sm font-semibold text-slate-900">
          Could not load the dashboard
        </p>
        <p className="max-w-md text-xs text-slate-500">{error}</p>
        <Button size="sm" onClick={() => void onRefresh()} disabled={refreshing}>
          <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="page-enter space-y-7">
      <Breadcrumbs className="mb-0" />
      {/* Welcome */}
      <section className="glass-card relative overflow-hidden bg-gradient-to-r from-white via-white to-blue-50/70 p-5 sm:p-6">
        <div
          className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-blue-500/[0.07] blur-2xl"
          aria-hidden
        />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700">
              <Clock className="h-3.5 w-3.5" />
              {dateLine}
            </p>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">
              {greeting}, {firstName}
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-500">
              You have {students.toLocaleString()} students across{" "}
              {activeCourses} active courses, {todayPresent} attendance marks
              today, and{" "}
              {activity?.feesAwaitingReview ?? 0} fee submission
              {(activity?.feesAwaitingReview ?? 0) === 1 ? "" : "s"} waiting
              for review.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="success" className="gap-1 px-2.5 py-1">
              <Radio className="h-3 w-3" />
              Live
            </Badge>
            <Badge variant="default" className="px-2.5 py-1">
              {unread} alert{unread === 1 ? "" : "s"}
            </Badge>
            {unreadMessages > 0 ? (
              <Badge variant="warning" className="px-2.5 py-1">
                {unreadMessages} chat unread
              </Badge>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              onClick={() => void onRefresh()}
              disabled={refreshing}
              title={
                lastUpdated
                  ? `Last updated ${lastUpdated.toLocaleTimeString()}`
                  : "Refresh dashboard"
              }
            >
              <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
              {refreshing ? "Refreshing…" : "Refresh"}
            </Button>
          </div>
        </div>
        {error ? (
          <p className="relative mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {error}
          </p>
        ) : null}
      </section>

      {/* Key statistics */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {statCards.map((card, idx) => {
          const Icon = card.icon;
          const tone = STAT_TONES[card.tone];
          return (
            <Link
              key={card.label}
              href={card.href}
              className={cn(
                "glass-card glass-card-interactive group relative flex flex-col p-4 animate-fade-up",
                `stagger-${Math.min(6, idx + 1)}`
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className={cn(
                    "flex h-10 w-10 items-center justify-center rounded-xl ring-1 ring-inset transition-transform duration-200 group-hover:scale-105",
                    tone.tile
                  )}
                >
                  <Icon className="h-[19px] w-[19px]" strokeWidth={2} />
                </span>
                <ArrowUpRight
                  className={cn(
                    "h-4 w-4 text-slate-300 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5",
                    tone.link
                  )}
                />
              </div>
              <p className="mt-3.5 text-[12.5px] font-semibold text-slate-500">
                {card.label}
              </p>
              <p className="num mt-0.5 text-[25px] font-bold leading-tight tracking-tight text-slate-900">
                {card.value}
              </p>
              <p
                className={cn(
                  "mt-1.5 flex items-center gap-1 text-[11px] font-semibold",
                  card.hintTone === "emerald" && "text-emerald-600",
                  card.hintTone === "amber" && "text-amber-600",
                  card.hintTone === "blue" && "text-blue-600",
                  (!card.hintTone || card.hintTone === "slate") && "text-slate-400"
                )}
              >
                {card.hintTone === "emerald" ? (
                  <TrendingUp className="h-3 w-3 shrink-0" />
                ) : null}
                <span className="truncate">{card.hint}</span>
              </p>
            </Link>
          );
        })}
      </section>

      {/* Analytics */}
      <section className="space-y-4">
        <SectionHeading
          icon={Activity}
          title="Analytics"
          subtitle="Enrollment, revenue, attendance, and course performance from live LMS data"
        />

        <div className="grid gap-4 xl:grid-cols-3">
          <div className="glass-card p-5 xl:col-span-2">
            <CardTitleRow
              title="Monthly Student Enrollments"
              subtitle="New student accounts created over the last 6 months"
              href="/students"
              hrefLabel="View students"
            />
            <EnrollmentChart data={enrollSeries} />
          </div>
          <div className="glass-card p-5">
            <CardTitleRow
              title="Student Activity"
              subtitle="Account status across student records"
              href="/students"
              hrefLabel="Roster"
            />
            <div className="pt-1">
              <StudentActivityDonut
                slices={studentSlices}
                total={overview?.students ?? studentsList.length}
              />
            </div>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="glass-card p-5">
            <CardTitleRow
              title="Revenue Analytics"
              subtitle="Collected vs pending fees by billing month"
              href="/fees"
              hrefLabel="Open fees"
            />
            <div className="mb-2 flex flex-wrap items-center gap-4 text-[11px] font-semibold text-slate-500">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
                Collected
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-200" />
                Pending
              </span>
            </div>
            <RevenueChart data={revenueSeries} />
          </div>
          <div className="glass-card p-5">
            <CardTitleRow
              title="Attendance Overview"
              subtitle="Daily attendance rate over the last 7 days"
              href="/attendance"
              hrefLabel="Attendance"
            />
            <AttendanceChart data={attendanceSeries} />
          </div>
        </div>

        <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
          <div className="glass-card p-5">
            <CardTitleRow
              title="Course Performance"
              subtitle="Top courses by enrolled students and rating"
              href="/courses"
              hrefLabel="All courses"
            />
            <CoursePerformanceList items={coursePerformance} />
          </div>

          <div className="glass-card p-5">
            <CardTitleRow
              title="Attendance & LMS Pulse"
              subtitle="Today's snapshot and platform health indicators"
              href="/attendance"
              hrefLabel="Details"
            />
            <div className="grid grid-cols-3 gap-2 pb-5">
              <StatRing
                value={attendancePct}
                label="Attendance"
                sublabel="Today"
                tone="amber"
                size={94}
              />
              <StatRing
                value={rating}
                max={5}
                display={rating.toFixed(1)}
                label="Rating"
                sublabel={`${overview?.coursesCount ?? 0} courses`}
                tone="emerald"
                size={94}
              />
              <StatRing
                value={newStudents}
                max={peakEnroll}
                display={String(newStudents)}
                label="New students"
                sublabel="This month"
                tone="sky"
                size={94}
              />
            </div>
            <div className="space-y-3.5 border-t border-slate-100 pt-4">
              {pulseRows.map((row) => (
                <div key={row.label}>
                  <div className="mb-1.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-slate-800">
                        {row.label}
                      </p>
                      <p className="truncate text-[11px] font-medium text-slate-400">
                        {row.sublabel}
                      </p>
                    </div>
                    <span className="num shrink-0 text-[13px] font-bold text-slate-900">
                      {row.max > 0 && row.tone === "emerald" && row.max === 5
                        ? `${row.value.toFixed(1)}/5`
                        : row.max > 0 && row.max === todayTotal
                          ? `${row.value}/${row.max}`
                          : row.value.toLocaleString()}
                    </span>
                  </div>
                  <Progress value={row.value} max={row.max} tone={row.tone} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Help & Support */}
      <section className="glass-card p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <SectionHeading
            icon={MessageSquare}
            title="Help & Support"
            subtitle="Live queue from the app: fees, reports, complaints, surveys, and chat"
          />
          <Link
            href="/feedback"
            className="inline-flex items-center gap-0.5 text-xs font-semibold text-blue-600 transition hover:text-blue-700 hover:underline"
          >
            Open feedback
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {supportCards.map((c) => {
            const Icon = c.icon;
            const tone = STAT_TONES[c.tone];
            return (
              <Link
                key={c.label}
                href={c.href}
                className="group rounded-2xl border border-[#E4ECF7] bg-gradient-to-b from-white to-[#F8FBFF] p-3.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-soft"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      "flex h-8 w-8 items-center justify-center rounded-lg ring-1 ring-inset",
                      tone.tile
                    )}
                  >
                    <Icon className="h-4 w-4" strokeWidth={2} />
                  </span>
                  <span className="num text-[22px] font-bold tracking-tight text-slate-900">
                    {c.value}
                  </span>
                </div>
                <p className="mt-2.5 text-xs font-semibold text-slate-500 transition group-hover:text-slate-700">
                  {c.label}
                </p>
              </Link>
            );
          })}
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border border-[#E4ECF7] bg-[#FBFDFF] p-4">
            <p className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-400">
              <Flag className="h-3.5 w-3.5 text-rose-500" />
              Recent activity
            </p>
            <ul className="space-y-2.5">
              {(activity?.recentTickets ?? []).slice(0, 5).map((t) => (
                <li
                  key={t.id}
                  className="flex items-start justify-between gap-2 rounded-xl bg-white px-3 py-2.5 text-sm ring-1 ring-inset ring-slate-100"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold text-slate-800">
                      {t.title}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                      {t.kind} ·{" "}
                      <Link
                        href={`/users/${t.userId}`}
                        className="font-semibold text-blue-700 hover:underline"
                      >
                        {t.userName}
                      </Link>
                    </span>
                  </span>
                  <Badge variant="secondary" className="shrink-0">
                    {t.status}
                  </Badge>
                </li>
              ))}
              {(activity?.recentTickets.length ?? 0) === 0 ? (
                <li className="py-3 text-center text-xs text-slate-400">
                  No open tickets
                </li>
              ) : null}
            </ul>
          </div>

          <div className="rounded-2xl border border-[#E4ECF7] bg-[#FBFDFF] p-4">
            <p className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-400">
              <ClipboardCheck className="h-3.5 w-3.5 text-emerald-500" />
              Latest surveys
            </p>
            <ul className="space-y-2.5">
              {(activity?.recentSurveys ?? []).slice(0, 5).map((s) => (
                <li
                  key={s.id}
                  className="flex items-start justify-between gap-2 rounded-xl bg-white px-3 py-2.5 text-sm ring-1 ring-inset ring-slate-100"
                >
                  <span className="min-w-0">
                    <Link
                      href={`/users/${s.userId}`}
                      className="block truncate text-[13px] font-semibold text-slate-800 hover:text-blue-700 hover:underline"
                    >
                      {s.userName}
                    </Link>
                    <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                      {s.surveyTitle}
                    </span>
                  </span>
                  <span className="shrink-0 text-[11px] font-medium text-slate-400">
                    {timeAgo(s.submittedAt)}
                  </span>
                </li>
              ))}
              {(activity?.recentSurveys.length ?? 0) === 0 ? (
                <li className="py-3 text-center text-xs text-slate-400">
                  No survey answers yet
                </li>
              ) : null}
            </ul>
          </div>

          <div className="rounded-2xl border border-[#E4ECF7] bg-[#FBFDFF] p-4">
            <p className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-400">
              <Wallet className="h-3.5 w-3.5 text-amber-500" />
              Latest fee submissions
            </p>
            <ul className="space-y-2.5">
              {submissions.slice(0, 5).map((s) => (
                <li
                  key={s.id}
                  className="flex items-start justify-between gap-2 rounded-xl bg-white px-3 py-2.5 text-sm ring-1 ring-inset ring-slate-100"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold text-slate-800">
                      {s.student?.fullName || "Student"}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                      {s.feeCase?.courseTitle || "Course payment"}
                      {s.feeCase?.month ? ` · ${s.feeCase.month}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="num block text-[12px] font-bold text-slate-900">
                      Rs {Number(s.amount ?? 0).toLocaleString()}
                    </span>
                    <span className="mt-0.5 block text-[10px] font-medium text-slate-400">
                      {timeAgo(s.createdAt)}
                    </span>
                  </span>
                </li>
              ))}
              {submissions.length === 0 ? (
                <li className="py-3 text-center text-xs text-slate-400">
                  No fee submissions awaiting review
                </li>
              ) : null}
            </ul>
          </div>
        </div>
      </section>

      {/* People */}
      <section className="glass-card p-5 sm:p-6">
        <CardTitleRow
          title="People"
          subtitle="Recently added students, interns, and teachers"
          href="/users"
          hrefLabel="Manage users"
        />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {people.map((p) => {
            const display = p.name || p.fullName || p.email;
            return (
              <Link
                key={p.id}
                href={`/users/${p.id}`}
                className="group flex items-center gap-3 rounded-2xl border border-[#E4ECF7] bg-white p-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:bg-blue-50/40 hover:shadow-soft"
              >
                <UserAvatar
                  name={display}
                  email={p.email}
                  accountType={p.accountType}
                  src={p.profileImage}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold text-slate-900 group-hover:text-blue-800">
                    {display}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">
                    {roleLabel(p.accountType)}
                    {p.track ? ` · ${p.track}` : ""}
                  </p>
                </div>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-300 transition group-hover:text-blue-600" />
              </Link>
            );
          })}
          {people.length === 0 ? (
            <p className="text-sm text-slate-500">
              No users yet. Add from Users
            </p>
          ) : null}
        </div>
      </section>

      {/* Fees + today's attendance */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="glass-card p-5">
          <CardTitleRow
            title="Student Fees Pending"
            subtitle={`Rs ${(overview?.feesPending ?? revenue.pending).toLocaleString()} outstanding`}
            href="/fees"
            hrefLabel="Fees module"
          />
          <ul className="space-y-2">
            {pendingFees.map((f) => (
              <li
                key={f.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-[#FBFDFF] px-3 py-2.5 text-sm"
              >
                <div className="min-w-0">
                  {f.studentId ? (
                    <Link
                      href={`/users/${f.studentId}`}
                      className="block truncate text-[13px] font-semibold text-slate-800 hover:text-blue-700 hover:underline"
                    >
                      {f.studentName}
                    </Link>
                  ) : (
                    <span className="block truncate text-[13px] font-semibold text-slate-800">
                      {f.studentName}
                    </span>
                  )}
                  <span className="block truncate text-[11px] text-slate-500">
                    {f.courseTitle}
                    {f.dueDate ? ` · due ${f.dueDate}` : ""}
                  </span>
                </div>
                <div className="shrink-0 text-right">
                  <span className="num block text-[13px] font-bold text-slate-900">
                    Rs {f.amount.toLocaleString()}
                  </span>
                  <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-semibold text-amber-600">
                    {feeStatusLabel(f.status)}
                  </span>
                </div>
              </li>
            ))}
            {pendingFees.length === 0 ? (
              <li className="rounded-xl bg-emerald-50/60 px-3 py-4 text-center text-xs font-medium text-emerald-700">
                No pending student fees
              </li>
            ) : null}
          </ul>
        </div>

        <div className="glass-card p-5">
          <CardTitleRow
            title="Today's Attendance"
            subtitle={`Teacher tasks ${overview?.openStaffTasks ?? 0} · Intern projects ${overview?.openInternProjects ?? 0}`}
            href="/attendance"
            hrefLabel="Attendance"
          />
          <ul className="space-y-2">
            {attendance.slice(0, 5).map((a) => {
              const badge = attendanceBadge(a.status);
              return (
                <li
                  key={a.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-[#FBFDFF] px-3 py-2.5 text-sm"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-600">
                      {a.status === "ABSENT" ? (
                        <AlertCircle className="h-4 w-4" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-slate-800">
                        {a.personName}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">
                        {roleLabel(a.role)}
                        {a.date ? ` · ${a.date}` : ""}
                      </p>
                    </div>
                  </div>
                  <Badge variant={badge.variant} className="shrink-0">
                    {badge.label}
                  </Badge>
                </li>
              );
            })}
            {attendance.length === 0 ? (
              <li className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs font-medium text-slate-500">
                No attendance marks in the last 7 days
              </li>
            ) : null}
          </ul>
        </div>
      </section>

      {/* Small footer row for tasks & surveys info */}
      <section className="grid gap-3 sm:grid-cols-3">
        <div className="glass-card flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-inset ring-amber-100">
            <ListTodo className="h-5 w-5" />
          </span>
          <div>
            <p className="num text-lg font-bold leading-tight text-slate-900">
              {overview?.openStaffTasks ?? 0}
            </p>
            <p className="text-[11px] font-semibold text-slate-500">
              Open teacher tasks
            </p>
          </div>
        </div>
        <div className="glass-card flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-inset ring-sky-100">
            <FolderKanban className="h-5 w-5" />
          </span>
          <div>
            <p className="num text-lg font-bold leading-tight text-slate-900">
              {overview?.openInternProjects ?? 0}
            </p>
            <p className="text-[11px] font-semibold text-slate-500">
              Open intern projects
            </p>
          </div>
        </div>
        <div className="glass-card flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-100">
            <Star className="h-5 w-5" />
          </span>
          <div>
            <p className="num text-lg font-bold leading-tight text-slate-900">
              {rating.toFixed(1)}
              <span className="ml-1 text-xs font-semibold text-slate-400">/ 5.0</span>
            </p>
            <p className="text-[11px] font-semibold text-slate-500">
              Average course rating
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
