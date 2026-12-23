"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Award,
  CheckCircle2,
  ExternalLink,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader, PageMetaPill } from "@/components/ui/page-header";
import {
  PaginationBar,
  SortHeader,
  TableEmptyRow,
} from "@/components/ui/data-table";
import { useSnackbar } from "@/components/ui/snackbar";
import { api } from "@/lib/api";

type Cert = {
  id: string;
  title: string;
  recipientName: string;
  courseTitle?: string | null;
  verificationCode: string;
  issuedAt: string;
  userEmail?: string;
  userId?: string;
};

type UserRow = {
  id: string;
  fullName?: string;
  name?: string;
  email: string;
  accountType: string;
};
type Course = { id: string; title: string };

const PAGE_SIZE = 8;
const selectClass =
  "h-10 w-full rounded-xl border border-[#DCE6F5] bg-white px-3.5 text-sm text-slate-800 shadow-sm shadow-slate-900/[0.02] transition-colors hover:border-blue-200 focus:border-blue-300 focus:outline-none focus:ring-4 focus:ring-blue-500/10";

export default function CertificatesPage() {
  const { show } = useSnackbar();
  const [rows, setRows] = useState<Cert[]>([]);
  const [students, setStudents] = useState<UserRow[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [userId, setUserId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest" | "name">("newest");
  const [page, setPage] = useState(1);
  const [verifyCode, setVerifyCode] = useState("");
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  const load = useCallback(async () => {
    try {
      const [certs, users, courseList] = await Promise.all([
        api<Cert[]>("/certificates"),
        api<{ items: UserRow[] }>("/users?pageSize=100"),
        api<Course[]>("/courses?all=1"),
      ]);
      setRows(certs);
      const studentRows = (users.items || []).filter(
        (u) => u.accountType === "STUDENT"
      );
      setStudents(studentRows);
      setCourses(courseList as Course[]);
      setUserId((prev) => prev || studentRows[0]?.id || "");
      setCourseId((prev) => prev || (courseList as Course[])[0]?.id || "");
      setError(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to load";
      setError(msg);
      show(msg, "error");
    }
  }, [show]);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  async function onIssue(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/certificates/issue", {
        method: "POST",
        body: JSON.stringify({ userId, courseId }),
      });
      show("Certificate issued");
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Issue failed";
      setError(msg);
      show(msg, "error");
    } finally {
      setBusy(false);
    }
  }

  function openVerify(code: string) {
    const v = code.trim();
    if (!v) return;
    window.open(`/verify/${encodeURIComponent(v)}`, "_blank");
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (!q) return true;
      return (
        r.recipientName.toLowerCase().includes(q) ||
        (r.courseTitle || "").toLowerCase().includes(q) ||
        (r.userEmail || "").toLowerCase().includes(q) ||
        r.verificationCode.toLowerCase().includes(q)
      );
    });
    const sorted = [...list];
    if (sort === "newest")
      sorted.sort(
        (a, b) => new Date(b.issuedAt).getTime() - new Date(a.issuedAt).getTime()
      );
    else if (sort === "oldest")
      sorted.sort(
        (a, b) => new Date(a.issuedAt).getTime() - new Date(b.issuedAt).getTime()
      );
    else sorted.sort((a, b) => a.recipientName.localeCompare(b.recipientName));
    return sorted;
  }, [rows, query, sort]);

  useEffect(() => {
    setPage(1);
  }, [query, sort]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visible = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  return (
    <div className="page-enter space-y-5">
      <PageHeader
        title="Certificates"
        description="Issued certificates with public verification codes students can share anywhere."
        icon={Award}
        meta={<PageMetaPill label="Issued" value={rows.length} />}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/quizzes">Quizzes</Link>
          </Button>
        }
      />

      {error ? (
        <div className="glass-card border-rose-100 bg-rose-50/60 p-4 text-sm font-medium text-rose-700">
          {error}
        </div>
      ) : null}

      <form
        onSubmit={onIssue}
        className="glass-card grid gap-3 p-5 md:grid-cols-[1fr_1fr_auto] md:items-end"
      >
        <div className="space-y-1.5">
          <Label>Student</Label>
          <select
            className={selectClass}
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            required
          >
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName || s.name || s.email}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label>Course</Label>
          <select
            className={selectClass}
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            required
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" disabled={busy} className="w-full md:w-auto">
          {busy ? "Issuing…" : "Issue certificate"}
        </Button>
      </form>

      <div className="glass-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[#EEF3FA] p-4 sm:p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search recipient, course, or code…"
              className="pl-9 pr-9"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
          <select
            value={sort}
            onChange={(e) =>
              setSort(e.target.value as "newest" | "oldest" | "name")
            }
            aria-label="Sort certificates"
            className="h-9 w-full rounded-xl border border-[#DCE6F5] bg-white px-3 text-xs font-semibold text-slate-700 shadow-sm focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:w-auto"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="name">Recipient A–Z</option>
          </select>
        </div>

        <div className="table-scroll">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <SortHeader
                  label="Recipient"
                  active={sort === "name"}
                  dir="asc"
                  onSort={() => setSort("name")}
                />
                <th className="px-5 py-3">Course</th>
                <th className="px-5 py-3">Code</th>
                <SortHeader
                  label="Issued"
                  active={sort === "newest" || sort === "oldest"}
                  dir={sort === "oldest" ? "asc" : "desc"}
                  onSort={() => setSort(sort === "newest" ? "oldest" : "newest")}
                />
                <th className="px-5 py-3">Verify</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id}>
                  <td className="px-5 py-3.5">
                    <p className="font-semibold text-slate-900">
                      {r.recipientName}
                    </p>
                    <p className="text-xs text-slate-500">{r.userEmail}</p>
                  </td>
                  <td className="px-5 py-3.5">
                    {r.courseTitle ? (
                      <span className="text-slate-700">{r.courseTitle}</span>
                    ) : (
                      <Badge variant="secondary">General certificate</Badge>
                    )}
                  </td>
                  <td className="px-5 py-3.5">
                    <code className="rounded-lg bg-[#F4F8FE] px-2 py-1 font-mono text-[11px] font-semibold text-blue-700">
                      {r.verificationCode}
                    </code>
                  </td>
                  <td className="px-5 py-3.5 text-slate-600">
                    {new Date(r.issuedAt).toLocaleDateString()}
                  </td>
                  <td className="px-5 py-3.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="h-7 px-2.5 text-[11px]"
                      asChild
                    >
                      <a
                        href={`${origin}/verify/${r.verificationCode}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Open
                      </a>
                    </Button>
                  </td>
                </tr>
              ))}
              {visible.length === 0 ? (
                <TableEmptyRow
                  colSpan={5}
                  icon={Award}
                  title={
                    rows.length === 0
                      ? "No certificates yet"
                      : "No certificates match your search"
                  }
                  description={
                    rows.length === 0
                      ? "Issue a certificate to a student using the form above."
                      : "Try a different recipient, course, or code."
                  }
                />
              ) : null}
            </tbody>
          </table>
        </div>

        <PaginationBar
          page={safePage}
          pageCount={pageCount}
          total={filtered.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </div>

      <div className="glass-card p-5">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 ring-1 ring-inset ring-emerald-100">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div>
            <Label>Quick verify</Label>
            <p className="text-xs text-slate-500">
              Public page: {origin}/verify/FV-XXXX-XXXX-XXXX
            </p>
          </div>
        </div>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Input
            value={verifyCode}
            onChange={(e) => setVerifyCode(e.target.value)}
            placeholder="Paste verification code"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                openVerify(verifyCode);
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => openVerify(verifyCode)}
            disabled={!verifyCode.trim()}
          >
            <CheckCircle2 className="h-4 w-4" />
            Verify
          </Button>
        </div>
      </div>
    </div>
  );
}
