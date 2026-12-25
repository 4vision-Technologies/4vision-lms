"use client";

import Link from "next/link";
import { FormEvent, ReactNode, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  BookOpen,
  Building2,
  CalendarCheck,
  Clock,
  ListTodo,
  PhoneCall,
  UserRound,
  Wallet,
} from "lucide-react";
import { api } from "@/lib/api";
import { roleLabel } from "@/lib/roles";
import {
  accountStatusBadgeVariant,
  accountStatusLabel,
} from "@/lib/account-status";
import {
  CredentialsModal,
  type CredentialView,
} from "@/components/credentials-modal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UserAvatar } from "@/components/ui/user-avatar";
import { useSnackbar } from "@/components/ui/snackbar";
import { PageHeader } from "@/components/ui/page-header";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { NativeSelect } from "@/components/ui/native-select";
import { StatCard } from "@/components/ui/stat-card";
import { FilterPills } from "@/components/ui/data-table";
import { Skeleton } from "@/components/ui/skeleton";

const ACCOUNT_TYPES = ["STUDENT", "STAFF", "INTERN"] as const;
const STATUSES = ["ACTIVE", "EMAIL_SENT", "INVITED", "INACTIVE"] as const;

type Report = {
  user: {
    id: string;
    fullName: string;
    email: string;
    accountType: string;
    status?: string;
    track?: string | null;
    designation?: string | null;
    experience?: string | null;
    bio?: string | null;
    department?: string | null;
    batch?: string | null;
    batchId?: string | null;
    phone?: string | null;
    profileImage?: string | null;
    lastLoginAt?: string | null;
    createdAt?: string;
    internshipStart?: string | null;
    internshipEnd?: string | null;
    monthlyFee?: number | null;
    totalCourseFee?: number | null;
    paymentType?: string | null;
    installment1Amount?: number | null;
    installment2Amount?: number | null;
    courseDurationMonths?: number | null;
    teacherId?: string | null;
    teacherName?: string | null;
    enrollmentStatus?: string | null;
    enrollmentStartDate?: string | null;
    courseStartDate?: string | null;
    credentialsSentAt?: string | null;
    credentialsEmailCount?: number;
  };
  attendancePercent: number;
  feesPending: number;
  feesPaid: number;
  courses: Array<{
    id: string;
    title: string;
    batch?: string | null;
    progressPercent: number;
    feeStatus?: string | null;
    paidAmount: number;
    totalFee: number;
    remainingBalance?: number;
    monthlyFee?: number;
    enrollmentStatus?: string | null;
    startDate?: string | null;
    enrolledAt?: string | null;
    teacherName?: string | null;
  }>;
  recentAttendance: Array<{
    date: string;
    status: string;
    courseTitle?: string | null;
  }>;
  fees: Array<{
    id: string;
    courseTitle: string;
    month: string;
    amount: number;
    status: string;
    dueDate: string;
  }>;
  tasks?: Array<{
    id: string;
    title: string;
    status: string;
    audience?: string;
    dueAt?: string | null;
    assignedBy?: string | null;
  }>;
  projects?: Array<{
    id: string;
    title: string;
    techStack?: string | null;
    status: string;
    progressPercent: number;
    deadline?: string | null;
  }>;
  taughtCourses?: Array<{
    id: string;
    title: string;
    batch?: string | null;
    enrolledCount: number;
  }>;
  teachingStudents?: Array<{
    id: string;
    name: string;
    email: string;
    status: string;
    courses: Array<{ id: string; title: string }>;
  }>;
};

type RawUser = {
  id: string;
  fullName?: string;
  name?: string;
  email: string;
  accountType?: string;
  status?: string;
  track?: string | null;
  designation?: string | null;
  experience?: string | null;
  bio?: string | null;
  department?: { name?: string } | string | null;
  batch?: { code?: string } | string | null;
  batchId?: string | null;
  phone?: string | null;
  profileImage?: string | null;
  lastLoginAt?: string | null;
  createdAt?: string;
  monthlyFee?: number | null;
  totalCourseFee?: number | null;
  paymentType?: string | null;
  installment1Amount?: number | null;
  installment2Amount?: number | null;
  courseDurationMonths?: number | null;
  teacherId?: string | null;
  assignedTeacher?: {
    id: string;
    name: string;
    email?: string | null;
  } | null;
  enrollments?: Array<{
    id: string;
    courseId: string;
    courseTitle?: string;
    teacherId?: string | null;
    status?: string;
    startDate?: string | null;
    enrolledAt?: string;
  }>;
  credentialsSentAt?: string | null;
  credentialsEmailCount?: number;
};

type BatchOption = {
  id: string;
  code: string;
  name: string;
  departmentName?: string | null;
};

type TeacherOption = {
  id: string;
  fullName?: string;
  name?: string;
  email?: string;
};

function emptyReportFromUser(u: RawUser): Report {
  const dept =
    typeof u.department === "string"
      ? u.department
      : u.department?.name ?? null;
  const batch =
    typeof u.batch === "string" ? u.batch : u.batch?.code ?? null;
  return {
    user: {
      id: u.id,
      fullName: u.fullName || u.name || u.email,
      email: u.email,
      accountType: u.accountType || "STUDENT",
      status: u.status,
      track: u.track,
      designation: u.designation,
      experience: u.experience,
      bio: u.bio,
      department: dept,
      batch,
      batchId: u.batchId ?? null,
      phone: u.phone,
      profileImage: u.profileImage,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
      monthlyFee: u.monthlyFee,
      totalCourseFee: u.totalCourseFee,
      paymentType: u.paymentType,
      installment1Amount: u.installment1Amount,
      installment2Amount: u.installment2Amount,
      courseDurationMonths: u.courseDurationMonths,
      teacherId: u.teacherId ?? u.assignedTeacher?.id ?? u.enrollments?.[0]?.teacherId ?? null,
      teacherName: u.assignedTeacher?.name ?? null,
      enrollmentStatus: u.enrollments?.[0]?.status ?? null,
      enrollmentStartDate:
        u.enrollments?.[0]?.enrolledAt?.slice(0, 10) ?? null,
      courseStartDate: u.enrollments?.[0]?.startDate ?? null,
      credentialsSentAt: u.credentialsSentAt ?? null,
      credentialsEmailCount: u.credentialsEmailCount ?? 0,
    },
    attendancePercent: 0,
    feesPending: 0,
    feesPaid: 0,
    courses: [],
    recentAttendance: [],
    fees: [],
    tasks: [],
  };
}

