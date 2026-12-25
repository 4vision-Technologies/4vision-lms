"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSnackbar } from "@/components/ui/snackbar";
import { PageHeader, PageMetaPill } from "@/components/ui/page-header";
import {
  FilterPills,
  PaginationBar,
  TableEmptyRow,
  TableSkeletonRows,
} from "@/components/ui/data-table";
import { ClipboardList, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 10;

type EnrollmentRequestRow = {
  id: string;
  status: string;
  note?: string | null;
  adminNote?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
  student: {
    id: string;
    name: string;
    email: string;
  };
  course: {
    id: string;
    title: string;
    batchLabel?: string | null;
  };
};

const TABS = [
  { key: "", label: "All" },
  { key: "PENDING", label: "Pending" },
  { key: "APPROVED", label: "Approved" },
  { key: "REJECTED", label: "Rejected" },
] as const;

function statusBadge(status: string) {
  if (status === "APPROVED") return <Badge variant="success">Approved</Badge>;
  if (status === "REJECTED") return <Badge variant="danger">Rejected</Badge>;
  if (status === "PENDING") return <Badge variant="warning">Pending</Badge>;
  return <Badge variant="secondary">{status}</Badge>;
}

export default function EnrollmentRequestsPage() {
  const { show } = useSnackbar();
  const [tab, setTab] = useState<string>("");
  const [rows, setRows] = useState<EnrollmentRequestRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = tab ? `?status=${encodeURIComponent(tab)}` : "";
      const data = await api<EnrollmentRequestRow[]>(
        `/courses/enrollment-requests${qs}`
      );
      setRows(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load requests");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onEnrollment = () => {
      void load();
    };
    window.addEventListener("lms:enrollment-updated", onEnrollment);
    window.addEventListener("lms:user-updated", onEnrollment);
    return () => {
      window.removeEventListener("lms:enrollment-updated", onEnrollment);
      window.removeEventListener("lms:user-updated", onEnrollment);
    };
  }, [load]);

  const counts = useMemo(() => {
    const all = rows.length;
    return { all, shown: rows.length };
  }, [rows]);

  useEffect(() => {
    setPage(1);
  }, [tab]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pagedRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  async function review(id: string, action: "approve" | "reject") {
    setBusyId(id);
    try {
      await api(`/courses/enrollment-requests/${id}/${action}`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      show(action === "approve" ? "Enrollment approved" : "Request rejected");
      await load();
    } catch (e) {
      show(e instanceof Error ? e.message : "Action failed", "error");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        className="mb-0"
        title="Enrollment Requests"
        description="Students ask to join courses. Approve or reject pending requests."
        icon={ClipboardList}
        meta={<PageMetaPill label="Requests" value={rows.length} />}
      />
      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      <div className="glass-card flex flex-wrap items-center justify-between gap-3 p-4">
        <FilterPills
          options={TABS.map((t) => ({ id: t.key, label: t.label }))}
          value={tab}
          onChange={setTab}
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={loading}
          onClick={() => void load()}
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          Refresh
        </Button>
      </div>

      <div className="glass-card table-scroll overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-3 text-sm text-slate-500">
          {loading && rows.length === 0
            ? "Loading…"
            : `${counts.shown} request(s)`}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/80 text-[11px] uppercase tracking-[0.06em] text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Student</th>
                <th className="px-5 py-3 font-semibold">Email</th>
                <th className="px-5 py-3 font-semibold">Course</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold">Requested</th>
                <th className="px-5 py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <TableSkeletonRows rows={5} cols={6} />
              ) : null}
              {pagedRows.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="px-5 py-3.5">
                    <Link
                      href={`/users/${r.student.id}`}
                      className="font-semibold text-slate-900 hover:text-blue-700"
                    >
                      {r.student.name || r.student.email}
                    </Link>
                  </td>
                  <td className="px-5 py-3.5 text-slate-600">{r.student.email}</td>
                  <td className="px-5 py-3.5">
                    <span className="font-medium">{r.course.title}</span>
                    {r.course.batchLabel ? (
                      <span className="block text-xs text-slate-500">
                        {r.course.batchLabel}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-5 py-3.5">{statusBadge(r.status)}</td>
                  <td className="px-5 py-3.5 text-slate-600">
                    {new Date(r.createdAt).toLocaleString()}
                  </td>
                  <td className="px-5 py-3.5">
                    {r.status === "PENDING" ? (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          disabled={busyId === r.id}
                          onClick={() => void review(r.id, "approve")}
                        >
                          Accept
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busyId === r.id}
                          onClick={() => void review(r.id, "reject")}
                        >
                          Reject
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && rows.length === 0 ? (
                <TableEmptyRow
                  colSpan={6}
                  title={
                    error
                      ? "Could not load enrollment requests"
                      : "No enrollment requests"
                  }
                  description={
                    error
                      ? "Check your connection and refresh."
                      : tab
                        ? "Try the All tab to see requests in other states."
                        : "New requests will appear here as students apply."
                  }
                />
              ) : null}
            </tbody>
          </table>
        </div>
        <PaginationBar
          page={safePage}
          pageCount={pageCount}
          total={rows.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </div>
    </div>
  );
}