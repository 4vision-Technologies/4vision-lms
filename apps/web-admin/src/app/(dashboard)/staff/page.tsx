"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { readListCache, writeListCache } from "@/lib/list-cache";
import {
  accountStatusBadgeVariant,
  accountStatusLabel,
} from "@/lib/account-status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { SearchInput } from "@/components/ui/search-input";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { useSnackbar } from "@/components/ui/snackbar";
import { UserAvatar } from "@/components/ui/user-avatar";
import { SearchParamsBoundary } from "@/components/ui/search-params-boundary";
import { PageHeader, PageMetaPill } from "@/components/ui/page-header";
import {
  PaginationBar,
  TableEmptyRow,
  TableSkeletonRows,
} from "@/components/ui/data-table";
import {
  BriefcaseBusiness,
  MessageSquare,
  Pencil,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/lib/utils";

const CACHE_KEY = "lms_cache_staff_v2";

type TaughtCourse = {
  id: string;
  title: string;
  batch?: string | null;
  studentCount?: number;
  topicsTotal?: number;
  topicsTaught?: number;
};

type TeachingStudent = {
  id: string;
  name: string;
  email: string;
  status: string;
};

type TeachingStats = {
  studentCount: number;
  students: TeachingStudent[];
  topicsTotal: number;
  topicsTaught: number;
  taughtTopicTitles: string[];
  topicTitles: string[];
  totalPaid: number;
  totalFees: number;
  remainingFees: number;
};

type TodayAttn = {
  status: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  workedHours: number;
  missingHours: number;
  expectedHours: number;
  scheduledStart: string | null;
  scheduledEnd: string | null;
};

type StaffRow = {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  track?: string | null;
  designation?: string | null;
  status: string;
  profileImage?: string | null;
  taughtCourses: TaughtCourse[];
  teachingStats: TeachingStats;
  today?: TodayAttn | null;
};

type TaskChat = {
  id: string;
  senderName: string;
  senderRole: string;
  text: string;
  sentAt: string;
};

type TaskRow = {
  id: string;
  title: string;
  description?: string | null;
  assignedToId?: string | null;
  assignedToName?: string | null;
  assignedBy?: string | null;
  courseTitle?: string | null;
  audience?: string | null;
  status: string;
  dueAt?: string | null;
  spentMinutes?: number;
  timerMinutes?: number;
  chat?: TaskChat[];
};

function taskDetailLine(t: TaskRow) {
  const parts: string[] = [];
  if (t.assignedBy?.trim()) parts.push(`from ${t.assignedBy}`);
  if (t.assignedToName?.trim()) parts.push(`→ ${t.assignedToName}`);
  if (t.courseTitle?.trim()) parts.push(`, ${t.courseTitle}`);
  if (typeof t.spentMinutes === "number") parts.push(`, ${t.spentMinutes}m worked`);
  if (t.chat && t.chat.length > 0) parts.push(`, ${t.chat.length} chat`);
  if (t.dueAt) parts.push(`, due ${t.dueAt.slice(0, 10)}`);
  return parts.join(" ");
}

type StaffCache = {
  staff: StaffRow[];
  tasks: TaskRow[];
};

function accountStatusBadge(status: string) {
  return (
    <Badge variant={accountStatusBadgeVariant(status)}>
      {accountStatusLabel(status)}
    </Badge>
  );
}

function money(n: number) {
  return `Rs ${Math.round(n || 0).toLocaleString()}`;
}

function mapStaff(u: Record<string, unknown>): StaffRow {
  const taught = ((u.taughtCourses as TaughtCourse[] | undefined) ?? []).map((c) => ({
    id: String(c.id),
    title: String(c.title),
    batch: c.batch ?? null,
    studentCount: Number(c.studentCount ?? 0),
    topicsTotal: Number(c.topicsTotal ?? 0),
    topicsTaught: Number(c.topicsTaught ?? 0),
  }));
  const rawStats = (u.teachingStats as TeachingStats | undefined) ?? null;
  const teachingStats: TeachingStats = {
    studentCount: Number(rawStats?.studentCount ?? 0),
    students: (rawStats?.students ?? []).map((s) => ({
      id: String(s.id),
      name: String(s.name || ""),
      email: String(s.email || ""),
      status: String(s.status || ""),
    })),
    topicsTotal: Number(rawStats?.topicsTotal ?? 0),
    topicsTaught: Number(rawStats?.topicsTaught ?? 0),
    taughtTopicTitles: rawStats?.taughtTopicTitles ?? [],
    topicTitles: rawStats?.topicTitles ?? [],
    totalPaid: Number(rawStats?.totalPaid ?? 0),
    totalFees: Number(rawStats?.totalFees ?? 0),
    remainingFees: Number(rawStats?.remainingFees ?? 0),
  };
  return {
    id: String(u.id),
    name: String(u.name || u.fullName || ""),
    email: String(u.email || ""),
    phone: (u.phone as string) || null,
    track: (u.track as string) || null,
    designation: (u.designation as string) || null,
    status: String(u.status || "ACTIVE"),
    profileImage: (u.profileImage as string) || null,
    taughtCourses: taught,
    teachingStats,
    today: null,
  };
}

function fmtTime(iso: string | null | undefined) {
  if (!iso) return "Not marked";
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "Not marked";
  }
}