function mergeUserDetail(data: Report, detail: RawUser | null): Report {
  const firstEnr = detail?.enrollments?.[0] ?? null;
  const reportTeacher = data.courses.find((c) => c.teacherName)?.teacherName;
  return {
    ...data,
    user: {
      ...data.user,
      batchId: detail?.batchId ?? data.user.batchId ?? null,
      experience: detail?.experience ?? data.user.experience ?? null,
      bio: detail?.bio ?? data.user.bio ?? null,
      monthlyFee: detail?.monthlyFee ?? data.user.monthlyFee ?? null,
      totalCourseFee:
        detail?.totalCourseFee ?? data.user.totalCourseFee ?? null,
      paymentType: detail?.paymentType ?? data.user.paymentType ?? null,
      installment1Amount:
        detail?.installment1Amount ?? data.user.installment1Amount ?? null,
      installment2Amount:
        detail?.installment2Amount ?? data.user.installment2Amount ?? null,
      courseDurationMonths:
        detail?.courseDurationMonths ?? data.user.courseDurationMonths ?? null,
      teacherId:
        detail?.teacherId ??
        detail?.assignedTeacher?.id ??
        data.user.teacherId ??
        null,
      teacherName:
        detail?.assignedTeacher?.name ??
        reportTeacher ??
        data.user.teacherName ??
        null,
      enrollmentStatus:
        firstEnr?.status ?? data.user.enrollmentStatus ?? null,
      enrollmentStartDate:
        firstEnr?.enrolledAt?.slice(0, 10) ??
        data.user.enrollmentStartDate ??
        null,
      courseStartDate: firstEnr?.startDate ?? data.user.courseStartDate ?? null,
      credentialsSentAt:
        detail?.credentialsSentAt ?? data.user.credentialsSentAt ?? null,
      credentialsEmailCount:
        detail?.credentialsEmailCount ?? data.user.credentialsEmailCount ?? 0,
    },
  };
}

