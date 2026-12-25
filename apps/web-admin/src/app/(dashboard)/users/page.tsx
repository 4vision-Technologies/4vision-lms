"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ShieldCheck, Users } from "lucide-react";
import { api } from "@/lib/api";
import { roleLabel } from "@/lib/roles";
import {
  accountStatusBadgeVariant,
  accountStatusLabel,
} from "@/lib/account-status";
import { cn } from "@/lib/utils";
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
import { SearchParamsBoundary } from "@/components/ui/search-params-boundary";
import { PageHeader, PageMetaPill } from "@/components/ui/page-header";
import { SearchInput } from "@/components/ui/search-input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  PaginationBar,
  TableEmptyRow,
  TableSkeletonRows,
} from "@/components/ui/data-table";
import { cacheGet, cacheGetSync, cacheSet } from "@/lib/local-db";

const USERS_PAGE_SIZE = 12;

const USERS_CACHE_KEY = "lms_cache_users_v1";

type UserCourse = {
  id: string;
  title: string;
  batch?: string | null;
  progressPercent?: number;
  enrollmentStatus?: string;
};

type TaughtCourse = { id: string; title: string; batch?: string | null };

type UserRow = {
  id: string;
  name?: string;
  fullName?: string;
  email: string;
  accountType: string;
  status: string;
  track?: string | null;
  phone?: string | null;
  profileImage?: string | null;
  courses?: UserCourse[];
  assignedCourses?: string[];
  taughtCourses?: TaughtCourse[];
  progressPercent?: number;
  batch?: string | null;
  batchName?: string | null;
  pendingEnrollmentRequests?: number;
};

const ACCOUNT_TYPES = ["STUDENT", "STAFF", "INTERN"] as const;

const PAYMENT_TYPES = ["MONTHLY", "TWO_INSTALLMENTS", "CUSTOM"] as const;

type CourseOption = {
  id: string;
  title: string;
  category?: string;
};

const emptyForm = {
  fullName: "",
  email: "",
  accountType: "STUDENT" as (typeof ACCOUNT_TYPES)[number],
  track: "",
  phone: "",
  batchId: "",
};

type BatchOption = {
  id: string;
  code: string;
  name: string;
  departmentName?: string | null;
};

const emptyStudentFee = {
  courseIds: [] as string[],
  courseDurationMonths: "",
  totalCourseFee: "",
  monthlyFee: "",
  paymentType: "MONTHLY" as (typeof PAYMENT_TYPES)[number],
  installment1Amount: "",
  installment2Amount: "",
  feeStartDate: "",
  feeDueDay: "5",
  teacherId: "",
  enrollmentStatus: "ACTIVE",
  enrollmentStartDate: "",
  courseStartDate: "",
};

function assignedCourseLabel(u: UserRow): string {
  if (u.assignedCourses?.length) return u.assignedCourses.join(", ");
  if (u.courses?.length) return u.courses.map((c) => c.title).join(", ");
  if (u.taughtCourses?.length) {
    return u.taughtCourses.map((c) => c.title).join(", ");
  }
  return "Not assigned";
}

function displayOrNone(value?: string | null) {
  const v = (value || "").trim();
  return v || "Not set";
}

type RoleTab = "ALL" | "STUDENT" | "STAFF" | "INTERN";

type CourseTab = { id: string; title: string; batch?: string | null };

/** Courses linked to a user (enrolled for students, taught for teachers). */
function userCourseTabs(u: UserRow): CourseTab[] {
  if (u.accountType === "STAFF" && u.taughtCourses?.length) {
    return u.taughtCourses.map((c) => ({
      id: c.id,
      title: c.title,
      batch: c.batch,
    }));
  }
  if (u.courses?.length) {
    return u.courses.map((c) => ({
      id: c.id,
      title: c.title,
      batch: c.batch,
    }));
  }
  if (u.assignedCourses?.length) {
    return u.assignedCourses.map((title) => ({
      id: `title:${title}`,
      title,
    }));
  }
  return [];
}

