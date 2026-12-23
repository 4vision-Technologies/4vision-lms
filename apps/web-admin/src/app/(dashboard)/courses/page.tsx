"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CourseDocCover } from "@/components/courses/course-doc-cover";
import { PageHeader, PageMetaPill } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import {
  FilterPills,
  PaginationBar,
  TableEmptyRow,
} from "@/components/ui/data-table";
import { useSnackbar } from "@/components/ui/snackbar";
import { cn } from "@/lib/utils";

type Course = {
  id: string;
  title: string;
  category: string;
  batch?: string | null;
  description?: string | null;
  thumbnailUrl?: string | null;
  published: boolean;
  enrolledCount?: number;
  rating?: number;
  monthlyFee: number;
  totalFee: number;
  installmentFee: number;
  installmentCount?: number;
  durationMonths: number;
  outline?: { id: string; topics: unknown[] }[];
};

type SortKey = "popular" | "rated" | "title" | "fee-asc" | "fee-desc";

const PAGE_SIZE = 6;

export default function CoursesPage() {
  const { show } = useSnackbar();
  const [courses, setCourses] = useState<Course[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [categoryTab, setCategoryTab] = useState("All");
  const [statusTab, setStatusTab] = useState<"all" | "published" | "draft">("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("popular");
  const [page, setPage] = useState(1);

  const categories = useMemo(() => {
    const set = new Set(
      courses.map((c) => c.category?.trim()).filter((x): x is string => Boolean(x))
    );
    return ["All", ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [courses]);

  const filteredCourses = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = courses.filter((c) => {
      if (categoryTab !== "All" && c.category !== categoryTab) return false;
      if (statusTab === "published" && !c.published) return false;
      if (statusTab === "draft" && c.published) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        (c.category || "").toLowerCase().includes(q) ||
        (c.batch || "").toLowerCase().includes(q)
      );
    });
    const sorted = [...list];
    switch (sort) {
      case "popular":
        sorted.sort((a, b) => (b.enrolledCount ?? 0) - (a.enrolledCount ?? 0));
        break;
      case "rated":
        sorted.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
        break;
      case "title":
        sorted.sort((a, b) => a.title.localeCompare(b.title));
        break;
      case "fee-asc":
        sorted.sort((a, b) => a.totalFee - b.totalFee);
        break;
      case "fee-desc":
        sorted.sort((a, b) => b.totalFee - a.totalFee);
        break;
    }
    return sorted;
  }, [courses, categoryTab, statusTab, query, sort]);

  useEffect(() => {
    setPage(1);
  }, [categoryTab, statusTab, query, sort]);

  const pageCount = Math.max(1, Math.ceil(filteredCourses.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visibleCourses = filteredCourses.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await api<Course[]>("/courses?all=1");
      setCourses(Array.isArray(data) ? data : []);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to load courses";
      setError(msg);
      throw e;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await load();
      show("Courses refreshed");
    } catch (e) {
      show(e instanceof Error ? e.message : "Refresh failed", "error");
    } finally {
      setRefreshing(false);
    }
  }, [load, show]);

  async function deleteCourse(c: Course) {
    if (
      !confirm(
        `Delete “${c.title}” permanently? Students will lose this course tile.`
      )
    ) {
      return;
    }
    setDeletingId(c.id);
    try {
      await api(`/courses/${c.id}`, { method: "DELETE" });
      setCourses((prev) => prev.filter((x) => x.id !== c.id));
      show("Course deleted");
    } catch (e) {
      show(e instanceof Error ? e.message : "Delete failed", "error");
    } finally {
      setDeletingId(null);
    }
  }

  const publishedCount = courses.filter((c) => c.published).length;
  const draftCount = courses.length - publishedCount;

  return (
    <div className="space-y-5 animate-fade-in">
      <PageHeader
        title="Courses"
        description="Edit, publish, or delete tiles. The student app syncs as soon as a course is published."
        icon={BookOpen}
        meta={
          <>
            <PageMetaPill
              label="Total"
              value={loading && courses.length === 0 ? "…" : courses.length}
            />
            <PageMetaPill label="Published" value={publishedCount} />
          </>
        }
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              disabled={loading || refreshing}
              onClick={() => void onRefresh()}
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
              />
              Refresh
            </Button>
            <Button asChild>
              <Link href="/courses/new">
                <Plus className="h-4 w-4" />
                Add course
              </Link>
            </Button>
          </>
        }
      />

      {error ? (
        <div className="glass-card border-rose-100 bg-rose-50/60 p-4 text-sm font-medium text-rose-700">
          {error}
        </div>
      ) : null}

      <div className="glass-card space-y-4 p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search courses by title, category, batch…"
              className="pl-9 pr-9"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <FilterPills
              options={[
                { id: "all", label: "All", count: courses.length },
                { id: "published", label: "Published", count: publishedCount },
                { id: "draft", label: "Draft", count: draftCount },
              ]}
              value={statusTab}
              onChange={(v) => setStatusTab(v as "all" | "published" | "draft")}
            />
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortKey)}
              aria-label="Sort courses"
              className="h-9 rounded-xl border border-[#DCE6F5] bg-white px-3 text-xs font-semibold text-slate-700 shadow-sm shadow-slate-900/[0.02] transition-colors hover:border-blue-200 focus:border-blue-300 focus:outline-none focus:ring-4 focus:ring-blue-500/10"
            >
              <option value="popular">Most enrolled</option>
              <option value="rated">Highest rated</option>
              <option value="title">Title A–Z</option>
              <option value="fee-asc">Fee low → high</option>
              <option value="fee-desc">Fee high → low</option>
            </select>
          </div>
        </div>

        {categories.length > 1 ? (
          <FilterPills
            options={categories.map((cat) => ({
              id: cat,
              label: cat,
              count:
                cat === "All"
                  ? courses.length
                  : courses.filter((c) => c.category === cat).length,
            }))}
            value={categoryTab}
            onChange={setCategoryTab}
          />
        ) : null}
      </div>

      {loading && courses.length === 0 ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="glass-card overflow-hidden">
              <Skeleton className="h-40 w-full rounded-none" />
              <div className="space-y-3 p-4">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-3.5 w-1/2" />
                <div className="grid grid-cols-3 gap-2">
                  <Skeleton className="h-14 rounded-xl" />
                  <Skeleton className="h-14 rounded-xl" />
                  <Skeleton className="h-14 rounded-xl" />
                </div>
                <Skeleton className="h-8 w-full rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      ) : courses.length === 0 ? (
        <div className="glass-card p-10 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
            <BookOpen className="h-6 w-6" />
          </span>
          <p className="mt-3 text-sm font-semibold text-slate-800">
            No courses yet
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Add your first course tile to publish it to students.
          </p>
          <Button asChild className="mt-4">
            <Link href="/courses/new">
              <Plus className="h-4 w-4" />
              Add course
            </Link>
          </Button>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between px-1">
            <p className="text-xs font-medium text-slate-500">
              Showing{" "}
              <span className="num font-bold text-slate-800">
                {filteredCourses.length}
              </span>{" "}
              course{filteredCourses.length === 1 ? "" : "s"}
              {query ? ` matching “${query}”` : ""}
            </p>
          </div>

          {visibleCourses.length === 0 ? (
            <div className="glass-card overflow-hidden">
              <table className="w-full">
                <tbody>
                  <TableEmptyRow
                    colSpan={1}
                    icon={BookOpen}
                    title="No courses match these filters"
                    description="Try clearing the search or switching category."
                  />
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {visibleCourses.map((c) => {
                const lectures =
                  c.outline?.reduce(
                    (n, s) => n + (s.topics?.length ?? 0),
                    0
                  ) ?? 0;
                const installments = c.installmentCount ?? 2;
                const metaLine = [
                  c.category?.trim(),
                  c.batch?.trim(),
                  `${c.durationMonths} mo`,
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <div
                    key={c.id}
                    className="glass-card glass-card-interactive group flex flex-col overflow-hidden"
                  >
                    <Link href={`/courses/${c.id}`} className="block">
                      <div className="relative h-40 overflow-hidden bg-slate-100">
                        {c.thumbnailUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={c.thumbnailUrl}
                            alt=""
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <CourseDocCover title={c.title} />
                        )}
                        <div className="absolute right-3 top-3 flex items-center gap-1.5">
                          <Badge
                            variant={c.published ? "success" : "secondary"}
                            className="shadow-sm"
                          >
                            {c.published ? "Published" : "Draft"}
                          </Badge>
                        </div>
                        {(c.rating ?? 0) > 0 ? (
                          <div className="absolute bottom-3 left-3 flex items-center gap-1 rounded-full bg-white/95 px-2 py-1 text-[11px] font-bold text-amber-700 shadow-sm ring-1 ring-inset ring-amber-100">
                            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                            {Number(c.rating).toFixed(1)}
                          </div>
                        ) : null}
                      </div>
                    </Link>
                    <div className="flex flex-1 flex-col gap-2.5 p-4">
                      <Link href={`/courses/${c.id}`} className="block">
                        <h3 className="text-[15px] font-bold tracking-tight text-slate-900 transition group-hover:text-blue-700">
                          {c.title}
                        </h3>
                        <p className="mt-0.5 text-xs font-medium text-slate-500">
                          {metaLine || "Course details"}
                        </p>
                      </Link>
                      <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                        <div className="rounded-xl border border-[#EEF3FA] bg-[#F8FBFF] px-2 py-2">
                          <p className="font-medium text-slate-500">Monthly</p>
                          <p className="num mt-0.5 font-bold text-slate-900">
                            Rs {c.monthlyFee.toLocaleString()}
                          </p>
                        </div>
                        <div className="rounded-xl border border-[#EEF3FA] bg-[#F8FBFF] px-2 py-2">
                          <p className="font-medium text-slate-500">
                            {installments}× inst.
                          </p>
                          <p className="num mt-0.5 font-bold text-slate-900">
                            Rs {c.installmentFee.toLocaleString()}
                          </p>
                        </div>
                        <div className="rounded-xl border border-[#EEF3FA] bg-[#F8FBFF] px-2 py-2">
                          <p className="font-medium text-slate-500">Complete</p>
                          <p className="num mt-0.5 font-bold text-slate-900">
                            Rs {c.totalFee.toLocaleString()}
                          </p>
                        </div>
                      </div>
                      <p className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                        <Users className="h-3.5 w-3.5 text-slate-400" />
                        {c.enrolledCount ?? 0} enrolled · {c.outline?.length ?? 0}{" "}
                        modules · {lectures} lectures
                      </p>
                      <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        <Link
                          href={`/courses/${c.id}`}
                          className="text-xs font-semibold text-blue-600 transition hover:text-blue-700 hover:underline"
                        >
                          Edit course →
                        </Link>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-8 px-2.5 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                          disabled={deletingId === c.id}
                          onClick={() => void deleteCourse(c)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {deletingId === c.id ? "Deleting…" : "Delete"}
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="glass-card overflow-hidden">
            <PaginationBar
              page={safePage}
              pageCount={pageCount}
              total={filteredCourses.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </div>
        </>
      )}
    </div>
  );
}