function StaffPageInner() {
  const { show } = useSnackbar();
  const confirm = useConfirm();
  const searchParams = useSearchParams();
  const taskChatId = (searchParams.get("taskChat") || "").trim();
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);
  const [editTask, setEditTask] = useState<TaskRow | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [chatTask, setChatTask] = useState<TaskRow | null>(null);
  const [chatText, setChatText] = useState("");
  const [expandedTeacherId, setExpandedTeacherId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const PAGE_SIZE = 8;
  const filteredStaff = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return staff;
    return staff.filter((s) =>
      [s.name, s.email, s.track, s.designation, s.phone]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [staff, query]);
  const pageCount = Math.max(1, Math.ceil(filteredStaff.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visibleStaff = filteredStaff.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const staffIds = useMemo(() => new Set(staff.map((s) => s.id)), [staff]);

  const staffTasks = useMemo(
    () =>
      tasks.filter(
        (t) =>
          t.audience === "STAFF" ||
          (t.assignedToId != null && staffIds.has(t.assignedToId))
      ),
    [tasks, staffIds]
  );

  const studentAssignments = useMemo(
    () =>
      tasks.filter(
        (t) =>
          t.audience === "STUDENT" ||
          (t.assignedToId != null && !staffIds.has(t.assignedToId))
      ),
    [tasks, staffIds]
  );

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const [userRes, taskList, board] = await Promise.all([
        api<{ items: Array<Record<string, unknown>> }>(
          "/users?accountType=STAFF&pageSize=100"
        ),
        api<TaskRow[]>("/tasks"),
        api<{
          rows: Array<{
            userId: string;
            today: TodayAttn;
            profileImage?: string | null;
          }>;
        }>("/attendance/staff/board").catch(() => ({ rows: [] })),
      ]);
      const byId = new Map(board.rows.map((r) => [r.userId, r]));
      const rows = userRes.items.map((u) => {
        const base = mapStaff(u);
        const hit = byId.get(base.id);
        return {
          ...base,
          profileImage: hit?.profileImage ?? base.profileImage,
          today: hit?.today ?? null,
        };
      });
      setStaff(rows);
      setTasks(taskList);
      writeListCache<StaffCache>(CACHE_KEY, { staff: rows, tasks: taskList });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Load failed");
      throw e;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const cached = readListCache<StaffCache>(CACHE_KEY);
    if (cached) {
      setStaff(cached.staff);
      setTasks(cached.tasks);
      setLoading(false);
    }
    refresh().catch((e) => show(e instanceof Error ? e.message : "Load failed"));
    const id = window.setInterval(() => {
      refresh().catch(() => {});
    }, 15000);
    return () => window.clearInterval(id);
  }, [refresh, show]);

  // Deep-link from notification: /staff?taskChat=<id>
  useEffect(() => {
    if (!taskChatId || tasks.length === 0) return;
    const match = tasks.find((t) => t.id === taskChatId);
    if (match) {
      setChatTask(match);
      setChatText("");
    }
  }, [taskChatId, tasks]);

  async function saveEdit() {
    if (!editTask || !editTitle.trim()) return;
    setActingId(editTask.id);
    try {
      await api(`/tasks/${editTask.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: editTitle.trim(),
          description: editDescription.trim(),
        }),
      });
      show("Assignment updated");
      setEditTask(null);
      await refresh();
    } catch (e) {
      show(e instanceof Error ? e.message : "Update failed");
    } finally {
      setActingId(null);
    }
  }

  async function removeTask(t: TaskRow) {
    const ok = await confirm({
      title: "Delete assignment?",
      message: `“${t.title}” will be removed. Student will be notified.`,
      confirmLabel: "Delete assignment",
      tone: "danger",
    });
    if (!ok) return;
    setActingId(t.id);
    try {
      await api(`/tasks/${t.id}`, { method: "DELETE" });
      show("Assignment deleted");
      await refresh();
    } catch (e) {
      show(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setActingId(null);
    }
  }

  async function sendTaskChat() {
    if (!chatTask || !chatText.trim()) return;
    setActingId(chatTask.id);
    try {
      await api(`/tasks/${chatTask.id}/messages`, {
        method: "POST",
        body: JSON.stringify({ text: chatText.trim() }),
      });
      setChatText("");
      await refresh();
      const latest = (await api<TaskRow[]>(`/tasks`)).find((x) => x.id === chatTask.id);
      if (latest) setChatTask(latest);
    } catch (e) {
      show(e instanceof Error ? e.message : "Chat send failed");
    } finally {
      setActingId(null);
    }
  }

  function renderTaskActions(t: TaskRow) {
    const busy = actingId === t.id;
    return (
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        <Badge variant="secondary">{t.status}</Badge>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => {
            setChatTask(t);
            setChatText("");
          }}
        >
          Chat{(t.chat?.length ?? 0) > 0 ? ` (${t.chat!.length})` : ""}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => {
            setEditTask(t);
            setEditTitle(t.title);
            setEditDescription(t.description || "");
          }}
        >
          Edit
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => void removeTask(t)}
        >
          Delete
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-fade-in">
      <PageHeader
        title="Teachers"
        description="Attendance hours, teaching load, and assignments. Assign students from a student profile or set a course instructor from Courses."
        icon={BriefcaseBusiness}
        meta={
          <PageMetaPill
            label="Total"
            value={loading && staff.length === 0 ? "…" : staff.length}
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
            <h3 className="text-[15px] font-bold text-slate-900">Teacher roster</h3>
            <p className="text-xs text-slate-500">
              {filteredStaff.length} teacher{filteredStaff.length === 1 ? "" : "s"}
              {query ? ` matching “${query}”` : ""}
            </p>
          </div>
          <SearchInput
            value={query}
            onChange={(v) => {
              setQuery(v);
              setPage(1);
            }}
            placeholder="Search teachers by name, email, track…"
            className="w-full sm:max-w-xs"
          />
        </div>
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50/80 text-[11px] uppercase tracking-[0.06em] text-slate-500">
            <tr>
              <th className="px-5 py-3 font-semibold">Name</th>
              <th className="px-5 py-3 font-semibold">Email / Role</th>
              <th className="px-5 py-3 font-semibold">Today</th>
              <th className="px-5 py-3 font-semibold">In / Out</th>
              <th className="px-5 py-3 font-semibold">Worked</th>
              <th className="px-5 py-3 font-semibold">Missing</th>
              <th className="px-5 py-3 font-semibold">Courses</th>
              <th className="px-5 py-3 font-semibold">Account</th>
              <th className="px-5 py-3 font-semibold">Details</th>
            </tr>
          </thead>
          <tbody>
            {loading && staff.length === 0 ? (
              <TableSkeletonRows rows={5} cols={9} />
            ) : null}
            {visibleStaff.map((s) => {
              const stats = s.teachingStats;
              const courseLine =
                s.taughtCourses.length > 0
                  ? s.taughtCourses
                      .map((c) => (c.batch ? `${c.title} (${c.batch})` : c.title))
                      .join(", ")
                  : "No courses assigned yet";
              const expanded = expandedTeacherId === s.id;
              const studentNames =
                stats.students.length > 0
                  ? stats.students.map((x) => x.name).join(", ")
                  : "No students";
              const taughtLine =
                stats.taughtTopicTitles.length > 0
                  ? stats.taughtTopicTitles.slice(0, 8).join(", ")
                  : "No topics completed yet";
              return (
                <Fragment key={s.id}>
                  <tr className="border-t border-[#EEF3FA] transition-colors hover:bg-[#F8FBFF]">
                    <td className="px-5 py-3.5">
                      <Link
                        href={`/users/${s.id}`}
                        className="flex items-center gap-2.5 font-semibold hover:text-blue-700"
                      >
                        <UserAvatar
                          name={s.name}
                          email={s.email}
                          accountType="STAFF"
                          src={s.profileImage}
                          size="sm"
                        />
                        {s.name}
                      </Link>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {[s.track, s.designation].filter(Boolean).join(" · ") ||
                          "Staff"}
                      </p>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="text-xs">{s.email}</p>
                      <p className="text-xs text-slate-500">
                        {s.designation || s.phone?.trim() || "No role set"}
                      </p>
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge
                        variant={
                          s.today?.status === "COMPLETE" ||
                          s.today?.status === "AUTO_CHECKOUT"
                            ? "success"
                            : s.today?.status === "ABSENT" ||
                                s.today?.status === "OFF"
                              ? "outline"
                              : "warning"
                        }
                      >
                        {s.today?.status ?? "Not marked"}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      {fmtTime(s.today?.checkInAt)} / {fmtTime(s.today?.checkOutAt)}
                    </td>
                    <td className="px-5 py-3.5 text-xs font-semibold">
                      {s.today ? `${s.today.workedHours}h` : "No hours yet"}
                    </td>
                    <td className="px-5 py-3.5 text-xs font-semibold text-rose-600">
                      {s.today ? `${s.today.missingHours}h` : "Not marked"}
                    </td>
                    <td
                      className="max-w-[160px] px-5 py-3.5 text-xs text-slate-600"
                      title={courseLine}
                    >
                      <button
                        type="button"
                        className="text-left"
                        onClick={() =>
                          setExpandedTeacherId(expanded ? null : s.id)
                        }
                      >
                        {courseLine}
                      </button>
                    </td>
                    <td className="px-5 py-3.5">{accountStatusBadge(s.status)}</td>
                    <td className="px-5 py-3.5">
                      <Button size="sm" variant="secondary" asChild>
                        <Link href={`/users/${s.id}`}>View details</Link>
                      </Button>
                    </td>
                  </tr>
                  {expanded ? (
                    <tr className="bg-[#F8FBFF]">
                      <td colSpan={9} className="px-5 py-4">
                        <div className="grid gap-4 md:grid-cols-3">
                          <div>
                            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                              Students ({stats.studentCount})
                            </p>
                            <ul className="space-y-1 text-xs text-slate-700">
                              {stats.students.map((st) => (
                                <li key={st.id}>
                                  <Link
                                    href={`/users/${st.id}`}
                                    className="font-medium hover:text-blue-700"
                                  >
                                    {st.name}
                                  </Link>
                                  <span className="text-slate-400">
                                    {" "}
                                    · {st.email}
                                  </span>
                                </li>
                              ))}
                              {stats.students.length === 0 ? (
                                <li className="text-slate-400">None enrolled</li>
                              ) : null}
                            </ul>
                          </div>
                          <div>
                            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                              Topics taught ({stats.topicsTaught})
                            </p>
                            <p className="text-xs leading-relaxed text-slate-700">
                              {stats.taughtTopicTitles.length
                                ? stats.taughtTopicTitles.join(", ")
                                : "No student has completed a topic yet"}
                            </p>
                          </div>
                          <div>
                            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                              Fee summary
                            </p>
                            <p className="text-xs text-slate-700">
                              Students under this teacher have paid{" "}
                              <strong>{money(stats.totalPaid)}</strong> of{" "}
                              <strong>{money(stats.totalFees)}</strong>. Remaining{" "}
                              <strong>{money(stats.remainingFees)}</strong>.
                            </p>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
            {visibleStaff.length === 0 && !loading ? (
              <TableEmptyRow
                colSpan={9}
                icon={BriefcaseBusiness}
                title={
                  query
                    ? "No teachers match this search"
                    : "No teachers yet"
                }
                description={
                  query
                    ? "Try a different name, email, track or designation."
                    : "Add from Users as Teacher to see them here."
                }
              />
            ) : null}
          </tbody>
        </table>
        <PaginationBar
          page={safePage}
          pageCount={pageCount}
          total={filteredStaff.length}
          pageSize={PAGE_SIZE}
          onPageChange={setPage}
        />
      </div>

      <div className="glass-card p-5">
        <h3 className="mb-1 text-sm font-semibold text-slate-900">Student assignments</h3>
        <p className="mb-3 text-xs text-slate-500">
          Live from teacher app. Edit or delete here too. Refreshes every 15s.
        </p>
        <ul className="space-y-2 text-sm">
          {studentAssignments.map((t) => (
            <li
              key={t.id}
              className="flex flex-wrap items-start justify-between gap-2 border-t border-slate-100 pt-2 first:border-0 first:pt-0"
            >
              <span className="min-w-0">
                <span className="font-medium text-slate-900">{t.title}</span>
                {taskDetailLine(t) ? (
                  <span className="text-slate-500"> {taskDetailLine(t)}</span>
                ) : null}
              </span>
              {renderTaskActions(t)}
            </li>
          ))}
          {studentAssignments.length === 0 ? (
            <li className="text-slate-500">No student assignments yet</li>
          ) : null}
        </ul>
      </div>

      <div className="glass-card p-5">
        <h3 className="mb-3 text-sm font-semibold text-slate-900">Staff tasks</h3>
        <ul className="space-y-2 text-sm">
          {staffTasks.map((t) => (
            <li
              key={t.id}
              className="flex flex-wrap items-start justify-between gap-2 border-t border-slate-100 pt-2 first:border-0 first:pt-0"
            >
              <span className="min-w-0">
                <span className="font-medium text-slate-900">{t.title}</span>
                {taskDetailLine(t) ? (
                  <span className="text-slate-500"> {taskDetailLine(t)}</span>
                ) : null}
              </span>
              {renderTaskActions(t)}
            </li>
          ))}
          {staffTasks.length === 0 ? (
            <li className="text-slate-500">No staff tasks</li>
          ) : null}
        </ul>
      </div>

      <Modal
        open={Boolean(editTask)}
        onClose={() => {
          if (actingId) return;
          setEditTask(null);
        }}
        title="Edit assignment"
        description={editTask?.assignedToName || "Assignee"}
        icon={Pencil}
        tone="blue"
        size="md"
        dismissible={!actingId}
        footer={
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={actingId === editTask?.id || !editTitle.trim()}
              onClick={() => void saveEdit()}
            >
              Save
            </Button>
            <Button
              variant="secondary"
              disabled={actingId === editTask?.id}
              onClick={() => setEditTask(null)}
            >
              Cancel
            </Button>
          </div>
        }
      >
        {editTask ? (
          <div className="space-y-3">
            <Input
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              placeholder="Title"
              aria-label="Assignment title"
            />
            <Textarea
              rows={4}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              placeholder="Instructions"
              aria-label="Assignment instructions"
            />
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(chatTask)}
        onClose={() => {
          if (actingId) return;
          setChatTask(null);
        }}
        title={chatTask?.title || "Task chat"}
        description={
          chatTask
            ? `${chatTask.assignedToName || "Student"}${
                typeof chatTask.spentMinutes === "number"
                  ? `, ${chatTask.spentMinutes}m worked`
                  : ""
              }`
            : undefined
        }
        icon={MessageSquare}
        tone="blue"
        size="md"
        dismissible={!actingId}
        footer={
          <div className="flex w-full flex-col gap-2">
            <div className="flex gap-2">
              <Input
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Reply to student…"
                onKeyDown={(e) => {
                  if (e.key === "Enter") void sendTaskChat();
                }}
              />
              <Button
                disabled={actingId === chatTask?.id || !chatText.trim()}
                onClick={() => void sendTaskChat()}
              >
                Send
              </Button>
            </div>
            <Button
              variant="secondary"
              disabled={actingId === chatTask?.id}
              onClick={() => setChatTask(null)}
            >
              Close
            </Button>
          </div>
        }
      >
        {chatTask ? (
          <div className="flex-1 space-y-2 overflow-y-auto rounded-xl border border-[#EEF3FA] bg-[#F8FBFF] p-3 text-sm">
            {(chatTask.chat || []).length === 0 ? (
              <p className="py-4 text-center text-slate-500">No messages yet</p>
            ) : (
              (chatTask.chat || []).map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl px-3 py-2 ${
                    m.senderRole === "ADMIN"
                      ? "ml-6 bg-[#2563EB] text-white shadow-sm shadow-blue-600/20"
                      : "mr-6 border border-[#E4ECF7] bg-white text-slate-800"
                  }`}
                >
                  <div className="text-[11px] opacity-70">
                    {m.senderName}, {m.sentAt.slice(11, 16) || m.sentAt}
                  </div>
                  <div>{m.text}</div>
                </div>
              ))
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

export default function StaffPage() {
  return (
    <SearchParamsBoundary>
      <StaffPageInner />
    </SearchParamsBoundary>
  );
}