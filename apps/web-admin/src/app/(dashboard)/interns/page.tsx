"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { FolderKanban, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { readListCache, writeListCache } from "@/lib/list-cache";
import {
  accountStatusBadgeVariant,
  accountStatusLabel,
} from "@/lib/account-status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { SearchInput } from "@/components/ui/search-input";
import { useSnackbar } from "@/components/ui/snackbar";
import { UserAvatar } from "@/components/ui/user-avatar";
import { PageHeader, PageMetaPill } from "@/components/ui/page-header";
import {
  PaginationBar,
  TableEmptyRow,
  TableSkeletonRows,
} from "@/components/ui/data-table";
import { cn } from "@/lib/utils";

const CACHE_KEY = "lms_cache_interns_v1";

type Project = {
  id: string;
  title: string;
  description?: string | null;
  internId: string;
  internName: string;
  status: string;
  progressPercent: number;
  deadline?: string | null;
  techStack?: string | null;
  repoUrl?: string | null;
};

const PROJECT_STATUSES = [
  "ASSIGNED",
  "IN_PROGRESS",
  "BLOCKED",
  "SUBMITTED",
  "REVIEWED",
  "DONE",
] as const;

type InternProject = {
  id: string;
  title: string;
  status: string;
  progressPercent: number;
};

type InternRow = {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  department?: string | null;
  track?: string | null;
  batch?: string | null;
  batchName?: string | null;
  status: string;
  internshipStart?: string | null;
  internshipEnd?: string | null;
  profileImage?: string | null;
  projects: InternProject[];
};

type TaskRow = {
  id: string;
  title: string;
  assignedToId?: string | null;
  assignedToName?: string | null;
  assignedBy?: string | null;
  courseTitle?: string | null;
  audience?: string | null;
  status: string;
  dueAt?: string | null;
};

function taskDetailLine(t: TaskRow) {
  const parts: string[] = [];
  if (t.assignedBy?.trim()) parts.push(`from ${t.assignedBy}`);
  if (t.assignedToName?.trim()) parts.push(`→ ${t.assignedToName}`);
  if (t.courseTitle?.trim()) parts.push(`, ${t.courseTitle}`);
  if (t.dueAt) parts.push(`, due ${t.dueAt.slice(0, 10)}`);
  return parts.join(" ");
}

type InternsCache = {
  interns: InternRow[];
  projects: Project[];
  tasks: TaskRow[];
};

const emptyProjectForm = {
  title: "",
  description: "",
  techStack: "",
  repoUrl: "",
  internId: "",
  deadline: "",
  progressPercent: "0",
};

function accountStatusBadge(status: string) {
  return (
    <Badge variant={accountStatusBadgeVariant(status)}>
      {accountStatusLabel(status)}
    </Badge>
  );
}

function mapIntern(u: Record<string, unknown>): InternRow {
  const projects = ((u.projects as InternProject[] | undefined) ?? []).map((p) => ({
    id: String(p.id),
    title: String(p.title),
    status: String(p.status),
    progressPercent: Number(p.progressPercent ?? 0),
  }));
  return {
    id: String(u.id),
    name: String(u.name || u.fullName || ""),
    email: String(u.email || ""),
    phone: (u.phone as string) || null,
    department: (u.department as string) || null,
    track: (u.track as string) || null,
    batch: typeof u.batch === "string" ? u.batch : null,
    batchName: (u.batchName as string) || null,
    status: String(u.status || "-"),
    internshipStart: (u.internshipStart as string) || null,
    internshipEnd: (u.internshipEnd as string) || null,
    profileImage: (u.profileImage as string) || null,
    projects,
  };
}

function internshipRange(start?: string | null, end?: string | null) {
  if (!start && !end) return "Not scheduled";
  if (start && end) return `${start} → ${end}`;
  return start || end || "Not scheduled";
}

