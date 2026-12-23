"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSnackbar } from "@/components/ui/snackbar";
import { useAdminActivity } from "@/components/ui/admin-activity-provider";
import { SearchParamsBoundary } from "@/components/ui/search-params-boundary";
import { PageHeader, PageMetaPill } from "@/components/ui/page-header";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Modal } from "@/components/ui/modal";
import { StatCard } from "@/components/ui/stat-card";
import { Textarea } from "@/components/ui/textarea";
import {
  FilterPills,
  PaginationBar,
  TableEmptyRow,
  TableSkeletonRows,
} from "@/components/ui/data-table";
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";

const LEAVE_PAGE_SIZE = 10;

type LeaveRow = {
  id: string;
  studentId: string;
  studentName: string | null;
  studentEmail: string | null;
  batch: string | null;
  courseTitle: string | null;
  leaveDate: string;
  durationDays: number;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | string;
  rejectionReason: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  createdAt: string;
};

type LeaveStats = {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
};

function LeavePageInner() {
  const { show } = useSnackbar();
  const confirm = useConfirm();
  const searchParams = useSearchParams();
  const focusLeaveId = searchParams.get("leaveId");
  const { refresh: refreshActivity } = useAdminActivity();
  const [rows, setRows] = useState<LeaveRow[]>([]);
  const [stats, setStats] = useState<LeaveStats | null>(null);
  const [status, setStatus] = useState("ALL");
  const [batch, setBatch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [highlightId, setHighlightId] = useState<string | null>(focusLeaveId);
  const [page, setPage] = useState(1);

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setError(null);
    try {
      const q = new URLSearchParams();
      if (status && status !== "ALL") q.set("status", status);
      if (batch.trim()) q.set("batch", batch.trim());
      if (from) q.set("from", from);
      if (to) q.set("to", to);
      const [list, st] = await Promise.all([
        api<LeaveRow[]>(`/leave?${q.toString()}`),
        api<LeaveStats>("/leave/stats"),
      ]);
      setRows(list);
      setStats(st);
      void refreshActivity();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load leave requests");
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, [status, batch, from, to, refreshActivity]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (focusLeaveId) setHighlightId(focusLeaveId);
  }, [focusLeaveId]);

  useEffect(() => {
    function onLeaveUpdated() {
      void load({ silent: true });
    }
    window.addEventListener("lms:leave-updated", onLeaveUpdated);
    return () => window.removeEventListener("lms:leave-updated", onLeaveUpdated);
  }, [load]);

  useEffect(() => {
    if (!highlightId || !rows.length) return;
    const el = document.getElementById(`leave-row-${highlightId}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlightId, rows]);

  const batches = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      if (r.batch) set.add(r.batch);
    }
    return Array.from(set).sort();
  }, [rows]);

  useEffect(() => {
    setPage(1);
  }, [status, batch, from, to]);

  const pageCount = Math.max(1, Math.ceil(rows.length / LEAVE_PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pagedRows = rows.slice(
    (safePage - 1) * LEAVE_PAGE_SIZE,
    safePage * LEAVE_PAGE_SIZE
  );

  async function approve(id: string) {
    const ok = await confirm({
      title: "Approve leave request?",
      message: "The student will be marked on approved leave for these dates.",
      confirmLabel: "Approve",
    });
    if (!ok) return;
    setBusyId(id);
    try {
      await api(`/leave/${id}/approve`, { method: "PATCH" });
      show("Leave approved", "success");
      await load();
    } catch (e) {
      show(e instanceof Error ? e.message : "Approve failed", "error");
    } finally {
      setBusyId(null);
    }
  }

  async function reject() {
    if (!rejectId) return;
    if (rejectReason.trim().length < 3) {
      show("Enter a rejection reason", "error");
      return;
    }
    const ok = await confirm({
      title: "Reject leave request?",
      message: "The student will see the rejection reason you entered.",
      confirmLabel: "Reject request",
      tone: "danger",
    });
    if (!ok) return;
    setBusyId(rejectId);
    try {
      await api(`/leave/${rejectId}/reject`, {
        method: "PATCH",
        body: JSON.stringify({ rejectionReason: rejectReason.trim() }),
      });
      show("Leave rejected", "success");
      setRejectId(null);
      setRejectReason("");
      await load();
    } catch (e) {
      show(e instanceof Error ? e.message : "Reject failed", "error");
    } finally {
      setBusyId(null);
    }
  }

  function statusBadge(s: string) {
    const u = s.toUpperCase();
    if (u === "APPROVED") return <Badge variant="success">Approved</Badge>;
    if (u === "REJECTED") return <Badge variant="danger">Rejected</Badge>;
    return <Badge variant="warning">Pending</Badge>;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        className="mb-0"
        title="Leave"
        description="Review and approve student leave requests."
        icon={CalendarDays}
        meta={<PageMetaPill label="Pending" value={stats?.pending ?? 0} />}
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total requests"
          value={stats?.total ?? "—"}
          icon={CalendarDays}
          tone="blue"
        />
        <StatCard
          label="Pending"
          value={stats?.pending ?? "—"}
          icon={Clock}
          tone="amber"
        />
        <StatCard
          label="Approved"
          value={stats?.approved ?? "—"}
          icon={CheckCircle2}
          tone="emerald"
        />
        <StatCard
          label="Rejected"
          value={stats?.rejected ?? "—"}
          icon={XCircle}
          tone="rose"
        />
      </div>

      <div className="glass-card space-y-4 p-5">
        <FilterPills
          options={[
            { id: "ALL", label: "All requests", count: stats?.total },
            { id: "PENDING", label: "Pending", count: stats?.pending },
            { id: "APPROVED", label: "Approved", count: stats?.approved },
            { id: "REJECTED", label: "Rejected", count: stats?.rejected },
          ]}
          value={status}
          onChange={setStatus}
        />
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-500">Batch</label>
            <Input
              list="leave-batches"
              placeholder="Filter batch"
              value={batch}
              onChange={(e) => setBatch(e.target.value)}
              className="h-10 w-40"
            />
            <datalist id="leave-batches">
              {batches.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-500">From</label>
            <Input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="h-10"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-500">To</label>
            <Input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="h-10"
            />
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void load()}
            disabled={loading}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </p>
      )}

      <div className="glass-card table-scroll overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50/80 text-[11px] uppercase tracking-[0.06em] text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Student</th>
                <th className="px-4 py-3 font-semibold">Batch / Course</th>
                <th className="px-4 py-3 font-semibold">Leave</th>
                <th className="px-4 py-3 font-semibold">Reason</th>
                <th className="px-4 py-3 font-semibold">Requested</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <TableSkeletonRows rows={5} cols={7} />
              ) : rows.length === 0 ? (
                <TableEmptyRow
                  colSpan={7}
                  title={
                    error
                      ? "Could not load leave requests"
                      : "No leave requests found"
                  }
                  description={
                    error
                      ? "Check your connection and refresh."
                      : "Try changing the status or date filters."
                  }
                />
              ) : (
                pagedRows.map((r) => (
                  <tr
                    key={r.id}
                    id={`leave-row-${r.id}`}
                    className={cn(
                      "border-t border-slate-100",
                      highlightId === r.id && "bg-amber-50 ring-2 ring-inset ring-amber-300"
                    )}
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">
                        {r.studentName ?? "—"}
                      </div>
                      <div className="text-xs text-slate-400">{r.studentEmail ?? r.studentId}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div>{r.batch ?? "—"}</div>
                      <div className="text-xs text-slate-400">
                        {r.courseTitle ?? "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{r.leaveDate}</div>
                      <div className="text-xs text-slate-400">
                        {r.durationDays} day(s)
                      </div>
                    </td>
                    <td className="max-w-[220px] px-4 py-3 text-slate-600">
                      {r.reason}
                      {r.rejectionReason && (
                        <div className="mt-1 text-xs text-rose-600">
                          Rejected: {r.rejectionReason}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(r.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">{statusBadge(r.status)}</td>
                    <td className="px-4 py-3">
                      {r.status === "PENDING" ? (
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyId === r.id}
                            onClick={() => void approve(r.id)}
                          >
                            Approve
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={busyId === r.id}
                            onClick={() => {
                              setRejectId(r.id);
                              setRejectReason("");
                            }}
                          >
                            Reject
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">
                          {r.reviewedByName
                            ? `By ${r.reviewedByName}`
                            : "Reviewed"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar
          page={safePage}
          pageCount={pageCount}
          total={rows.length}
          pageSize={LEAVE_PAGE_SIZE}
          onPageChange={setPage}
        />
      </div>

      <Modal
        open={Boolean(rejectId)}
        onClose={() => {
          if (busyId) return;
          setRejectId(null);
        }}
        title="Reject leave request"
        description="Provide a reason the student will see."
        icon={XCircle}
        tone="rose"
        size="sm"
        dismissible={!busyId}
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={Boolean(busyId)}
              onClick={() => setRejectId(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={Boolean(busyId)}
              onClick={() => void reject()}
            >
              {busyId ? "Rejecting…" : "Confirm reject"}
            </Button>
          </>
        }
      >
        <Textarea
          rows={4}
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          placeholder="Rejection reason"
        />
      </Modal>
    </div>
  );
}

export default function LeavePage() {
  return (
    <SearchParamsBoundary>
      <LeavePageInner />
    </SearchParamsBoundary>
  );
}