export default function UserProfilePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { show } = useSnackbar();
  const confirm = useConfirm();
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [shiftStart, setShiftStart] = useState("10:00");
  const [shiftEnd, setShiftEnd] = useState("18:00");
  const [shiftSaving, setShiftSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [credModal, setCredModal] = useState<{
    credentials: CredentialView;
    title: string;
    subtitle: string;
    sentAt?: string | null;
    error?: string | null;
  } | null>(null);
  const [credSending, setCredSending] = useState(false);
  const [hoursPeriod, setHoursPeriod] = useState<"today" | "week" | "month">(
    "today"
  );
  const [hoursSummary, setHoursSummary] = useState<{
    expectedHours: number;
    workedHours: number;
    missingHours: number;
    overtimeHours: number;
    presentDays: number;
    absentDays: number;
    leaveDays: number;
    lateArrivals: number;
    earlyDepartures: number;
    days: Array<{
      date: string;
      status: string;
      checkInAt: string | null;
      checkOutAt: string | null;
      workedHours: number;
      missingHours: number;
      expectedHours: number;
      note: string | null;
    }>;
  } | null>(null);
  const [catalog, setCatalog] = useState<Array<{ id: string; title: string }>>(
    []
  );
  const [batchOptions, setBatchOptions] = useState<BatchOption[]>([]);
  const [staffOptions, setStaffOptions] = useState<TeacherOption[]>([]);
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    accountType: "STUDENT",
    status: "ACTIVE",
    phone: "",
    track: "",
    designation: "",
    experience: "",
    bio: "",
    batchId: "",
    monthlyFee: "",
    totalCourseFee: "",
    paymentType: "MONTHLY",
    installment1Amount: "",
    installment2Amount: "",
    courseDurationMonths: "",
    teacherId: "",
    enrollmentStatus: "ACTIVE",
    enrollmentStartDate: "",
    courseStartDate: "",
    courseIds: [] as string[],
  });

  function hydrateForm(r: Report) {
    setForm({
      fullName: r.user.fullName || "",
      email: r.user.email || "",
      accountType: r.user.accountType || "STUDENT",
      status: r.user.status || "ACTIVE",
      phone: r.user.phone || "",
      track: r.user.track || "",
      designation: r.user.designation || "",
      experience: r.user.experience || "",
      bio: r.user.bio || "",
      batchId: r.user.batchId || "",
      monthlyFee:
        r.user.monthlyFee != null ? String(r.user.monthlyFee) : "",
      totalCourseFee:
        r.user.totalCourseFee != null ? String(r.user.totalCourseFee) : "",
      paymentType: r.user.paymentType || "MONTHLY",
      installment1Amount:
        r.user.installment1Amount != null
          ? String(r.user.installment1Amount)
          : "",
      installment2Amount:
        r.user.installment2Amount != null
          ? String(r.user.installment2Amount)
          : "",
      courseDurationMonths:
        r.user.courseDurationMonths != null
          ? String(r.user.courseDurationMonths)
          : "",
      teacherId: r.user.teacherId || "",
      enrollmentStatus: r.user.enrollmentStatus || "ACTIVE",
      enrollmentStartDate: r.user.enrollmentStartDate || "",
      courseStartDate: r.user.courseStartDate || "",
      courseIds: r.courses.map((c) => c.id),
    });
  }

  async function refreshProfile() {
    if (!params?.id) return;
    try {
      const [data, detail] = await Promise.all([
        api<Report>(`/reports/users/${params.id}`),
        api<RawUser>(`/users/${params.id}`).catch(() => null),
      ]);
      const merged = mergeUserDetail(data, detail);
      setReport(merged);
      hydrateForm(merged);
    } catch {
      const user = await api<RawUser>(`/users/${params.id}`);
      const r = emptyReportFromUser(user);
      setReport(r);
      hydrateForm(r);
    }
  }

  useEffect(() => {
    if (!params?.id) return;
    let cancelled = false;
    (async () => {
      try {
        const [data, detail] = await Promise.all([
          api<Report>(`/reports/users/${params.id}`),
          api<RawUser>(`/users/${params.id}`).catch(() => null),
        ]);
        if (!cancelled) {
          const merged = mergeUserDetail(data, detail);
          setReport(merged);
          hydrateForm(merged);
        }
      } catch (reportErr) {
        try {
          const user = await api<RawUser>(`/users/${params.id}`);
          if (!cancelled) {
            const r = emptyReportFromUser(user);
            setReport(r);
            hydrateForm(r);
          }
        } catch {
          if (!cancelled) {
            setError(
              reportErr instanceof Error
                ? reportErr.message
                : "Could not load this user"
            );
          }
        }
      }
      try {
        const sch = await api<{ startTime?: string; endTime?: string }>(
          `/system/schedule/${params.id}`
        );
        if (!cancelled) {
          if (sch.startTime) setShiftStart(sch.startTime);
          if (sch.endTime) setShiftEnd(sch.endTime);
        }
      } catch {
        /* role defaults apply */
      }
      try {
        const hours = await api<{
          expectedHours: number;
          workedHours: number;
          missingHours: number;
          overtimeHours: number;
          presentDays: number;
          absentDays: number;
          leaveDays: number;
          lateArrivals: number;
          earlyDepartures: number;
          days: Array<{
            date: string;
            status: string;
            checkInAt: string | null;
            checkOutAt: string | null;
            workedHours: number;
            missingHours: number;
            expectedHours: number;
            note: string | null;
          }>;
        }>(`/attendance/staff/${params.id}/summary?period=today`);
        if (!cancelled) setHoursSummary(hours);
      } catch {
        if (!cancelled) setHoursSummary(null);
      }
      try {
        const courses = await api<Array<{ id: string; title: string }>>(
          "/courses?all=1"
        );
        if (!cancelled) {
          setCatalog(
            courses.map((c) => ({ id: c.id, title: c.title })).sort((a, b) =>
              a.title.localeCompare(b.title)
            )
          );
        }
      } catch {
        /* optional */
      }
      try {
        const batches = await api<BatchOption[]>("/users/meta/batches");
        if (!cancelled) setBatchOptions(batches);
      } catch {
        if (!cancelled) setBatchOptions([]);
      }
      try {
        const staff = await api<{ items: TeacherOption[] }>(
          "/users?accountType=STAFF&pageSize=100"
        );
        if (!cancelled) setStaffOptions(staff.items ?? []);
      } catch {
        if (!cancelled) setStaffOptions([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [params?.id]);

  useEffect(() => {
    const onUserUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<Record<string, unknown>>).detail;
      const userId = String(detail?.userId || "");
      if (userId && userId !== params?.id) return;
      if (editing) return;
      void refreshProfile();
    };
    window.addEventListener("lms:user-updated", onUserUpdated);
    return () => window.removeEventListener("lms:user-updated", onUserUpdated);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params?.id, editing]);

  if (error) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="User profile"
          description="View and manage this account."
          icon={UserRound}
        />
        <div className="glass-card flex flex-col items-center gap-3 p-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <UserRound className="h-6 w-6" />
          </span>
          <p className="text-sm font-semibold text-slate-900">
            Could not load this user
          </p>
          <p className="max-w-md text-xs text-slate-500">{error}</p>
          <Button asChild variant="secondary" size="sm">
            <Link href="/users">Back to users</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (!report) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="User profile"
          description="Loading profile details…"
          icon={UserRound}
        />
        <div className="glass-card space-y-5 p-5">
          <div className="flex items-center gap-4">
            <Skeleton className="h-14 w-14 rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-3 w-60" />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-[#EEF3FA] p-4">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="mt-3 h-7 w-28" />
              </div>
            ))}
          </div>
          <div className="space-y-3">
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-5/6" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      </div>
    );
  }

  const u = report.user;
  const isStudent = u.accountType === "STUDENT";
  const isTeacher = u.accountType === "STAFF";
  const isIntern = u.accountType === "INTERN";
  const suspended = u.status === "INACTIVE";
  const backHref = isStudent
    ? "/students"
    : isTeacher
      ? "/staff"
      : isIntern
        ? "/interns"
        : "/users";

  async function deleteUserForever() {
    if (!params?.id || !report) return;
    const name = report.user.fullName;
    const confirmed = await confirm({
      title: "Delete account permanently?",
      message: `${name}’s courses, fees, attendance, chats, tasks and all account data will be wiped. They will not be able to log in again with this email/password.\n\nThis cannot be undone.`,
      confirmLabel: "Delete account",
      tone: "danger",
    });
    if (!confirmed) return;
    setDeleting(true);
    try {
      await api(`/users/${params.id}`, { method: "DELETE" });
      show(`${name} deleted. All data removed.`);
      router.replace(backHref);
    } catch (e) {
      show(e instanceof Error ? e.message : "Delete failed", "error");
      setDeleting(false);
    }
  }

  async function resetUserPassword() {
    if (!params?.id) return;
    const confirmed = await confirm({
      title: "Reset login password?",
      message:
        "A new unique password will be generated and the current password will stop working immediately. Active sessions will be signed out.",
      confirmLabel: "Reset password",
      tone: "warning",
    });
    if (!confirmed) return;
    setPasswordBusy(true);
    try {
      const res = await api<{
        credentials: CredentialView;
        emailed: boolean;
        emailError?: string | null;
        sentAt?: string | null;
        status: string;
      }>(`/users/${params.id}/reset-password`, { method: "POST" });
      setCredModal({
        credentials: res.credentials,
        title: "Password Reset — New Login Credentials",
        subtitle: res.emailed
          ? `A new password was generated and emailed to ${res.credentials.email}.`
          : "A new password was generated. The email could not be sent — review the credentials below.",
        sentAt: res.sentAt ?? null,
        error: res.emailError ?? null,
      });
      show(
        res.emailed
          ? "Password reset and login credentials emailed"
          : "Password reset — email not sent",
        res.emailed ? "info" : "error"
      );
      await refreshProfile();
    } catch (e) {
      show(e instanceof Error ? e.message : "Password reset failed", "error");
    } finally {
      setPasswordBusy(false);
    }
  }

  async function resendCredentials() {
    if (!params?.id) return;
    const confirmed = await confirm({
      title: "Resend login credentials?",
      message:
        "A new unique password will be generated and emailed to the user. The current password will stop working immediately and active sessions will be signed out.",
      confirmLabel: "Resend credentials",
      tone: "warning",
    });
    if (!confirmed) return;
    setPasswordBusy(true);
    try {
      const res = await api<{
        credentials: CredentialView;
        sentAt: string;
        status: string;
      }>(`/users/${params.id}/resend-credentials`, { method: "POST" });
      setCredModal({
        credentials: res.credentials,
        title: "Login Credentials Sent",
        subtitle: `New login credentials were emailed to ${res.credentials.email}.`,
        sentAt: res.sentAt,
        error: null,
      });
      show(`Login credentials sent to ${res.credentials.email}`);
      await refreshProfile();
    } catch (e) {
      show(
        e instanceof Error ? e.message : "Could not resend credentials",
        "error"
      );
    } finally {
      setPasswordBusy(false);
    }
  }

  async function toggleSuspend() {
    if (!params?.id || !report) return;
    const isSuspended = report.user.status === "INACTIVE";
    const nextStatus = isSuspended ? "ACTIVE" : "INACTIVE";
    const name = report.user.fullName;
    const confirmed = isSuspended
      ? await confirm({
          title: "Activate account?",
          message: `${name} will be able to sign in again.`,
          confirmLabel: "Activate user",
        })
      : await confirm({
          title: "Suspend account?",
          message: `${name} will be signed out immediately and blocked from signing in until reactivated.`,
          confirmLabel: "Suspend user",
          tone: "danger",
        });
    if (!confirmed) return;
    setStatusBusy(true);
    try {
      await api(`/users/${params.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      show(isSuspended ? `${name} activated` : `${name} suspended`);
      await refreshProfile();
    } catch (e) {
      show(
        e instanceof Error ? e.message : "Could not update account status",
        "error"
      );
    } finally {
      setStatusBusy(false);
    }
  }

  async function sendModalCredentials() {
    const current = credModal;
    if (!current || !params?.id) return;
    setCredSending(true);
    try {
      const res = await api<{ sentAt: string; status: string }>(
        `/users/${current.credentials.userId}/send-credentials`,
        {
          method: "POST",
          body: JSON.stringify({ password: current.credentials.password }),
        }
      );
      setCredModal((prev) =>
        prev ? { ...prev, sentAt: res.sentAt, error: null } : prev
      );
      show(`Login credentials sent to ${current.credentials.email}`);
      await refreshProfile();
    } catch (e) {
      const msg =
        e instanceof Error ? e.message : "Could not send credentials email";
      setCredModal((prev) => (prev ? { ...prev, error: msg } : prev));
      show(msg, "error");
    } finally {
      setCredSending(false);
    }
  }

  async function saveUser(e: FormEvent) {
    e.preventDefault();
    if (!params?.id) return;
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        accountType: form.accountType,
        status: form.status,
        phone: form.phone.trim() || null,
        track: form.track.trim() || null,
        designation: form.designation.trim() || null,
        experience: form.experience.trim() || null,
        bio: form.bio.trim() || null,
        batchId: form.batchId.trim() || null,
      };
      if (form.accountType === "STUDENT") {
        body.courseIds = form.courseIds;
        body.teacherId = form.teacherId.trim() || null;
        body.enrollmentStatus = form.enrollmentStatus || "ACTIVE";
        if (form.enrollmentStartDate.trim()) {
          body.enrollmentStartDate = form.enrollmentStartDate.trim();
        }
        if (form.courseStartDate.trim()) {
          body.courseStartDate = form.courseStartDate.trim();
        }
      }
      if (form.accountType === "STUDENT") {
        const monthly = Number(form.monthlyFee);
        const total = Number(form.totalCourseFee);
        const months = Number(form.courseDurationMonths);
        const inst1 = Number(form.installment1Amount);
        const inst2 = Number(form.installment2Amount);
        if (form.monthlyFee.trim() !== "" && !Number.isNaN(monthly))
          body.monthlyFee = monthly;
        if (form.totalCourseFee.trim() !== "" && !Number.isNaN(total))
          body.totalCourseFee = total;
        if (form.courseDurationMonths.trim() !== "" && !Number.isNaN(months))
          body.courseDurationMonths = months;
        body.paymentType = form.paymentType;
        if (form.paymentType === "TWO_INSTALLMENTS") {
          if (form.installment1Amount.trim() !== "" && !Number.isNaN(inst1))
            body.installment1Amount = inst1;
          if (form.installment2Amount.trim() !== "" && !Number.isNaN(inst2))
            body.installment2Amount = inst2;
        }
      }
      await api(`/users/${params.id}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      show("User saved");
      setEditing(false);
      await refreshProfile();
    } catch (err) {
      show(err instanceof Error ? err.message : "Save failed", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        className="mb-0"
        title={u.fullName}
        description={u.email}
        leading={
          <UserAvatar
            name={u.fullName}
            email={u.email}
            accountType={u.accountType}
            src={u.profileImage}
            size="lg"
          />
        }
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{roleLabel(u.accountType)}</Badge>
            {u.status ? (
              <Badge variant={accountStatusBadgeVariant(u.status)}>
                {accountStatusLabel(u.status)}
              </Badge>
            ) : null}
            {u.track ? <Badge variant="outline">{u.track}</Badge> : null}
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {u.accountType !== "SUPER_ADMIN" ? (
              <Button asChild size="sm">
                <Link href={`/inbox?userId=${encodeURIComponent(u.id)}`}>
                  Chat
                </Link>
              </Button>
            ) : null}
            {isStudent ? (
              <Button asChild variant="secondary" size="sm">
                <Link href="/fees">Student fees</Link>
              </Button>
            ) : null}
            <Button asChild variant="secondary" size="sm">
              <Link href={backHref}>Back</Link>
            </Button>
          </div>
        }
      />

      {u.accountType !== "SUPER_ADMIN" ? (
        <div className="glass-card flex flex-col gap-3 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Account controls
            </h2>
            <p className="text-xs text-slate-500">
              Update profile details, issue login credentials, or manage
              account access.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                hydrateForm(report);
                setEditing((v) => !v);
              }}
            >
              {editing ? "Cancel edit" : "Edit user"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={passwordBusy || suspended}
              title={
                suspended
                  ? "Activate the account before issuing credentials"
                  : undefined
              }
              onClick={() => void resetUserPassword()}
            >
              {passwordBusy ? "Working…" : "Reset password"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={passwordBusy || suspended}
              title={
                suspended
                  ? "Activate the account before sending credentials"
                  : undefined
              }
              onClick={() => void resendCredentials()}
            >
              Resend credentials
            </Button>
            <Button
              type="button"
              variant={suspended ? "default" : "destructive"}
              size="sm"
              disabled={statusBusy}
              onClick={() => void toggleSuspend()}
            >
              {statusBusy
                ? "Working…"
                : suspended
                  ? "Activate user"
                  : "Suspend user"}
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={deleting}
              onClick={() => void deleteUserForever()}
            >
              {deleting ? "Deleting…" : "Delete account"}
            </Button>
          </div>
        </div>
      ) : null}

      {editing ? (
        <form
          onSubmit={saveUser}
          className="glass-card space-y-4 p-5"
          autoComplete="off"
        >
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Edit user</h3>
            <p className="text-xs text-slate-500">
              Name, email, type, status, track, phone &amp; course enrollments
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Full name</Label>
              <Input
                value={form.fullName}
                onChange={(e) =>
                  setForm((f) => ({ ...f, fullName: e.target.value }))
                }
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Email</Label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) =>
                  setForm((f) => ({ ...f, email: e.target.value }))
                }
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Type</Label>
              <NativeSelect
                value={form.accountType}
                onChange={(e) =>
                  setForm((f) => ({ ...f, accountType: e.target.value }))
                }
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {roleLabel(t)}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label>Status</Label>
              <NativeSelect
                value={form.status}
                onChange={(e) =>
                  setForm((f) => ({ ...f, status: e.target.value }))
                }
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {accountStatusLabel(s)}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label>Phone</Label>
              <Input
                value={form.phone}
                onChange={(e) =>
                  setForm((f) => ({ ...f, phone: e.target.value }))
                }
                placeholder="03xx-xxxxxxx"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Track</Label>
              <Input
                value={form.track}
                onChange={(e) =>
                  setForm((f) => ({ ...f, track: e.target.value }))
                }
                placeholder="Flutter / Frontend / teaching track"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Designation</Label>
              <Input
                value={form.designation}
                onChange={(e) =>
                  setForm((f) => ({ ...f, designation: e.target.value }))
                }
              />
            </div>
            {form.accountType === "STAFF" ? (
              <>
                <div className="space-y-1.5">
                  <Label>Instructor experience</Label>
                  <Input
                    value={form.experience}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, experience: e.target.value }))
                    }
                    placeholder="e.g. 5 years Flutter"
                  />
                </div>
                <div className="space-y-1.5 md:col-span-2">
                  <Label>Instructor profile / bio</Label>
                  <Input
                    value={form.bio}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, bio: e.target.value }))
                    }
                    placeholder="Short profile shown on course details"
                  />
                </div>
              </>
            ) : null}
            {form.accountType === "STUDENT" ? (
              <>
                <div className="space-y-1.5">
                  <Label>Batch</Label>
                  <NativeSelect
                    value={form.batchId}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, batchId: e.target.value }))
                    }
                  >
                    <option value="">No batch assigned</option>
                    {batchOptions.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.code}
                        {b.name ? ` — ${b.name}` : ""}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <div className="space-y-1.5">
                  <Label>Assigned teacher</Label>
                  <NativeSelect
                    value={form.teacherId}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, teacherId: e.target.value }))
                    }
                  >
                    <option value="">Course instructor (default)</option>
                    {form.teacherId &&
                    !staffOptions.some((s) => s.id === form.teacherId) ? (
                      <option value={form.teacherId}>
                        {report?.user.teacherName || "Current teacher"}
                      </option>
                    ) : null}
                    {staffOptions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName || s.name || s.email}
                        {s.email ? ` — ${s.email}` : ""}
                      </option>
                    ))}
                  </NativeSelect>
                  <p className="text-xs text-slate-500">
                    Teacher who sees this student in Teaching roster
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label>Enrollment status</Label>
                  <NativeSelect
                    value={form.enrollmentStatus}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        enrollmentStatus: e.target.value,
                      }))
                    }
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="PENDING">Pending</option>
                    <option value="COMPLETED">Completed</option>
                    <option value="SUSPENDED">Suspended</option>
                  </NativeSelect>
                </div>
                <div className="space-y-1.5">
                  <Label>Enrollment date</Label>
                  <Input
                    type="date"
                    value={form.enrollmentStartDate}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        enrollmentStartDate: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Course start date</Label>
                  <Input
                    type="date"
                    value={form.courseStartDate}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        courseStartDate: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Monthly fee (Rs)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={form.monthlyFee}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, monthlyFee: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Total course fee (Rs)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={form.totalCourseFee}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, totalCourseFee: e.target.value }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Duration (months)</Label>
                  <Input
                    type="number"
                    min={1}
                    value={form.courseDurationMonths}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        courseDurationMonths: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Payment type</Label>
                  <NativeSelect
                    value={form.paymentType}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, paymentType: e.target.value }))
                    }
                  >
                    <option value="MONTHLY">MONTHLY</option>
                    <option value="TWO_INSTALLMENTS">TWO INSTALLMENTS</option>
                    <option value="CUSTOM">CUSTOM</option>
                  </NativeSelect>
                </div>
                {form.paymentType === "TWO_INSTALLMENTS" ? (
                  <>
                    <div className="space-y-1.5">
                      <Label>Installment 1 (Rs)</Label>
                      <Input
                        type="number"
                        min={0}
                        value={form.installment1Amount}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            installment1Amount: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Installment 2 (Rs)</Label>
                      <Input
                        type="number"
                        min={0}
                        value={form.installment2Amount}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            installment2Amount: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </>
                ) : null}
              </>
            ) : null}
            <div className="space-y-1.5 md:col-span-2">
              <Label>Login password</Label>
              <p className="text-xs text-slate-500">
                Passwords are generated by the system and stored securely
                hashed. Use <strong>Reset password</strong> or{" "}
                <strong>Resend credentials</strong> to issue a new unique
                password and email it to the user.
              </p>
            </div>
          </div>

          {form.accountType === "STUDENT" ? (
            <div className="space-y-2">
              <Label>Courses (enrollment)</Label>
              <p className="text-xs text-slate-500">
                Select courses this student should be enrolled in
              </p>
              <div className="grid max-h-48 gap-2 overflow-y-auto rounded-xl border border-slate-100 p-3 sm:grid-cols-2">
                {catalog.map((c) => {
                  const checked = form.courseIds.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className="flex cursor-pointer items-center gap-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setForm((f) => ({
                            ...f,
                            courseIds: checked
                              ? f.courseIds.filter((id) => id !== c.id)
                              : [...f.courseIds, c.id],
                          }))
                        }
                      />
                      <span>{c.title}</span>
                    </label>
                  );
                })}
                {catalog.length === 0 ? (
                  <p className="text-sm text-slate-400">No courses in catalog</p>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3 text-xs text-slate-500">
              Teachers and staff are never enrolled as students. Assign a
              teacher on the course instead.
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save changes"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                hydrateForm(report);
                setEditing(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Attendance"
          value={`${report.attendancePercent}%`}
          icon={CalendarCheck}
          tone="blue"
        />
        {isStudent ? (
          <>
            <StatCard
              label="Fees pending"
              value={`Rs ${report.feesPending.toLocaleString()}`}
              icon={Wallet}
              tone="amber"
            />
            <StatCard
              label="Fees paid"
              value={`Rs ${report.feesPaid.toLocaleString()}`}
              icon={Wallet}
              tone="emerald"
            />
            <StatCard
              label="Courses"
              value={String(report.courses.length)}
              icon={BookOpen}
              tone="sky"
            />
          </>
        ) : (
          <>
            <StatCard
              label="Open / tasks"
              value={String(report.tasks?.length ?? 0)}
              icon={ListTodo}
              tone="violet"
            />
            <StatCard
              label="Department"
              value={u.department || "—"}
              icon={Building2}
              tone="slate"
            />
            <StatCard
              label="Phone"
              value={u.phone || "—"}
              icon={PhoneCall}
              tone="slate"
            />
          </>
        )}
      </div>

      {!isStudent && params?.id ? (
        <div className="glass-card space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Working hours</h3>
            <FilterPills
              options={[
                { id: "today", label: "Today" },
                { id: "week", label: "Week" },
                { id: "month", label: "Month" },
              ]}
              value={hoursPeriod}
              onChange={(p) => {
                const period = p as "today" | "week" | "month";
                setHoursPeriod(period);
                api<NonNullable<typeof hoursSummary>>(
                  `/attendance/staff/${params.id}/summary?period=${period}`
                )
                  .then(setHoursSummary)
                  .catch((e) => show(String(e), "error"));
              }}
            />
            </div>
          </div>
          {hoursSummary ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard
                  label="Expected"
                  value={`${hoursSummary.expectedHours}h`}
                  icon={Clock}
                  tone="slate"
                />
                <StatCard
                  label="Worked"
                  value={`${hoursSummary.workedHours}h`}
                  icon={Clock}
                  tone="blue"
                />
                <StatCard
                  label="Missing"
                  value={`${hoursSummary.missingHours}h`}
                  icon={Clock}
                  tone="rose"
                />
                <StatCard
                  label="Overtime"
                  value={`${hoursSummary.overtimeHours}h`}
                  icon={Clock}
                  tone="emerald"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm text-slate-600">
                <p>Present: {hoursSummary.presentDays}</p>
                <p>Absent: {hoursSummary.absentDays}</p>
                <p>Leave days: {hoursSummary.leaveDays}</p>
                <p>
                  Late / early: {hoursSummary.lateArrivals} /{" "}
                  {hoursSummary.earlyDepartures}
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">In</th>
                      <th className="py-2 pr-3">Out</th>
                      <th className="py-2 pr-3">Worked</th>
                      <th className="py-2 pr-3">Missing</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hoursSummary.days
                      .filter((d) => d.status !== "OFF")
                      .map((d) => (
                        <tr key={d.date} className="border-t border-slate-100">
                          <td className="py-2 pr-3">{d.date}</td>
                          <td className="py-2 pr-3">{d.status}</td>
                          <td className="py-2 pr-3">
                            {d.checkInAt
                              ? new Date(d.checkInAt).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : "—"}
                          </td>
                          <td className="py-2 pr-3">
                            {d.checkOutAt
                              ? new Date(d.checkOutAt).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : "—"}
                          </td>
                          <td className="py-2 pr-3">{d.workedHours}h</td>
                          <td className="py-2 pr-3 text-rose-600">
                            {d.missingHours}h
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500">
              No working-hours summary yet.
            </p>
          )}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="glass-card p-5">
          <h3 className="mb-3 font-semibold">Details</h3>
          <dl className="space-y-2 text-sm">
            <Row label="Role" value={roleLabel(u.accountType)} />
            <Row label="Status" value={accountStatusLabel(u.status)} />
            <Row
              label="Credentials email"
              value={
                u.credentialsSentAt
                  ? `${new Date(u.credentialsSentAt).toLocaleString()}${
                      u.credentialsEmailCount
                        ? ` (${u.credentialsEmailCount}×)`
                        : ""
                    }`
                  : "Not sent yet"
              }
            />
            <Row label="Email" value={u.email} />
            <Row label="Phone" value={u.phone || "—"} />
            <Row label="Track" value={u.track || "—"} />
            <Row label="Designation" value={u.designation || "—"} />
            <Row label="Department" value={u.department || "—"} />
            <Row label="Batch" value={u.batch || "—"} />
            <Row
              label="Created"
              value={
                u.createdAt
                  ? new Date(u.createdAt).toLocaleString()
                  : "-"
              }
            />
            {isIntern ? (
              <Row
                label="Internship"
                value={
                  u.internshipStart || u.internshipEnd
                    ? `${u.internshipStart || "?"} → ${u.internshipEnd || "?"}`
                    : "-"
                }
              />
            ) : null}
            {isStudent ? (
              <>
                <Row
                  label="Assigned teacher"
                  value={
                    u.teacherId ? (
                      <Link
                        href={`/users/${u.teacherId}`}
                        className="text-blue-600 hover:underline"
                      >
                        {u.teacherName || "View teacher"}
                      </Link>
                    ) : (
                      u.teacherName || "Course instructor"
                    )
                  }
                />
                <Row
                  label="Enrollment status"
                  value={u.enrollmentStatus || "ACTIVE"}
                />
                <Row
                  label="Enrolled on"
                  value={u.enrollmentStartDate || "—"}
                />
                <Row
                  label="Course start"
                  value={u.courseStartDate || "—"}
                />
              </>
            ) : null}
            <Row
              label="Last login"
              value={
                u.lastLoginAt
                  ? new Date(u.lastLoginAt).toLocaleString()
                  : "Never"
              }
            />
            <Row
              label="Joined"
              value={
                u.createdAt ? new Date(u.createdAt).toLocaleDateString() : "-"
              }
            />
          </dl>
          {u.accountType !== "SUPER_ADMIN" ? (
            <div className="mt-4 border-t border-slate-100 pt-4">
              <p className="mb-1 text-sm font-medium text-slate-800">
                Login credentials
              </p>
              <p className="mb-3 text-xs text-slate-500">
                Passwords are stored hashed and can never be viewed later. Reset
                or resend credentials to generate a new unique password — you
                can review it before sending the official email.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={passwordBusy || suspended}
                  title={
                    suspended
                      ? "Activate the account before issuing credentials"
                      : undefined
                  }
                  onClick={() => void resetUserPassword()}
                >
                  Reset password
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={passwordBusy || suspended}
                  title={
                    suspended
                      ? "Activate the account before sending credentials"
                      : undefined
                  }
                  onClick={() => void resendCredentials()}
                >
                  Resend login credentials
                </Button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="glass-card space-y-4 p-5">
          <div>
            <h3 className="mb-1 text-sm font-semibold text-slate-900">Shift / auto checkout</h3>
            <p className="mb-3 text-xs text-slate-500">
              Overrides role default. After end time, attendance auto check-out
              (even if still at office).
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Start</Label>
                <Input
                  type="time"
                  className="w-[140px]"
                  value={shiftStart}
                  onChange={(e) => setShiftStart(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">End</Label>
                <Input
                  type="time"
                  className="w-[140px]"
                  value={shiftEnd}
                  onChange={(e) => setShiftEnd(e.target.value)}
                />
              </div>
              <Button
                size="sm"
                disabled={shiftSaving || !params?.id}
                onClick={() => {
                  if (!params?.id) return;
                  setShiftSaving(true);
                  api(`/system/schedule/${params.id}`, {
                    method: "PUT",
                    body: JSON.stringify({
                      startTime: shiftStart,
                      endTime: shiftEnd,
                      active: true,
                    }),
                  })
                    .then(() => show("Shift saved"))
                    .catch((e) =>
                      show(e instanceof Error ? e.message : "Failed", "error")
                    )
                    .finally(() => setShiftSaving(false));
                }}
              >
                {shiftSaving ? "Saving…" : "Save shift"}
              </Button>
            </div>
          </div>
          <div>
            <h3 className="mb-3 font-semibold">Recent attendance</h3>
            <ul className="space-y-2 text-sm">
              {report.recentAttendance.map((a, i) => (
                <li
                  key={`${a.date}-${i}`}
                  className="flex justify-between border-t border-slate-100 pt-2 first:border-0 first:pt-0"
                >
                  <span>
                    {a.date}
                    {a.courseTitle ? `, ${a.courseTitle}` : ""}
                  </span>
                  <span className="font-medium">{a.status}</span>
                </li>
              ))}
              {report.recentAttendance.length === 0 ? (
                <li className="text-slate-500">No attendance yet</li>
              ) : null}
            </ul>
          </div>
        </div>
      </div>

      {isStudent ? (
        <>
          <div className="glass-card p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Courses</h3>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  hydrateForm(report);
                  setEditing(true);
                }}
              >
                Change teacher / courses
              </Button>
            </div>
            <ul className="space-y-2 text-sm">
              {report.courses.map((c) => (
                <li
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 first:border-0 first:pt-0"
                >
                  <span>
                    <Link
                      href={`/courses/${c.id}`}
                      className="font-medium text-slate-900 hover:text-blue-700"
                    >
                      {c.title}
                    </Link>
                    {c.batch ? `, ${c.batch}` : ""}
                    <span className="mt-0.5 block text-xs text-slate-500">
                      {c.teacherName ? `Teacher: ${c.teacherName} · ` : ""}
                      {c.enrollmentStatus || "ACTIVE"}
                      {c.startDate ? ` · starts ${c.startDate}` : ""}
                    </span>
                  </span>
                  <span className="text-right font-medium">
                    {c.progressPercent}%, {c.feeStatus || "—"}
                    <span className="mt-0.5 block text-xs font-normal text-slate-500">
                      Paid Rs {c.paidAmount.toLocaleString()} / Total Rs{" "}
                      {c.totalFee.toLocaleString()}
                      {typeof c.remainingBalance === "number"
                        ? ` · Remaining Rs ${c.remainingBalance.toLocaleString()}`
                        : ""}
                    </span>
                  </span>
                </li>
              ))}
              {report.courses.length === 0 ? (
                <li className="text-slate-500">No enrollments</li>
              ) : null}
            </ul>
          </div>
          <div className="glass-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-semibold">Fee history</h3>
              <Link href="/fees" className="text-sm text-blue-600 hover:underline">
                Open fees module
              </Link>
            </div>
            <ul className="space-y-2 text-sm">
              {report.fees.map((f) => (
                <li
                  key={f.id}
                  className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-2 first:border-0 first:pt-0"
                >
                  <span>
                    {f.courseTitle}, {f.month}
                  </span>
                  <span className="font-medium">
                    Rs {f.amount.toLocaleString()}, {f.status}
                  </span>
                </li>
              ))}
              {report.fees.length === 0 ? (
                <li className="text-slate-500">No fee cases</li>
              ) : null}
            </ul>
          </div>
        </>
      ) : (
        <div className="space-y-4">
          {isTeacher ? (
            <>
              <div className="glass-card p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">Taught courses</h3>
                  <Button asChild size="sm" variant="secondary">
                    <Link href="/courses">Open courses</Link>
                  </Button>
                </div>
                <ul className="space-y-2 text-sm">
                  {(report.taughtCourses || []).map((c) => (
                    <li
                      key={c.id}
                      className="flex justify-between gap-3 border-t border-slate-100 pt-2 first:border-0 first:pt-0"
                    >
                      <span>
                        <Link
                          href={`/courses/${c.id}`}
                          className="font-medium text-slate-900 hover:text-blue-700"
                        >
                          {c.title}
                        </Link>
                        {c.batch ? `, ${c.batch}` : ""}
                      </span>
                      <span className="font-medium whitespace-nowrap">
                        {c.enrolledCount} student
                        {c.enrolledCount === 1 ? "" : "s"}
                      </span>
                    </li>
                  ))}
                  {(report.taughtCourses || []).length === 0 ? (
                    <li className="text-slate-500">
                      No courses assigned yet. Set this teacher as Instructor
                      on a course, or assign students from a student profile.
                    </li>
                  ) : null}
                </ul>
              </div>
              <div className="glass-card p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">
                    Students ({report.teachingStudents?.length ?? 0})
                  </h3>
                  <Button asChild size="sm" variant="secondary">
                    <Link href="/students">Open students</Link>
                  </Button>
                </div>
                <ul className="space-y-2 text-sm">
                  {(report.teachingStudents || []).map((st) => (
                    <li
                      key={st.id}
                      className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 first:border-0 first:pt-0"
                    >
                      <span>
                        <Link
                          href={`/users/${st.id}`}
                          className="font-medium text-slate-900 hover:text-blue-700"
                        >
                          {st.name}
                        </Link>
                        <span className="mt-0.5 block text-xs text-slate-500">
                          {st.email}
                        </span>
                      </span>
                      <span className="text-right text-xs text-slate-500">
                        {st.courses.map((c, i) => (
                          <span key={c.id}>
                            {i > 0 ? ", " : ""}
                            <Link
                              href={`/courses/${c.id}`}
                              className="hover:text-blue-700"
                            >
                              {c.title}
                            </Link>
                          </span>
                        ))}
                      </span>
                    </li>
                  ))}
                  {(report.teachingStudents || []).length === 0 ? (
                    <li className="text-slate-500">
                      No students assigned yet. Open a student profile and set
                      “Assigned teacher” to this teacher, or set the course
                      Instructor.
                    </li>
                  ) : null}
                </ul>
              </div>
            </>
          ) : null}
          {isIntern ? (
            <div className="glass-card p-5">
              <h3 className="mb-3 font-semibold">Projects</h3>
              <ul className="space-y-2 text-sm">
                {(report.projects || []).map((p) => (
                  <li
                    key={p.id}
                    className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-2 first:border-0 first:pt-0"
                  >
                    <span>
                      {p.title}
                      {p.techStack ? `, ${p.techStack}` : ""}
                    </span>
                    <span className="font-medium">
                      {p.progressPercent}%, {p.status}
                    </span>
                  </li>
                ))}
                {(report.projects || []).length === 0 ? (
                  <li className="text-slate-500">No projects yet</li>
                ) : null}
              </ul>
            </div>
          ) : null}
          <div className="glass-card p-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">
              {isIntern ? "Assigned tasks" : "Tasks"}
            </h3>
            <ul className="space-y-2 text-sm">
              {(report.tasks || []).map((t) => (
                <li
                  key={t.id}
                  className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-2 first:border-0 first:pt-0"
                >
                  <span>
                    <span className="font-medium text-slate-900">{t.title}</span>
                    {t.audience ? (
                      <span className="text-slate-500">, {t.audience}</span>
                    ) : null}
                    {t.dueAt ? (
                      <span className="text-slate-500">
                        {" "}
                       , due {t.dueAt.slice(0, 10)}
                      </span>
                    ) : null}
                    <span className="mt-0.5 block text-xs text-slate-500">
                      {t.assignedBy?.trim()
                        ? `Assigned by ${t.assignedBy}`
                        : "Source: Task module (admin/teacher assigned)"}
                    </span>
                  </span>
                  <span className="font-medium">{t.status}</span>
                </li>
              ))}
              {(report.tasks || []).length === 0 ? (
                <li className="text-slate-500">No tasks yet</li>
              ) : null}
            </ul>
          </div>
          {isIntern && report.courses.length > 0 ? (
            <div className="glass-card p-5">
              <h3 className="mb-3 font-semibold">Enrolled courses</h3>
              <ul className="space-y-2 text-sm">
                {report.courses.map((c) => (
                  <li
                    key={c.id}
                    className="flex justify-between border-t border-slate-100 pt-2 first:border-0 first:pt-0"
                  >
                    <span>{c.title}</span>
                    <span className="font-medium">{c.progressPercent}%</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}

      <CredentialsModal
        open={Boolean(credModal)}
        credentials={credModal?.credentials ?? null}
        title={credModal?.title}
        subtitle={credModal?.subtitle}
        sentAt={credModal?.sentAt ?? null}
        sendError={credModal?.error ?? null}
        sending={credSending}
        allowSend
        onSend={() => void sendModalCredentials()}
        onClose={() => {
          if (!credSending) setCredModal(null);
        }}
      />
    </div>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-t border-slate-100 pt-2 first:border-0 first:pt-0">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-medium text-slate-900">{value}</dd>
    </div>
  );
}
