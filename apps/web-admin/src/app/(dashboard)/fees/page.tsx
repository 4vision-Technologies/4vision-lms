"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { FeeStatusBadge } from "@/lib/fee-display";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { UserAvatar } from "@/components/ui/user-avatar";
import { useSnackbar } from "@/components/ui/snackbar";
import { useAdminActivity } from "@/components/ui/admin-activity-provider";
import { SearchParamsBoundary } from "@/components/ui/search-params-boundary";
import { PageHeader, PageMetaPill } from "@/components/ui/page-header";
import { SearchInput } from "@/components/ui/search-input";
import { Modal } from "@/components/ui/modal";
import { StatCard } from "@/components/ui/stat-card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  FilterPills,
  PaginationBar,
  TableEmptyRow,
  TableSkeletonRows,
} from "@/components/ui/data-table";
import {
  CheckCircle2,
  Clock,
  RefreshCw,
  Users,
  Wallet,
} from "lucide-react";

const FEES_PAGE_SIZE = 12;

type CourseTab = {
  id: string;
  title: string;
  category?: string;
};

type PendingSubmission = {
  id: string;
  amount: number;
  screenshotName?: string | null;
  createdAt: string;
};

type FeeRow = {
  id: string;
  studentId: string;
  studentName: string;
  profileImage?: string | null;
  courseId?: string;
  courseTitle: string;
  batch?: string | null;
  courseDurationMonths?: number;
  monthlyFee?: number;
  totalCourseFee?: number;
  amountPaid?: number;
  remainingBalance?: number;
  nextPaymentDate?: string | null;
  status: string;
  dueDate?: string | null;
  reminders?: unknown[];
  hasScreenshot?: boolean;
  hasPendingScreenshot?: boolean;
  pendingSubmission?: PendingSubmission | null;
};

type FeeSubmission = {
  id: string;
  amount: number;
  status: string;
  screenshotData?: string | null;
  screenshotName?: string | null;
  createdAt: string;
};

function tabLabel(c: CourseTab) {
  return c.title?.trim() || c.category?.trim() || "Course";
}

function money(n: number | null | undefined) {
  if (n == null || Number.isNaN(Number(n))) return "—";
  return `Rs ${Number(n).toLocaleString()}`;
}

function FeesPageInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { show } = useSnackbar();
  const { refresh: refreshBadges } = useAdminActivity();

  const courseParam = searchParams.get("course") ?? "all";

  const [courses, setCourses] = useState<CourseTab[]>([]);
  const [rows, setRows] = useState<FeeRow[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);
  const [reviewFee, setReviewFee] = useState<FeeRow | null>(null);
  const [reviewShot, setReviewShot] = useState<string | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [page, setPage] = useState(1);

  const replaceCourse = useCallback(
    (courseId: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (courseId === "all") params.delete("course");
      else params.set("course", courseId);
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  const load = useCallback(async () => {
    setError(null);
    const courseId = courseParam === "all" ? "" : courseParam;
    const feePath = courseId
      ? `/fees?courseId=${encodeURIComponent(courseId)}`
      : "/fees";
    try {
      const [courseList, feeList] = await Promise.all([
        api<CourseTab[]>("/courses?all=1"),
        api<FeeRow[]>(feePath),
      ]);
      setCourses(courseList);
      setRows(feeList);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Load failed");
      throw e;
    }
  }, [courseParam]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      await load();
    } catch (e) {
      show(e instanceof Error ? e.message : "Load failed");
    } finally {
      setLoading(false);
    }
  }, [load, show]);

  const pendingCount = useMemo(
    () =>
      rows.filter(
        (r) =>
          Boolean(r.hasPendingScreenshot) ||
          String(r.status || "").toUpperCase() === "SENT"
      ).length,
    [rows]
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    load()
      .catch((e) => {
        if (!cancelled) show(e instanceof Error ? e.message : "Load failed");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    const id = window.setInterval(() => {
      load().catch(() => {});
    }, 15000);
    const onProfile = () => {
      load().catch(() => {});
    };
    window.addEventListener("lms:profile-updated", onProfile);
    window.addEventListener("lms:fees-updated", onProfile);
    window.addEventListener("lms:enrollment-updated", onProfile);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      window.removeEventListener("lms:profile-updated", onProfile);
      window.removeEventListener("lms:fees-updated", onProfile);
      window.removeEventListener("lms:enrollment-updated", onProfile);
    };
  }, [load, show]);

  const tabs = useMemo(
    () => [{ id: "all", title: "All Fees", category: "" }, ...courses],
    [courses]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) =>
      (r.studentName || "").toLowerCase().includes(q)
    );
  }, [rows, search]);

  useEffect(() => {
    setPage(1);
  }, [search, courseParam]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / FEES_PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pagedFees = filtered.slice(
    (safePage - 1) * FEES_PAGE_SIZE,
    safePage * FEES_PAGE_SIZE
  );

  const totals = useMemo(() => {
    let paid = 0;
    let outstanding = 0;
    for (const r of rows) {
      if (r.amountPaid != null && !Number.isNaN(Number(r.amountPaid))) {
        paid += Number(r.amountPaid);
      }
      if (
        r.remainingBalance != null &&
        !Number.isNaN(Number(r.remainingBalance))
      ) {
        outstanding += Number(r.remainingBalance);
      }
    }
    return { paid, outstanding };
  }, [rows]);

  async function openReview(fee: FeeRow) {
    setReviewFee(fee);
    setRejectReason("");
    setReviewShot(null);
    setReviewLoading(true);
    try {
      const subs = await api<FeeSubmission[]>(`/fees/${fee.id}/submissions`);
      const pending =
        subs.find((s) => s.status === "PENDING_VERIFICATION") ?? subs[0];
      setReviewShot(pending?.screenshotData ?? null);
    } catch (e) {
      show(e instanceof Error ? e.message : "Could not load screenshot");
    } finally {
      setReviewLoading(false);
    }
  }

  async function verifyPayment(approved: boolean) {
    if (!reviewFee) return;
    setActingId(reviewFee.id);
    try {
      await api(`/fees/${reviewFee.id}/verify`, {
        method: "PATCH",
        body: JSON.stringify({
          approved,
          rejectionReason: approved
            ? undefined
            : rejectReason.trim() || "Payment could not be verified",
        }),
      });
      show(approved ? "Payment approved" : "Payment rejected");
      setReviewFee(null);
      setReviewShot(null);
      await load();
      await refreshBadges();
    } catch (e) {
      show(e instanceof Error ? e.message : "Verify failed");
    } finally {
      setActingId(null);
    }
  }

  async function patchStatus(id: string, status: string) {
    setActingId(id);
    try {
      await api(`/fees/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      show(status === "PAID" ? "Marked paid" : "Status updated");
      await load();
      await refreshBadges();
    } catch (e) {
      show(e instanceof Error ? e.message : "Update failed");
    } finally {
      setActingId(null);
    }
  }

  async function sendRemind(fee: FeeRow) {
    setActingId(fee.id);
    try {
      await api(`/fees/${fee.id}/remind`, { method: "POST", body: "{}" });
      show(`Reminder sent to ${fee.studentName}`);
      await load();
    } catch (e) {
      show(e instanceof Error ? e.message : "Reminder failed");
    } finally {
      setActingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        className="mb-0"
        title="Student Fees"
        description="Balances and payment approvals, all in one place."
        icon={Wallet}
        meta={
          <>
            <PageMetaPill label="Records" value={rows.length} />
            {pendingCount > 0 ? (
              <PageMetaPill label="Awaiting review" value={pendingCount} />
            ) : null}
          </>
        }
        actions={
          <>
            {pendingCount > 0 ? (
              <Badge variant="warning">{pendingCount} pending</Badge>
            ) : null}
            <Button
              size="sm"
              variant="secondary"
              disabled={loading}
              onClick={() => void refresh()}
            >
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
              {loading ? "Refreshing…" : "Refresh"}
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Fee records"
          value={rows.length}
          icon={Users}
          tone="blue"
        />
        <StatCard
          label="Awaiting review"
          value={pendingCount}
          icon={Clock}
          tone="amber"
        />
        <StatCard
          label="Total paid"
          value={money(totals.paid)}
          icon={CheckCircle2}
          tone="emerald"
        />
        <StatCard
          label="Outstanding"
          value={money(totals.outstanding)}
          icon={Wallet}
          tone="rose"
        />
      </div>

      {error ? (
        <div className="glass-card border border-rose-100 bg-rose-50/50 p-4 text-sm text-rose-700">
          {error}
        </div>
      ) : null}

      <div className="glass-card space-y-4 p-5">
        <SearchInput
          placeholder="Search by student name…"
          value={search}
          onChange={setSearch}
          className="max-w-md"
        />
        <FilterPills
          options={tabs.map((t) => ({
            id: t.id,
            label: t.id === "all" ? t.title : tabLabel(t),
          }))}
          value={courseParam}
          onChange={replaceCourse}
        />
      </div>

      {/* Desktop / tablet table — compact columns, no Proof */}
      <div className="glass-card hidden overflow-hidden md:block">
        <table className="w-full table-fixed text-left text-sm">
          <thead className="bg-slate-50/80 text-[11px] uppercase tracking-[0.06em] text-slate-500">
            <tr>
              <th className="w-[22%] px-4 py-3 font-semibold">Student</th>
              <th className="w-[18%] px-3 py-3 font-semibold">Course</th>
              <th className="w-[12%] px-3 py-3 font-semibold">Batch</th>
              <th className="w-[10%] px-3 py-3 font-semibold">Monthly</th>
              <th className="w-[10%] px-3 py-3 font-semibold">Paid</th>
              <th className="w-[10%] px-3 py-3 font-semibold">Due</th>
              <th className="w-[10%] px-3 py-3 font-semibold">Next</th>
              <th className="w-[8%] px-3 py-3 font-semibold">Status</th>
              <th className="w-[14%] px-3 py-3 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading && filtered.length === 0 ? (
              <TableSkeletonRows rows={5} cols={9} />
            ) : null}
            {!loading && filtered.length === 0 ? (
              <TableEmptyRow
                colSpan={9}
                title={
                  error ? "Could not load fees" : "No fee records for this view"
                }
                description={
                  error
                    ? "Check your connection and refresh."
                    : "Try another course tab or clear the search."
                }
              />
            ) : null}
            {pagedFees.map((r) => {
              const busy = actingId === r.id;
              const canAct = r.status !== "PAID" && r.status !== "WAIVED";
              const needsReview =
                r.hasPendingScreenshot ||
                r.status === "SENT" ||
                Boolean(r.pendingSubmission);
              return (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-4 py-3">
                    <Link
                      href={`/users/${r.studentId}`}
                      className="flex min-w-0 items-center gap-2 font-semibold text-slate-900 hover:text-blue-700"
                    >
                      <UserAvatar
                        name={r.studentName}
                        accountType="STUDENT"
                        src={r.profileImage}
                        size="sm"
                      />
                      <span className="truncate">{r.studentName}</span>
                    </Link>
                  </td>
                  <td className="truncate px-3 py-3 text-slate-700">
                    {r.courseTitle}
                  </td>
                  <td className="truncate px-3 py-3 text-slate-600">
                    {r.batch || "—"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    {money(r.monthlyFee)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    {money(r.amountPaid)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    {money(r.remainingBalance)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-slate-600">
                    {r.nextPaymentDate || r.dueDate || "—"}
                  </td>
                  <td className="px-3 py-3">
                    <FeeStatusBadge status={r.status} />
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      {needsReview ? (
                        <Button
                          size="sm"
                          disabled={busy}
                          onClick={() => void openReview(r)}
                        >
                          Review
                        </Button>
                      ) : null}
                      {canAct && !needsReview ? (
                        <>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => void sendRemind(r)}
                          >
                            Remind
                          </Button>
                          <Button
                            size="sm"
                            disabled={busy}
                            onClick={() => void patchStatus(r.id, "PAID")}
                          >
                            Paid
                          </Button>
                        </>
                      ) : null}
                      {!canAct && !needsReview ? (
                        <Link
                          href={`/users/${r.studentId}`}
                          className="text-xs font-medium text-blue-600 hover:underline"
                        >
                          Profile
                        </Link>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile cards — fully responsive */}
      <div className="space-y-3 md:hidden">
        {loading && filtered.length === 0
          ? Array.from({ length: 3 }).map((_, i) => (
              <div key={`fee-sk-${i}`} className="glass-card space-y-3 p-4">
                <div className="flex items-center gap-2.5">
                  <Skeleton className="h-9 w-9 rounded-full" />
                  <Skeleton className="h-3.5 w-32" />
                </div>
                <Skeleton className="h-3 w-2/3" />
                <div className="grid grid-cols-2 gap-2">
                  <Skeleton className="h-8" />
                  <Skeleton className="h-8" />
                  <Skeleton className="h-8" />
                  <Skeleton className="h-8" />
                </div>
              </div>
            ))
          : null}
        {!loading && filtered.length === 0 ? (
          <div className="glass-card flex flex-col items-center gap-2 p-8 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-50 text-blue-500">
              <Wallet className="h-5 w-5" strokeWidth={1.8} />
            </span>
            <p className="text-sm font-semibold text-slate-700">
              {error ? "Could not load fees" : "No fee records for this view"}
            </p>
            <p className="text-xs text-slate-400">
              Try another course tab or clear the search.
            </p>
          </div>
        ) : null}
        {pagedFees.map((r) => {
          const busy = actingId === r.id;
          const canAct = r.status !== "PAID" && r.status !== "WAIVED";
          const needsReview =
            r.hasPendingScreenshot ||
            r.status === "SENT" ||
            Boolean(r.pendingSubmission);
          return (
            <div key={r.id} className="glass-card space-y-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <Link
                  href={`/users/${r.studentId}`}
                  className="flex min-w-0 items-center gap-2.5 font-semibold text-slate-900"
                >
                  <UserAvatar
                    name={r.studentName}
                    accountType="STUDENT"
                    src={r.profileImage}
                    size="sm"
                  />
                  <span className="truncate">{r.studentName}</span>
                </Link>
                <FeeStatusBadge status={r.status} />
              </div>
              <p className="text-sm text-slate-600">
                {r.courseTitle}
                {r.batch ? `, ${r.batch}` : ""}
              </p>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div>
                  <p className="text-xs text-slate-400">Monthly</p>
                  <p className="font-medium">{money(r.monthlyFee)}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Paid</p>
                  <p className="font-medium">{money(r.amountPaid)}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Remaining</p>
                  <p className="font-medium">{money(r.remainingBalance)}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Next</p>
                  <p className="font-medium">
                    {r.nextPaymentDate || r.dueDate || "—"}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {needsReview ? (
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => void openReview(r)}
                  >
                    Review payment
                  </Button>
                ) : null}
                {canAct && !needsReview ? (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void sendRemind(r)}
                    >
                      Remind
                    </Button>
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => void patchStatus(r.id, "PAID")}
                    >
                      Mark paid
                    </Button>
                  </>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      <div className="glass-card overflow-hidden">
        <PaginationBar
          page={safePage}
          pageCount={pageCount}
          total={filtered.length}
          pageSize={FEES_PAGE_SIZE}
          onPageChange={setPage}
          className="border-t-0"
        />
      </div>

      <Modal
        open={Boolean(reviewFee)}
        onClose={() => {
          if (actingId) return;
          setReviewFee(null);
          setReviewShot(null);
        }}
        title="Review payment"
        description={
          reviewFee
            ? `${reviewFee.studentName}, ${reviewFee.courseTitle}`
            : undefined
        }
        icon={Wallet}
        tone="amber"
        size="md"
        dismissible={!actingId}
        footer={
          reviewFee ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                disabled={actingId === reviewFee.id}
                onClick={() => void verifyPayment(false)}
              >
                Reject
              </Button>
              <Button
                size="sm"
                disabled={actingId === reviewFee.id}
                onClick={() => void verifyPayment(true)}
              >
                Approve &amp; mark paid
              </Button>
            </>
          ) : undefined
        }
      >
        {reviewFee ? (
          <div className="space-y-4">
            {reviewLoading ? (
              <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-[#DCE6F5] bg-[#F8FBFF] px-4 py-12 text-center text-sm text-slate-500">
                <RefreshCw className="h-4 w-4 animate-spin" />
                Loading screenshot…
              </div>
            ) : reviewShot ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={reviewShot}
                alt="Payment screenshot"
                className="max-h-80 w-full rounded-xl border border-[#E4ECF7] bg-slate-50 object-contain"
              />
            ) : (
              <div className="rounded-xl border border-dashed border-[#DCE6F5] bg-[#F8FBFF] px-4 py-10 text-center text-sm text-slate-500">
                No screenshot attached
              </div>
            )}
            <p className="text-sm text-slate-600">
              Amount:{" "}
              <span className="num font-bold text-slate-900">
                {money(
                  reviewFee.pendingSubmission?.amount ?? reviewFee.monthlyFee
                )}
              </span>
            </p>
            <div className="space-y-1.5">
              <label
                htmlFor="fee-reject-reason"
                className="text-xs font-semibold text-slate-500"
              >
                Rejection reason (optional)
              </label>
              <Input
                id="fee-reject-reason"
                placeholder="Payment could not be verified"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
              />
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export default function FeesPage() {
  return (
    <SearchParamsBoundary>
      <FeesPageInner />
    </SearchParamsBoundary>
  );
}
