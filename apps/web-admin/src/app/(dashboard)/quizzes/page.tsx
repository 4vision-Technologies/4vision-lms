"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardList, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { PageHeader, PageMetaPill } from "@/components/ui/page-header";
import { SearchInput } from "@/components/ui/search-input";
import { Switch } from "@/components/ui/switch";
import {
  FilterPills,
  PaginationBar,
  TableEmptyRow,
  TableSkeletonRows,
} from "@/components/ui/data-table";
import { useSnackbar } from "@/components/ui/snackbar";
import { api } from "@/lib/api";

type Course = { id: string; title: string };
type QuizRow = {
  id: string;
  title: string;
  status: string;
  passPercent: number;
  maxAttempts: number;
  course: { id: string; title: string };
  _count: { questions: number; attempts: number };
};

type QuestionDraft = {
  prompt: string;
  options: string[];
  correctIndex: number;
};

const emptyQ = (): QuestionDraft => ({
  prompt: "",
  options: ["", "", "", ""],
  correctIndex: 0,
});

const PAGE_SIZE = 8;

export default function QuizzesPage() {
  const { show } = useSnackbar();
  const confirm = useConfirm();
  const [rows, setRows] = useState<QuizRow[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [courseId, setCourseId] = useState("");
  const [title, setTitle] = useState("");
  const [passPercent, setPassPercent] = useState(70);
  const [maxAttempts, setMaxAttempts] = useState(3);
  const [publish, setPublish] = useState(true);
  const [questions, setQuestions] = useState<QuestionDraft[]>([emptyQ()]);

  const [query, setQuery] = useState("");
  const [statusTab, setStatusTab] = useState<"all" | "published" | "draft">("all");
  const [sort, setSort] = useState<"newest" | "title" | "attempts">("newest");
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    try {
      const [q, c] = await Promise.all([
        api<QuizRow[]>("/quizzes"),
        api<Course[]>("/courses?all=1"),
      ]);
      setRows(q);
      const courseRows = (c as Course[]).map((x) => ({
        id: x.id,
        title: x.title,
      }));
      setCourses(courseRows);
      setCourseId((prev) => prev || courseRows[0]?.id || "");
      setError(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to load";
      setError(msg);
      show(msg, "error");
    } finally {
      setLoading(false);
    }
  }, [show]);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/quizzes", {
        method: "POST",
        body: JSON.stringify({
          courseId,
          title,
          passPercent,
          maxAttempts,
          publish,
          issueCertificate: true,
          questions: questions.map((q, i) => {
            const options = q.options.map((o) => o.trim()).filter(Boolean);
            const correctLabel = (q.options[q.correctIndex] || "").trim();
            const correctIndex = Math.max(0, options.indexOf(correctLabel));
            return {
              prompt: q.prompt,
              options,
              correctIndex,
              sortOrder: i,
            };
          }),
        }),
      });
      show("Quiz created");
      setTitle("");
      setQuestions([emptyQ()]);
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Create failed";
      setError(msg);
      show(msg, "error");
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(id: string, status: string) {
    try {
      await api(`/quizzes/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      show(status === "PUBLISHED" ? "Quiz published" : "Quiz moved to draft");
      await load();
    } catch (e) {
      show(e instanceof Error ? e.message : "Update failed", "error");
    }
  }

  async function remove(id: string) {
    const ok = await confirm({
      title: "Delete quiz?",
      message:
        "The quiz and its questions will be removed. Recorded attempts are kept in history.",
      confirmLabel: "Delete quiz",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await api(`/quizzes/${id}`, { method: "DELETE" });
      show("Quiz deleted");
      await load();
    } catch (e) {
      show(e instanceof Error ? e.message : "Delete failed", "error");
    }
  }

  const publishedCount = rows.filter((r) => r.status === "PUBLISHED").length;
  const draftCount = rows.length - publishedCount;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (statusTab === "published" && r.status !== "PUBLISHED") return false;
      if (statusTab === "draft" && r.status === "PUBLISHED") return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.course.title.toLowerCase().includes(q)
      );
    });
    const sorted = [...list];
    if (sort === "title") sorted.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === "attempts")
      sorted.sort((a, b) => b._count.attempts - a._count.attempts);
    return sorted;
  }, [rows, query, statusTab, sort]);

  useEffect(() => {
    setPage(1);
  }, [query, statusTab, sort]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visible = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  return (
    <div className="page-enter space-y-5">
      <PageHeader
        title="Quizzes"
        description="MCQ exams graded on the server. Passing a quiz can issue a certificate automatically."
        icon={ClipboardList}
        meta={
          <>
            <PageMetaPill label="Total" value={rows.length} />
            <PageMetaPill label="Published" value={publishedCount} />
          </>
        }
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link href="/certificates">Certificates</Link>
          </Button>
        }
      />

      {error ? (
        <div className="glass-card border-rose-100 bg-rose-50/60 p-4 text-sm font-medium text-rose-700">
          {error}
        </div>
      ) : null}

      <form onSubmit={onCreate} className="glass-card space-y-4 p-5">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-blue-500 text-white shadow-sm shadow-blue-600/30 ring-1 ring-inset ring-white/20">
            <Plus className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-base font-bold text-slate-900">New quiz</h3>
            <p className="text-xs text-slate-500">
              MCQs are graded on the server and can issue a certificate
            </p>
          </div>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Course</Label>
            <NativeSelect
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              required
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label>Title</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label>Pass %</Label>
            <Input
              type="number"
              min={1}
              max={100}
              value={passPercent}
              onChange={(e) => setPassPercent(Number(e.target.value))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Max attempts</Label>
            <Input
              type="number"
              min={1}
              max={20}
              value={maxAttempts}
              onChange={(e) => setMaxAttempts(Number(e.target.value))}
            />
          </div>
        </div>

        <label className="flex w-fit cursor-pointer items-center gap-3 rounded-xl border border-[#E4ECF7] bg-[#FAFCFF] px-4 py-2.5 text-sm font-medium text-slate-700">
          <Switch
            checked={publish}
            onCheckedChange={setPublish}
            aria-label="Publish immediately"
          />
          Publish immediately
        </label>

        <div className="space-y-3">
          {questions.map((q, qi) => (
            <div
              key={qi}
              className="rounded-2xl border border-[#E4ECF7] bg-[#FBFDFF] p-4"
            >
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-bold text-slate-800">
                  Question {qi + 1}
                </p>
                {questions.length > 1 ? (
                  <button
                    type="button"
                    className="text-xs font-semibold text-rose-600 hover:underline"
                    onClick={() =>
                      setQuestions((prev) => prev.filter((_, i) => i !== qi))
                    }
                  >
                    Remove
                  </button>
                ) : null}
              </div>
              <Input
                className="mb-2"
                placeholder="Prompt"
                value={q.prompt}
                onChange={(e) =>
                  setQuestions((prev) =>
                    prev.map((row, i) =>
                      i === qi ? { ...row, prompt: e.target.value } : row
                    )
                  )
                }
                required
              />
              <div className="grid gap-2 sm:grid-cols-2">
                {q.options.map((opt, oi) => (
                  <label key={oi} className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name={`correct-${qi}`}
                      className="h-4 w-4 accent-blue-600"
                      checked={q.correctIndex === oi}
                      onChange={() =>
                        setQuestions((prev) =>
                          prev.map((row, i) =>
                            i === qi ? { ...row, correctIndex: oi } : row
                          )
                        )
                      }
                    />
                    <Input
                      placeholder={`Option ${oi + 1}`}
                      value={opt}
                      onChange={(e) =>
                        setQuestions((prev) =>
                          prev.map((row, i) =>
                            i === qi
                              ? {
                                  ...row,
                                  options: row.options.map((o, j) =>
                                    j === oi ? e.target.value : o
                                  ),
                                }
                              : row
                          )
                        )
                      }
                      required={oi < 2}
                    />
                  </label>
                ))}
              </div>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            onClick={() => setQuestions((prev) => [...prev, emptyQ()])}
          >
            <Plus className="h-4 w-4" />
            Add question
          </Button>
        </div>

        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Create quiz"}
        </Button>
      </form>

      <div className="glass-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[#EEF3FA] p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search quiz or course…"
            className="w-full lg:max-w-xs"
          />
          <div className="flex flex-wrap items-center gap-2">
            <FilterPills
              options={[
                { id: "all", label: "All", count: rows.length },
                { id: "published", label: "Published", count: publishedCount },
                { id: "draft", label: "Draft", count: draftCount },
              ]}
              value={statusTab}
              onChange={(v) => setStatusTab(v as "all" | "published" | "draft")}
            />
            <NativeSelect
              value={sort}
              onChange={(e) =>
                setSort(e.target.value as "newest" | "title" | "attempts")
              }
              aria-label="Sort quizzes"
              wrapperClassName="w-auto min-w-[160px]"
              className="h-9 text-xs font-semibold text-slate-700"
            >
              <option value="newest">Default order</option>
              <option value="attempts">Most attempts</option>
              <option value="title">Title A–Z</option>
            </NativeSelect>
          </div>
        </div>

        <div className="table-scroll">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/80 text-[11px] uppercase tracking-[0.06em] text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Quiz</th>
                <th className="px-5 py-3 font-semibold">Course</th>
                <th className="px-5 py-3 font-semibold">Questions</th>
                <th className="px-5 py-3 font-semibold">Attempts</th>
                <th className="px-5 py-3 font-semibold">Pass %</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <TableSkeletonRows rows={4} cols={7} />
              ) : null}
              {visible.map((r) => (
                <tr
                  key={r.id}
                  className="border-t border-[#EEF3FA] transition-colors hover:bg-[#F8FBFF]"
                >
                  <td className="px-5 py-3.5">
                    <p className="font-semibold text-slate-900">{r.title}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Max {r.maxAttempts} attempt{r.maxAttempts === 1 ? "" : "s"}
                    </p>
                  </td>
                  <td className="px-5 py-3.5 text-slate-600">{r.course.title}</td>
                  <td className="num px-5 py-3.5 font-semibold text-slate-800">
                    {r._count.questions}
                  </td>
                  <td className="num px-5 py-3.5 font-semibold text-slate-800">
                    {r._count.attempts}
                  </td>
                  <td className="num px-5 py-3.5 text-slate-700">{r.passPercent}%</td>
                  <td className="px-5 py-3.5">
                    <Badge variant={r.status === "PUBLISHED" ? "success" : "secondary"}>
                      {r.status === "PUBLISHED" ? "Published" : "Draft"}
                    </Badge>
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {r.status !== "PUBLISHED" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="h-7 px-2.5 text-[11px]"
                          onClick={() => void setStatus(r.id, "PUBLISHED")}
                        >
                          Publish
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-[11px]"
                          onClick={() => void setStatus(r.id, "DRAFT")}
                        >
                          Unpublish
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[11px] text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                        onClick={() => void remove(r.id)}
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && !loading ? (
                <TableEmptyRow
                  colSpan={7}
                  icon={ClipboardList}
                  title={
                    rows.length === 0
                      ? "No quizzes yet"
                      : "No quizzes match these filters"
                  }
                  description={
                    rows.length === 0
                      ? "Create your first quiz using the form above."
                      : "Try a different search or status filter."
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
    </div>
  );
}