function userMatchesCourse(u: UserRow, courseId: string): boolean {
  if (courseId === "all") return true;
  if (courseId === "unassigned") return userCourseTabs(u).length === 0;
  return userCourseTabs(u).some(
    (c) => c.id === courseId || `title:${c.title}` === courseId
  );
}

function tabChip(active: boolean) {
  return cn("pill-tab", active ? "pill-tab-active" : "pill-tab-idle");
}

function UsersPageInner() {
  const { show } = useSnackbar();
  const searchParams = useSearchParams();
  const qFromUrl = (searchParams.get("q") || "").trim();
  const [items, setItems] = useState<UserRow[]>(() => cacheGetSync<UserRow[]>(USERS_CACHE_KEY) ?? []);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [studentFee, setStudentFee] = useState(emptyStudentFee);
  const [courseOptions, setCourseOptions] = useState<CourseOption[]>([]);
  const [batchOptions, setBatchOptions] = useState<BatchOption[]>([]);
  const [staffOptions, setStaffOptions] = useState<
    { id: string; fullName?: string; name?: string; email?: string }[]
  >([]);
  const [createdCreds, setCreatedCreds] = useState<CredentialView | null>(null);
  const [credsOpen, setCredsOpen] = useState(false);
  const [credsSending, setCredsSending] = useState(false);
  const [credsSentAt, setCredsSentAt] = useState<string | null>(null);
  const [credsError, setCredsError] = useState<string | null>(null);
  const [q, setQ] = useState(qFromUrl);
  const [roleTab, setRoleTab] = useState<RoleTab>("ALL");
  const [courseTab, setCourseTab] = useState("all");
  const [page, setPage] = useState(1);

  const load = useCallback(async (searchQ?: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ pageSize: "200" });
      const term = (searchQ ?? q).trim();
      if (term) params.set("q", term);
      const r = await api<{ items: UserRow[] }>(`/users?${params.toString()}`);
      setItems(r.items);
      await cacheSet(USERS_CACHE_KEY, r.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load users");
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    setQ(qFromUrl);
  }, [qFromUrl]);

  useEffect(() => {
    void cacheGet<UserRow[]>(USERS_CACHE_KEY).then((cached) => {
      if (cached?.data?.length) setItems(cached.data);
    });
    void load(qFromUrl);
    api<CourseOption[]>("/courses?all=1")
      .then(setCourseOptions)
      .catch(() => setCourseOptions([]));
    api<BatchOption[]>("/users/meta/batches")
      .then(setBatchOptions)
      .catch(() => setBatchOptions([]));
    api<{ items: { id: string; fullName?: string; name?: string; email?: string }[] }>(
      "/users?accountType=STAFF&pageSize=100"
    )
      .then((r) => setStaffOptions(r.items ?? []))
      .catch(() => setStaffOptions([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qFromUrl]);

  useEffect(() => {
    const onProfile = (ev: Event) => {
      const detail = (ev as CustomEvent<Record<string, unknown>>).detail;
      const userId = String(detail?.userId || "");
      const nextImage =
        detail?.profileImage === undefined
          ? undefined
          : ((detail.profileImage as string | null) ?? null);
      if (!userId || nextImage === undefined) {
        void load();
        return;
      }
      setItems((prev) =>
        prev.map((u) =>
          u.id === userId ? { ...u, profileImage: nextImage } : u
        )
      );
    };
    window.addEventListener("lms:profile-updated", onProfile);
    return () => window.removeEventListener("lms:profile-updated", onProfile);
  }, [load]);

  useEffect(() => {
    const onUserUpdated = () => {
      void load();
    };
    window.addEventListener("lms:user-updated", onUserUpdated);
    window.addEventListener("lms:enrollment-updated", onUserUpdated);
    return () => {
      window.removeEventListener("lms:user-updated", onUserUpdated);
      window.removeEventListener("lms:enrollment-updated", onUserUpdated);
    };
  }, [load]);

  useEffect(() => {
    if (form.accountType !== "STUDENT") return;
    const monthly = Number(studentFee.monthlyFee);
    const months = Number(studentFee.courseDurationMonths);
    if (monthly > 0 && months > 0) {
      setStudentFee((prev) => ({
        ...prev,
        totalCourseFee: String(Math.round(monthly * months)),
      }));
    }
  }, [form.accountType, studentFee.monthlyFee, studentFee.courseDurationMonths]);

  const suggestedTotal = useMemo(() => {
    const monthly = Number(studentFee.monthlyFee);
    const months = Number(studentFee.courseDurationMonths);
    if (monthly > 0 && months > 0) return monthly * months;
    return null;
  }, [studentFee.monthlyFee, studentFee.courseDurationMonths]);

  const roleCounts = useMemo(() => {
    const counts = { ALL: items.length, STUDENT: 0, STAFF: 0, INTERN: 0 };
    for (const u of items) {
      if (u.accountType === "STUDENT") counts.STUDENT += 1;
      else if (u.accountType === "STAFF") counts.STAFF += 1;
      else if (u.accountType === "INTERN") counts.INTERN += 1;
    }
    return counts;
  }, [items]);

  const roleFiltered = useMemo(() => {
    if (roleTab === "ALL") return items;
    return items.filter((u) => u.accountType === roleTab);
  }, [items, roleTab]);

  const courseTabs = useMemo(() => {
    if (roleTab !== "STUDENT" && roleTab !== "STAFF") return [] as CourseTab[];
    const map = new Map<string, CourseTab>();
    let unassigned = 0;
    for (const u of roleFiltered) {
      const courses = userCourseTabs(u);
      if (courses.length === 0) {
        unassigned += 1;
        continue;
      }
      for (const c of courses) {
        if (!map.has(c.id)) map.set(c.id, c);
      }
    }
    const list: CourseTab[] = [
      { id: "all", title: "All courses" },
      ...Array.from(map.values()).sort((a, b) =>
        a.title.localeCompare(b.title)
      ),
    ];
    if (unassigned > 0) {
      list.push({
        id: "unassigned",
        title: roleTab === "STAFF" ? "No course assigned" : "Not enrolled",
      });
    }
    return list;
  }, [roleFiltered, roleTab]);

  const visibleUsers = useMemo(() => {
    if (roleTab !== "STUDENT" && roleTab !== "STAFF") return roleFiltered;
    return roleFiltered.filter((u) => userMatchesCourse(u, courseTab));
  }, [roleFiltered, roleTab, courseTab]);

  useEffect(() => {
    setPage(1);
  }, [roleTab, courseTab, q]);

  const userPageCount = Math.max(
    1,
    Math.ceil(visibleUsers.length / USERS_PAGE_SIZE)
  );
  const safeUserPage = Math.min(page, userPageCount);
  const pagedUsers = visibleUsers.slice(
    (safeUserPage - 1) * USERS_PAGE_SIZE,
    safeUserPage * USERS_PAGE_SIZE
  );

  function selectRole(next: RoleTab) {
    setRoleTab(next);
    setCourseTab("all");
  }

  function setField<K extends keyof typeof emptyForm>(
    key: K,
    value: (typeof emptyForm)[K]
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function resetForm() {
    setForm(emptyForm);
    setStudentFee(emptyStudentFee);
  }

  function toggleCourseId(id: string) {
    setStudentFee((prev) => {
      const has = prev.courseIds.includes(id);
      return {
        ...prev,
        courseIds: has
          ? prev.courseIds.filter((x) => x !== id)
          : [...prev.courseIds, id],
      };
    });
  }

  function numOrUndefined(v: string): number | undefined {
    const n = Number(v);
    return v.trim() !== "" && !Number.isNaN(n) ? n : undefined;
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        accountType: form.accountType,
        track: form.track.trim() || undefined,
        phone: form.phone.trim(),
      };
      if (form.accountType === "STUDENT") {
        if (form.batchId.trim()) body.batchId = form.batchId.trim();
        if (studentFee.courseIds.length) body.courseIds = studentFee.courseIds;
        const monthlyFee = numOrUndefined(studentFee.monthlyFee);
        const totalCourseFee = numOrUndefined(studentFee.totalCourseFee);
        const courseDurationMonths = numOrUndefined(studentFee.courseDurationMonths);
        const installment1Amount = numOrUndefined(studentFee.installment1Amount);
        const installment2Amount = numOrUndefined(studentFee.installment2Amount);
        const feeDueDay = numOrUndefined(studentFee.feeDueDay);
        if (monthlyFee !== undefined) body.monthlyFee = monthlyFee;
        if (totalCourseFee !== undefined) body.totalCourseFee = totalCourseFee;
        if (courseDurationMonths !== undefined)
          body.courseDurationMonths = courseDurationMonths;
        body.paymentType = studentFee.paymentType;
        if (studentFee.paymentType === "TWO_INSTALLMENTS") {
          if (installment1Amount !== undefined)
            body.installment1Amount = installment1Amount;
          if (installment2Amount !== undefined)
            body.installment2Amount = installment2Amount;
        }
        if (studentFee.feeStartDate.trim())
          body.feeStartDate = studentFee.feeStartDate.trim();
        if (feeDueDay !== undefined) body.feeDueDay = feeDueDay;
        if (studentFee.teacherId.trim())
          body.teacherId = studentFee.teacherId.trim();
        body.enrollmentStatus = studentFee.enrollmentStatus || "ACTIVE";
        if (studentFee.enrollmentStartDate.trim()) {
          body.enrollmentStartDate = studentFee.enrollmentStartDate.trim();
        }
        if (studentFee.courseStartDate.trim()) {
          body.courseStartDate = studentFee.courseStartDate.trim();
        }
      }
      const res = await api<{
        user: UserRow;
        credentials: CredentialView;
        emailed?: boolean;
        emailError?: string;
        sentAt?: string | null;
      }>("/users", {
        method: "POST",
        body: JSON.stringify(body),
      });
      resetForm();
      setCreatedCreds(res.credentials);
      setCredsSentAt(res.sentAt ?? null);
      setCredsError(res.emailError ?? null);
      setCredsOpen(true);
      show(
        res.emailed
          ? `User created — login credentials emailed to ${res.credentials.email}`
          : "User account created — email could not be sent"
      );
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not save user";
      show(msg, "error");
    } finally {
      setSaving(false);
    }
  }

  async function sendCreatedCredentials() {
    if (!createdCreds) return;
    setCredsSending(true);
    setCredsError(null);
    try {
      const res = await api<{ ok: boolean; sentAt: string; status: string }>(
        `/users/${createdCreds.userId}/send-credentials`,
        {
          method: "POST",
          body: JSON.stringify({ password: createdCreds.password }),
        }
      );
      setCredsSentAt(res.sentAt);
      show(
        `Login credentials sent to ${createdCreds.email} — ask them to check Spam/Promotions if it is not in their inbox`
      );
      await load();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not send credentials email";
      setCredsError(msg);
      show(msg, "error");
    } finally {
      setCredsSending(false);
    }
  }

  function closeCredsModal() {
    if (credsSending) return;
    setCredsOpen(false);
    setCreatedCreds(null);
    setCredsSentAt(null);
    setCredsError(null);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        description="Live user directory with admin-side filters. Add Student, Intern, or Teacher."
        icon={Users}
        meta={<PageMetaPill label="Total" value={items.length} />}
        actions={
          <form
            className="flex w-full max-w-md gap-2 sm:w-auto"
            onSubmit={(e) => {
              e.preventDefault();
              void load(q);
            }}
          >
            <SearchInput
              value={q}
              onChange={setQ}
              placeholder="Search name, email or phone"
              className="sm:w-72"
            />
            <Button type="submit" variant="secondary">
              Search
            </Button>
          </form>
        }
      />
      {error ? (
        <p className="text-sm text-red-600">
          {error}
          {error.toLowerCase().includes("unauthorized") ||
          error.toLowerCase().includes("session")
            ? " Sign in again from /login."
            : null}
        </p>
      ) : null}

      <form
        onSubmit={onCreate}
        className="glass-card space-y-5 p-5"
        autoComplete="off"
        data-lpignore="true"
        data-1p-ignore="true"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold">Create user</h3>
            <p className="text-sm text-slate-500">
              Enter the new person&apos;s details — login credentials are
              generated automatically
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={resetForm}
          >
            Clear form
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
            Quick create
          </span>
          <button
            type="button"
            onClick={() => setField("accountType", "STUDENT")}
            className={tabChip(form.accountType === "STUDENT")}
          >
            Create Student
          </button>
          <button
            type="button"
            onClick={() => setField("accountType", "STAFF")}
            className={tabChip(form.accountType === "STAFF")}
          >
            Create Teacher
          </button>
        </div>

        {/* Honeypot-style decoys so browsers don't dump admin login here */}
        <input
          type="text"
          name="username"
          autoComplete="username"
          tabIndex={-1}
          aria-hidden="true"
          className="pointer-events-none absolute h-0 w-0 opacity-0"
          defaultValue=""
        />
        <input
          type="password"
          name="password"
          autoComplete="current-password"
          tabIndex={-1}
          aria-hidden="true"
          className="pointer-events-none absolute h-0 w-0 opacity-0"
          defaultValue=""
        />

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="new-user-name">Full name</Label>
            <Input
              id="new-user-name"
              name="new-user-full-name"
              value={form.fullName}
              onChange={(e) => setField("fullName", e.target.value)}
              placeholder="e.g. Ali Khan"
              required
              minLength={2}
              autoComplete="off"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-user-email">Official Gmail address</Label>
            <Input
              id="new-user-email"
              name="new-user-email"
              type="email"
              value={form.email}
              onChange={(e) => setField("email", e.target.value)}
              placeholder="name@gmail.com"
              required
              autoComplete="off"
              inputMode="email"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-user-phone">Mobile number</Label>
            <Input
              id="new-user-phone"
              name="new-user-phone"
              type="tel"
              value={form.phone}
              onChange={(e) => setField("phone", e.target.value)}
              placeholder="03xx-xxxxxxx"
              required
              minLength={5}
              maxLength={30}
              autoComplete="off"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-user-type">User type</Label>
            <NativeSelect
              id="new-user-type"
              name="new-user-account-type"
              value={form.accountType}
              onChange={(e) =>
                setField(
                  "accountType",
                  e.target.value as (typeof ACCOUNT_TYPES)[number]
                )
              }
            >
              {ACCOUNT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {roleLabel(t)}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="new-user-track">
              Track <span className="font-normal text-slate-400">(optional)</span>
            </Label>
            <Input
              id="new-user-track"
              name="new-user-track"
              value={form.track}
              onChange={(e) => setField("track", e.target.value)}
              placeholder="e.g. Flutter Development"
              autoComplete="off"
            />
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-blue-100 bg-blue-50/60 px-3 py-2.5 text-xs text-blue-800">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            A unique secure password (starting with{" "}
            <code className="font-mono">F4vision_</code>) is generated
            automatically when the account is created. You will review it before
            sending the official login credentials email.
          </p>
        </div>

        {form.accountType === "STUDENT" ? (
          <div className="space-y-4 rounded-xl border border-slate-100 bg-slate-50/50 p-4">
            <div className="space-y-1">
              <h4 className="font-semibold text-slate-800">Enrollment &amp; fees</h4>
              <p className="text-xs text-slate-500">
                Optional: configure course access and payment plan at signup
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="student-batch">Batch</Label>
              <NativeSelect
                id="student-batch"
                value={form.batchId}
                onChange={(e) => setField("batchId", e.target.value)}
              >
                <option value="">No batch assigned</option>
                {batchOptions.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code}
                    {b.name ? ` — ${b.name}` : ""}
                    {b.departmentName ? ` (${b.departmentName})` : ""}
                  </option>
                ))}
              </NativeSelect>
              {batchOptions.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No batches found. Create batches from the Batches page.
                </p>
              ) : null}
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="student-teacher">Assigned teacher</Label>
                <NativeSelect
                  id="student-teacher"
                  value={studentFee.teacherId}
                  onChange={(e) =>
                    setStudentFee((p) => ({ ...p, teacherId: e.target.value }))
                  }
                >
                  <option value="">Course instructor (default)</option>
                  {staffOptions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName || s.name || s.email}
                      {s.email ? ` — ${s.email}` : ""}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="student-enrollment-status">
                  Enrollment status
                </Label>
                <NativeSelect
                  id="student-enrollment-status"
                  value={studentFee.enrollmentStatus}
                  onChange={(e) =>
                    setStudentFee((p) => ({
                      ...p,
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
                <Label htmlFor="student-enrollment-date">Enrollment date</Label>
                <Input
                  id="student-enrollment-date"
                  type="date"
                  value={studentFee.enrollmentStartDate}
                  onChange={(e) =>
                    setStudentFee((p) => ({
                      ...p,
                      enrollmentStartDate: e.target.value,
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="student-course-start">Course start date</Label>
                <Input
                  id="student-course-start"
                  type="date"
                  value={studentFee.courseStartDate}
                  onChange={(e) =>
                    setStudentFee((p) => ({
                      ...p,
                      courseStartDate: e.target.value,
                    }))
                  }
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Courses</Label>
              {courseOptions.length === 0 ? (
                <p className="text-xs text-slate-500">No courses loaded</p>
              ) : (
                <div className="flex max-h-40 flex-col gap-2 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3">
                  {courseOptions.map((c) => (
                    <label
                      key={c.id}
                      className="flex cursor-pointer items-center gap-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={studentFee.courseIds.includes(c.id)}
                        onChange={() => toggleCourseId(c.id)}
                        className="rounded border-slate-300"
                      />
                      <span>{c.title || c.category}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="student-duration">Duration (months)</Label>
                <Input
                  id="student-duration"
                  type="number"
                  min={1}
                  value={studentFee.courseDurationMonths}
                  onChange={(e) =>
                    setStudentFee((p) => ({
                      ...p,
                      courseDurationMonths: e.target.value,
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="student-monthly">Monthly fee (Rs)</Label>
                <Input
                  id="student-monthly"
                  type="number"
                  min={0}
                  value={studentFee.monthlyFee}
                  onChange={(e) =>
                    setStudentFee((p) => ({ ...p, monthlyFee: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="student-total">Total course fee (Rs)</Label>
                <Input
                  id="student-total"
                  type="number"
                  min={0}
                  value={studentFee.totalCourseFee}
                  onChange={(e) =>
                    setStudentFee((p) => ({
                      ...p,
                      totalCourseFee: e.target.value,
                    }))
                  }
                />
                {suggestedTotal != null ? (
                  <p className="text-xs text-slate-500">
                    Suggested: Rs {suggestedTotal.toLocaleString()} (monthly ×
                    duration)
                  </p>
                ) : null}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="student-payment-type">Payment type</Label>
                <NativeSelect
                  id="student-payment-type"
                  value={studentFee.paymentType}
                  onChange={(e) =>
                    setStudentFee((p) => ({
                      ...p,
                      paymentType: e.target.value as (typeof PAYMENT_TYPES)[number],
                    }))
                  }
                >
                  {PAYMENT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t.replace(/_/g, " ")}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="student-fee-start">Fee start date</Label>
                <Input
                  id="student-fee-start"
                  type="date"
                  value={studentFee.feeStartDate}
                  onChange={(e) =>
                    setStudentFee((p) => ({ ...p, feeStartDate: e.target.value }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="student-fee-due">Fee due day of month</Label>
                <Input
                  id="student-fee-due"
                  type="number"
                  min={1}
                  max={28}
                  value={studentFee.feeDueDay}
                  onChange={(e) =>
                    setStudentFee((p) => ({ ...p, feeDueDay: e.target.value }))
                  }
                />
              </div>
              {studentFee.paymentType === "TWO_INSTALLMENTS" ? (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="student-inst1">Installment 1 (Rs)</Label>
                    <Input
                      id="student-inst1"
                      type="number"
                      min={0}
                      value={studentFee.installment1Amount}
                      onChange={(e) =>
                        setStudentFee((p) => ({
                          ...p,
                          installment1Amount: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="student-inst2">Installment 2 (Rs)</Label>
                    <Input
                      id="student-inst2"
                      type="number"
                      min={0}
                      value={studentFee.installment2Amount}
                      onChange={(e) =>
                        setStudentFee((p) => ({
                          ...p,
                          installment2Amount: e.target.value,
                        }))
                      }
                    />
                  </div>
                </>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
          <Button type="submit" disabled={saving}>
            {saving ? "Creating…" : "Create User"}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={saving}
            onClick={resetForm}
          >
            Reset
          </Button>
        </div>
      </form>

      <div className="glass-card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold">Browse by category</h3>
            <p className="text-xs text-slate-500">
              Filter role, then course: students by enrollment, teachers by
              courses they teach
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void load()}
          >
            Refresh
          </Button>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ["ALL", "All", roleCounts.ALL],
              ["STUDENT", "Students", roleCounts.STUDENT],
              ["STAFF", "Teachers", roleCounts.STAFF],
              ["INTERN", "Interns", roleCounts.INTERN],
            ] as const
          ).map(([id, label, count]) => (
            <button
              key={id}
              type="button"
              onClick={() => selectRole(id)}
              className={tabChip(roleTab === id)}
            >
              {label} ({count})
            </button>
          ))}
        </div>

        {courseTabs.length > 0 ? (
          <div className="space-y-2 border-t border-slate-100 pt-3">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
              {roleTab === "STAFF" ? "Teacher courses" : "Student courses"}
            </p>
            <div className="flex flex-wrap gap-2">
              {courseTabs.map((t) => {
                const count =
                  t.id === "all"
                    ? roleFiltered.length
                    : roleFiltered.filter((u) => userMatchesCourse(u, t.id))
                        .length;
                const label =
                  t.id === "all" || t.id === "unassigned"
                    ? t.title
                    : t.batch
                      ? `${t.title}, ${t.batch}`
                      : t.title;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setCourseTab(t.id)}
                    className={tabChip(courseTab === t.id)}
                    title={label}
                  >
                    {label} ({count})
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      <div className="glass-card table-scroll overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="font-semibold">
            {roleTab === "ALL"
              ? "All users"
              : roleTab === "STUDENT"
                ? "Students"
                : roleTab === "STAFF"
                  ? "Teachers"
                  : "Interns"}{" "}
            {loading ? "…" : `(${visibleUsers.length})`}
          </h3>
          <p className="text-xs text-slate-500">
            {roleTab === "STUDENT" && courseTab !== "all"
              ? "Filtered by enrolled course"
              : roleTab === "STAFF" && courseTab !== "all"
                ? "Filtered by taught course"
                : "Tap a name for full profile"}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/80 text-[11px] uppercase tracking-[0.06em] text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Full name</th>
                <th className="px-5 py-3 font-semibold">Email</th>
                <th className="px-5 py-3 font-semibold">Role</th>
                <th className="px-5 py-3 font-semibold">
                  {roleTab === "STAFF" ? "Teaches" : "Assigned course(s)"}
                </th>
                <th className="px-5 py-3 font-semibold">Batch</th>
                <th className="px-5 py-3 font-semibold">Progress</th>
                <th className="px-5 py-3 font-semibold">Enrollment</th>
                <th className="px-5 py-3 font-semibold">Account status</th>
                <th className="px-5 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && items.length === 0 ? (
                <TableSkeletonRows rows={6} cols={9} />
              ) : visibleUsers.length === 0 ? (
                <TableEmptyRow
                  colSpan={9}
                  title={
                    error ? "Could not load users" : "No users in this category"
                  }
                  description={
                    error
                      ? "Check your connection and refresh the list."
                      : roleTab !== "ALL" || courseTab !== "all"
                        ? "Try another role or clear the course filter."
                        : "Create the first user with the form above."
                  }
                />
              ) : (
                pagedUsers.map((u) => {
                const display = u.name || u.fullName || u.email;
                const batch = displayOrNone(u.batch || u.batchName);
                const coursesLabel = assignedCourseLabel(u);
                const progress =
                  u.progressPercent !== undefined
                    ? `${u.progressPercent}%`
                    : "0%";
                return (
                  <tr key={u.id} className="border-t border-slate-100">
                    <td className="px-5 py-3.5">
                      <Link
                        href={`/users/${u.id}`}
                        className="flex items-center gap-2.5 hover:text-blue-700"
                      >
                        <UserAvatar
                          name={display}
                          email={u.email}
                          accountType={u.accountType}
                          src={u.profileImage}
                          size="sm"
                        />
                        <span className="font-semibold">{display}</span>
                      </Link>
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{u.email}</td>
                    <td className="px-5 py-3.5">
                      <Badge variant="secondary">
                        {roleLabel(u.accountType)}
                      </Badge>
                    </td>
                    <td
                      className={cn(
                        "max-w-[200px] truncate px-5 py-3.5",
                        coursesLabel === "Not assigned" && "text-slate-400"
                      )}
                      title={coursesLabel}
                    >
                      {coursesLabel}
                    </td>
                    <td
                      className={cn(
                        "px-5 py-3.5",
                        batch === "Not set" && "text-slate-400"
                      )}
                    >
                      {batch}
                    </td>
                    <td className="px-5 py-3.5">{progress}</td>
                    <td className="px-5 py-3.5">
                      {u.courses?.length ? (
                        <Badge variant="success">Enrolled</Badge>
                      ) : (u.pendingEnrollmentRequests ?? 0) > 0 ? (
                        <Badge variant="warning">
                          {u.pendingEnrollmentRequests} pending
                        </Badge>
                      ) : (
                        <span className="text-slate-500">None</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge variant={accountStatusBadgeVariant(u.status)}>
                        {accountStatusLabel(u.status)}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link
                        href={`/users/${u.id}`}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4ECF7] bg-white px-2.5 text-xs font-semibold text-slate-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                );
              })
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar
          page={safeUserPage}
          pageCount={userPageCount}
          total={visibleUsers.length}
          pageSize={USERS_PAGE_SIZE}
          onPageChange={setPage}
        />
      </div>

      <CredentialsModal
        open={credsOpen}
        credentials={createdCreds}
        title="User Account Created Successfully"
        subtitle="Login credentials are emailed to the user’s Gmail address. Review them below or send again if needed."
        sentAt={credsSentAt}
        sendError={credsError}
        sending={credsSending}
        allowSend
        onSend={() => void sendCreatedCredentials()}
        onClose={closeCredsModal}
      />
    </div>
  );
}

export default function UsersPage() {
  return (
    <SearchParamsBoundary>
      <UsersPageInner />
    </SearchParamsBoundary>
  );
}