function ProjectCard({
  project,
  onSaved,
  onError,
}: {
  project: Project;
  onSaved: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [status, setStatus] = useState(project.status);
  const [progress, setProgress] = useState(String(project.progressPercent ?? 0));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setStatus(project.status);
    setProgress(String(project.progressPercent ?? 0));
  }, [project.status, project.progressPercent]);

  const pct = Math.min(100, Math.max(0, Number(progress) || 0));
  const dirty =
    status !== project.status || pct !== Number(project.progressPercent ?? 0);

  async function onSave() {
    setSaving(true);
    try {
      await api(`/projects/${project.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status, progressPercent: pct }),
      });
      await onSaved();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Could not update project");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="glass-card p-5">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">{project.title}</h3>
        <Badge variant="secondary">{project.status}</Badge>
      </div>
      {project.description ? (
        <p className="mt-1 text-sm text-slate-600">{project.description}</p>
      ) : null}
      <p className="mt-1 text-sm text-slate-500">
        <Link
          href={`/users/${project.internId}`}
          className="hover:text-blue-700"
        >
          {project.internName}
        </Link>
        {project.techStack ? `, ${project.techStack}` : ""}
      </p>
      <p className="mt-3 text-sm">
        {project.progressPercent}%, due {project.deadline || "Not set"}
      </p>
      {project.repoUrl ? (
        <a
          href={project.repoUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-1 block truncate text-xs text-blue-700 hover:underline"
        >
          {project.repoUrl}
        </a>
      ) : null}
      <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_96px_auto]">
        <NativeSelect
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label={`Status for ${project.title}`}
        >
          {PROJECT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s.replace(/_/g, " ")}
            </option>
          ))}
        </NativeSelect>
        <Input
          type="number"
          min={0}
          max={100}
          value={progress}
          onChange={(e) => setProgress(e.target.value)}
          aria-label={`Progress for ${project.title}`}
        />
        <Button
          size="sm"
          disabled={saving || !dirty}
          onClick={() => void onSave()}
        >
          {saving ? "Saving…" : "Update"}
        </Button>
      </div>
    </div>
  );
}

export default function InternsPage() {
  const { show } = useSnackbar();
  const [interns, setInterns] = useState<InternRow[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [projectForm, setProjectForm] = useState(emptyProjectForm);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const PAGE_SIZE = 8;
  const filteredInterns = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return interns;
    return interns.filter((i) =>
      [i.name, i.email, i.department, i.track, i.batch, i.batchName, i.phone]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [interns, query]);
  const pageCount = Math.max(1, Math.ceil(filteredInterns.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visibleInterns = filteredInterns.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const internIds = useMemo(() => new Set(interns.map((i) => i.id)), [interns]);

  const internTasks = useMemo(
    () =>
      tasks.filter(
        (t) =>
          t.audience === "INTERN" ||
          (t.assignedToId != null && internIds.has(t.assignedToId))
      ),
    [tasks, internIds]
  );

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const [userRes, projectList, taskList] = await Promise.all([
        api<{ items: Array<Record<string, unknown>> }>(
          "/users?accountType=INTERN&pageSize=100"
        ),
        api<Project[]>("/projects"),
        api<TaskRow[]>("/tasks"),
      ]);
      const rows = userRes.items.map(mapIntern);
      setInterns(rows);
      setProjects(projectList);
      setTasks(taskList);
      writeListCache<InternsCache>(CACHE_KEY, {
        interns: rows,
        projects: projectList,
        tasks: taskList,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Load failed");
      throw e;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const cached = readListCache<InternsCache>(CACHE_KEY);
    if (cached) {
      setInterns(cached.interns);
      setProjects(cached.projects);
      setTasks(cached.tasks);
      setLoading(false);
    }
    refresh().catch((e) => show(e instanceof Error ? e.message : "Load failed"));
  }, [refresh, show]);

  useEffect(() => {
    const onProfile = (ev: Event) => {
      const detail = (ev as CustomEvent<Record<string, unknown>>).detail;
      const userId = String(detail?.userId || "");
      const nextImage =
        detail?.profileImage === undefined
          ? undefined
          : ((detail.profileImage as string | null) ?? null);
      if (!userId || nextImage === undefined) {
        void refresh().catch(() => {});
        return;
      }
      setInterns((prev) =>
        prev.map((i) =>
          i.id === userId ? { ...i, profileImage: nextImage } : i
        )
      );
    };
    window.addEventListener("lms:profile-updated", onProfile);
    return () => window.removeEventListener("lms:profile-updated", onProfile);
  }, [refresh]);

  function projectSummaryFor(internId: string) {
    const fromUser = interns.find((i) => i.id === internId)?.projects ?? [];
    const fromApi = projects.filter((p) => p.internId === internId);
    const count = Math.max(fromUser.length, fromApi.length);
    const avg =
      fromApi.length > 0
        ? Math.round(
            fromApi.reduce((s, p) => s + p.progressPercent, 0) / fromApi.length
          )
        : fromUser.length > 0
          ? Math.round(
              fromUser.reduce((s, p) => s + p.progressPercent, 0) / fromUser.length
            )
          : 0;
    return { count, avg };
  }

  async function onCreateProject(e: FormEvent) {
    e.preventDefault();
    if (!projectForm.title.trim() || !projectForm.internId) {
      show("Title and intern are required", "error");
      return;
    }
    setSaving(true);
    try {
      const title = projectForm.title.trim();
      const listAfter = await api<Project[]>("/projects", {
        method: "POST",
        body: JSON.stringify({
          title,
          description: projectForm.description.trim() || undefined,
          techStack: projectForm.techStack.trim() || undefined,
          repoUrl: projectForm.repoUrl.trim() || undefined,
          internId: projectForm.internId,
          deadline: projectForm.deadline || undefined,
        }),
      });
      const pct = Math.min(100, Math.max(0, Number(projectForm.progressPercent) || 0));
      const created = listAfter.find(
        (p) => p.title === title && p.internId === projectForm.internId
      );
      if (pct > 0 && created?.id) {
        await api(`/projects/${created.id}`, {
          method: "PATCH",
          body: JSON.stringify({ progressPercent: pct }),
        });
      }
      setProjectForm(emptyProjectForm);
      show("Project assigned to intern");
      await refresh();
    } catch (err) {
      show(err instanceof Error ? err.message : "Could not create project", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <PageHeader
        title="Interns"
        description="Roster, internship window, projects and intern-facing tasks"
        icon={FolderKanban}
        meta={
          <PageMetaPill
            label="Total"
            value={loading && interns.length === 0 ? "…" : interns.length}
          />
        }
        actions={
          <Button
            size="sm"
            variant="outline"
            disabled={loading}
            onClick={() => refresh().catch((e) => show(String(e)))}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
            {loading ? "Refreshing…" : "Refresh"}
          </Button>
        }
      />

      {error ? (
        <div className="glass-card border border-rose-100 bg-rose-50/50 p-4 text-sm text-rose-700">
          {error}
        </div>
      ) : null}

      <div className="glass-card table-scroll overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[#EEF3FA] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-[15px] font-bold text-slate-900">Intern roster</h3>
            <p className="text-xs text-slate-500">
              {filteredInterns.length} intern{filteredInterns.length === 1 ? "" : "s"}
              {query ? ` matching “${query}”` : ""}
            </p>
          </div>
          <SearchInput
            value={query}
            onChange={(v) => {
              setQuery(v);
              setPage(1);
            }}
            placeholder="Search interns by name, email, track…"
            className="w-full sm:max-w-xs"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50/80 text-[11px] uppercase tracking-[0.06em] text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Name</th>
                <th className="px-5 py-3 font-semibold">Email / Phone</th>
                <th className="px-5 py-3 font-semibold">Department</th>
                <th className="px-5 py-3 font-semibold">Track / Role</th>
                <th className="px-5 py-3 font-semibold">Batch</th>
                <th className="px-5 py-3 font-semibold">Internship</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold">Projects</th>
                <th className="px-5 py-3 font-semibold">Chat</th>
              </tr>
            </thead>
            <tbody>
              {loading && interns.length === 0 ? (
                <TableSkeletonRows rows={5} cols={9} />
              ) : visibleInterns.length === 0 ? (
                <TableEmptyRow
                  colSpan={9}
                  icon={FolderKanban}
                  title={
                    query ? "No interns match this search" : "No interns yet"
                  }
                  description={
                    query
                      ? "Try a different name, email, track or batch."
                      : "Intern accounts appear here once they are created."
                  }
                />
              ) : null}
              {visibleInterns.map((i) => {
                const { count, avg } = projectSummaryFor(i.id);
                const batch =
                  [i.batch, i.batchName].filter(Boolean).join(", ") || "Not set";
                return (
                  <tr
                    key={i.id}
                    className="border-t border-[#EEF3FA] transition-colors hover:bg-[#F8FBFF]"
                  >
                    <td className="px-5 py-3.5">
                      <Link
                        href={`/users/${i.id}`}
                        className="flex items-center gap-2.5 font-semibold hover:text-blue-700"
                      >
                        <UserAvatar
                          name={i.name}
                          email={i.email}
                          accountType="INTERN"
                          src={i.profileImage}
                          size="sm"
                        />
                        {i.name}
                      </Link>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="text-xs">{i.email}</p>
                      <p className="text-xs text-slate-500">{i.phone || "No phone"}</p>
                    </td>
                    <td className="px-5 py-3.5">{i.department || "Not assigned"}</td>
                    <td className="px-5 py-3.5">{i.track || "Not assigned"}</td>
                    <td className="px-5 py-3.5">{batch}</td>
                    <td className="px-5 py-3.5 text-xs">
                      {internshipRange(i.internshipStart, i.internshipEnd)}
                    </td>
                    <td className="px-5 py-3.5">{accountStatusBadge(i.status)}</td>
                    <td className="px-5 py-3.5">
                      {count ? (
                        <span>
                          {count}, avg {avg}%
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">No projects</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <Button size="sm" variant="secondary" asChild>
                        <Link href={`/inbox?userId=${encodeURIComponent(i.id)}`}>
                          Chat
                        </Link>
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <PaginationBar
          page={safePage}
          pageCount={pageCount}
          total={filteredInterns.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </div>

      <div className="glass-card space-y-4 p-5">
        <h3 className="text-sm font-semibold text-slate-900">Assign new project</h3>
        <form
          className="grid gap-3 md:grid-cols-2 xl:grid-cols-3"
          onSubmit={onCreateProject}
        >
          <div className="space-y-1.5 md:col-span-2 xl:col-span-1">
            <Label>Title</Label>
            <Input
              value={projectForm.title}
              onChange={(e) =>
                setProjectForm({ ...projectForm, title: e.target.value })
              }
              required
            />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label>Description</Label>
            <Input
              value={projectForm.description}
              onChange={(e) =>
                setProjectForm({ ...projectForm, description: e.target.value })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label>Tech stack</Label>
            <Input
              value={projectForm.techStack}
              onChange={(e) =>
                setProjectForm({ ...projectForm, techStack: e.target.value })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label>Repo URL (optional)</Label>
            <Input
              placeholder="https://github.com/…"
              value={projectForm.repoUrl}
              onChange={(e) =>
                setProjectForm({ ...projectForm, repoUrl: e.target.value })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label>Intern</Label>
            <NativeSelect
              value={projectForm.internId}
              onChange={(e) =>
                setProjectForm({ ...projectForm, internId: e.target.value })
              }
              required
            >
              <option value="">Select intern…</option>
              {interns.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label>Deadline</Label>
            <Input
              type="date"
              value={projectForm.deadline}
              onChange={(e) =>
                setProjectForm({ ...projectForm, deadline: e.target.value })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label>Progress %</Label>
            <Input
              type="number"
              min={0}
              max={100}
              value={projectForm.progressPercent}
              onChange={(e) =>
                setProjectForm({ ...projectForm, progressPercent: e.target.value })
              }
            />
          </div>
          <div className="flex items-end md:col-span-2 xl:col-span-3">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Create project"}
            </Button>
          </div>
        </form>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {projects.map((p) => (
          <ProjectCard
            key={p.id}
            project={p}
            onSaved={async () => {
              show("Project updated");
              await refresh();
            }}
            onError={(msg) => show(msg, "error")}
          />
        ))}
        {projects.length === 0 && !loading ? (
          <p className="text-sm text-slate-500 md:col-span-2">No projects yet</p>
        ) : null}
      </div>

      <div className="glass-card p-5">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Intern tasks</h3>
        <ul className="space-y-2 text-sm">
          {internTasks.map((t) => (
            <li
              key={t.id}
              className="flex justify-between gap-2 border-t border-slate-100 pt-2 first:border-0 first:pt-0"
            >
              <span>
                <span className="font-medium text-slate-900">{t.title}</span>
                {taskDetailLine(t) ? (
                  <span className="text-slate-500"> {taskDetailLine(t)}</span>
                ) : null}
              </span>
              <Badge variant="secondary">{t.status}</Badge>
            </li>
          ))}
          {internTasks.length === 0 ? (
            <li className="text-slate-500">No intern tasks</li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}