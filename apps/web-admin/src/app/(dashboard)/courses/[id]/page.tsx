"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, BookOpen, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { useSnackbar } from "@/components/ui/snackbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { TableEmptyRow } from "@/components/ui/data-table";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  CourseEditor,
  courseToEditorValue,
  editorValueToPayload,
  emptyCourseValue,
  syncInstructorProfile,
  type CourseEditorValue,
} from "@/components/courses/course-editor";

type CourseDto = {
  id: string;
  title: string;
  category: string;
  batch?: string | null;
  description?: string | null;
  thumbnailUrl?: string | null;
  durationMonths: number;
  monthlyFee: number;
  installmentFee: number;
  installmentCount?: number;
  totalFee: number;
  published: boolean;
  allowEnrollmentRequests?: boolean;
  instructorId?: string | null;
  instructorName?: string | null;
  instructorExperience?: string | null;
  instructorBio?: string | null;
  enrolledCount?: number;
  outline?: {
    id: string;
    title: string;
    topics: { id: string; title: string; minutes?: number }[];
  }[];
};

type EnrolledStudent = {
  id: string;
  name: string;
  email: string;
  batch?: string | null;
  enrolledAt: string;
  startDate?: string | null;
  feeStatus?: string | null;
  attendancePercent: number;
  enrollmentStatus: string;
  accountStatus?: string;
  teacherId?: string | null;
  teacherName?: string | null;
};

type UserOption = {
  id: string;
  fullName?: string;
  name?: string;
  email?: string;
};

type StudentsPayload = {
  pendingEnrollmentRequests: number;
  totalEnrolled: number;
  activeStudents: number;
  students: EnrolledStudent[];
};

export default function EditCoursePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { show } = useSnackbar();
  const confirm = useConfirm();
  const [value, setValue] = useState<CourseEditorValue>(emptyCourseValue);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [courseMeta, setCourseMeta] = useState<CourseDto | null>(null);
  const [enrollment, setEnrollment] = useState<StudentsPayload | null>(null);
  const [staffOptions, setStaffOptions] = useState<UserOption[]>([]);
  const [studentOptions, setStudentOptions] = useState<UserOption[]>([]);
  const [addStudentId, setAddStudentId] = useState("");
  const [addTeacherId, setAddTeacherId] = useState("");
  const [addBusy, setAddBusy] = useState(false);
  const [teacherBusyId, setTeacherBusyId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  async function loadEnrollment(id = params?.id) {
    if (!id) return;
    const students = await api<StudentsPayload>(
      `/courses/${id}/students`
    ).catch(() => null);
    if (students) setEnrollment(students);
  }

  async function changeTeacher(studentId: string, teacherId: string) {
    if (!params?.id) return;
    setTeacherBusyId(studentId);
    try {
      await api(`/courses/${params.id}/students/${studentId}`, {
        method: "PATCH",
        body: JSON.stringify({ teacherId: teacherId || null }),
      });
      show(
        teacherId
          ? "Teacher updated"
          : "Teacher reset to course instructor"
      );
      await loadEnrollment();
    } catch (e) {
      show(e instanceof Error ? e.message : "Could not update teacher", "error");
    } finally {
      setTeacherBusyId(null);
    }
  }

  async function removeStudent(studentId: string, name: string) {
    if (!params?.id) return;
    const ok = await confirm({
      title: `Remove ${name} from this course?`,
      message:
        "The student will lose access to this course. You can add them again later.",
      confirmLabel: "Remove student",
      tone: "danger",
    });
    if (!ok) return;
    setRemovingId(studentId);
    try {
      await api(`/courses/${params.id}/students/${studentId}`, {
        method: "DELETE",
      });
      show("Student removed");
      await loadEnrollment();
    } catch (e) {
      show(e instanceof Error ? e.message : "Could not remove student", "error");
    } finally {
      setRemovingId(null);
    }
  }

  async function addStudent() {
    if (!params?.id || !addStudentId) return;
    setAddBusy(true);
    try {
      await api(`/courses/${params.id}/students`, {
        method: "POST",
        body: JSON.stringify({
          studentId: addStudentId,
          teacherId: addTeacherId || null,
        }),
      });
      show("Student added to course");
      setAddStudentId("");
      setAddTeacherId("");
      await loadEnrollment();
    } catch (e) {
      show(e instanceof Error ? e.message : "Could not add student", "error");
    } finally {
      setAddBusy(false);
    }
  }

  useEffect(() => {
    api<{ items: UserOption[] }>("/users?accountType=STAFF&pageSize=100")
      .then((r) => setStaffOptions(r.items ?? []))
      .catch(() => setStaffOptions([]));
    api<{ items: UserOption[] }>("/users?accountType=STUDENT&pageSize=200")
      .then((r) => setStudentOptions(r.items ?? []))
      .catch(() => setStudentOptions([]));
  }, []);

  useEffect(() => {
    if (!params?.id) return;
    setLoading(true);
    Promise.all([
      api<CourseDto>(`/courses/${params.id}`),
      api<StudentsPayload>(`/courses/${params.id}/students`).catch(() => null),
    ])
      .then(([c, students]) => {
        setCourseMeta(c);
        setValue(courseToEditorValue(c));
        if (students) setEnrollment(students);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Failed"))
      .finally(() => setLoading(false));
  }, [params?.id]);

  if (loading) {
    return (
      <div>
        <PageHeader
          icon={BookOpen}
          title="Edit course"
          description="Loading course details…"
        />
        <div className="glass-card space-y-4 p-5">
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-4 w-full max-w-xl" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        <PageHeader
          icon={BookOpen}
          title="Edit course"
          description="Course details could not be loaded."
        />
        <div className="glass-card flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <BookOpen className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-900">
              Could not load this course
            </p>
            <p className="mt-1 max-w-md text-sm text-slate-500">{error}</p>
          </div>
          <Button asChild variant="secondary">
            <Link href="/courses">Back to courses</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        icon={BookOpen}
        title="Edit course"
        description="Update fees, cover, modules or lectures. Student app picks this up on next refresh."
        meta={
          courseMeta ? (
            <Badge variant={courseMeta.published ? "success" : "secondary"}>
              {courseMeta.published ? "Published" : "Draft"}
            </Badge>
          ) : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="secondary">
              <Link href="/courses">
                <ArrowLeft className="mr-1.5 h-4 w-4" />
                Courses
              </Link>
            </Button>
            <Button
              variant="destructive"
              onClick={async () => {
                if (!params?.id) return;
                const ok = await confirm({
                  title: "Delete course permanently?",
                  message:
                    "The course, its roadmap and enrollments will be removed. This cannot be undone.",
                  confirmLabel: "Delete course",
                  tone: "danger",
                });
                if (!ok) return;
                try {
                  await api(`/courses/${params.id}`, { method: "DELETE" });
                  show("Course deleted");
                  router.push("/courses");
                } catch (e) {
                  show(e instanceof Error ? e.message : "Delete failed", "error");
                }
              }}
            >
              <Trash2 className="mr-1.5 h-4 w-4" />
              Delete
            </Button>
          </div>
        }
      />

      {courseMeta ? (
        <div className="glass-card mb-6 space-y-5 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-lg font-semibold text-slate-900">
                {courseMeta.title}
              </h3>
              {courseMeta.description ? (
                <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                  {courseMeta.description}
                </p>
              ) : (
                <p className="mt-1 text-sm text-slate-400">No description</p>
              )}
            </div>
          </div>

          <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#E4ECF7] bg-[#FAFCFF] px-4 py-3">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                Duration
              </dt>
              <dd className="mt-1 font-semibold text-slate-900">
                {courseMeta.durationMonths} mo
              </dd>
            </div>
            <div className="rounded-xl border border-[#E4ECF7] bg-[#FAFCFF] px-4 py-3">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                Fees
              </dt>
              <dd className="mt-1 font-semibold text-slate-900">
                Rs {courseMeta.monthlyFee.toLocaleString()}/mo, Rs{" "}
                {courseMeta.totalFee.toLocaleString()} total
              </dd>
            </div>
            <div className="rounded-xl border border-[#E4ECF7] bg-[#FAFCFF] px-4 py-3">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                Instructor
              </dt>
              <dd className="mt-1 font-semibold text-slate-900">
                {courseMeta.instructorId ? (
                  <Link
                    href={`/users/${courseMeta.instructorId}`}
                    className="text-blue-600 hover:underline"
                  >
                    {courseMeta.instructorName || "View instructor"}
                  </Link>
                ) : (
                  courseMeta.instructorName || "—"
                )}
              </dd>
            </div>
            <div className="rounded-xl border border-[#E4ECF7] bg-[#FAFCFF] px-4 py-3">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                Batch
              </dt>
              <dd className="mt-1 font-semibold text-slate-900">
                {courseMeta.batch || "—"}
              </dd>
            </div>
            <div className="rounded-xl border border-[#E4ECF7] bg-[#FAFCFF] px-4 py-3">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                Enrolled
              </dt>
              <dd className="mt-1 font-semibold text-slate-900">
                {enrollment?.totalEnrolled ?? courseMeta.enrolledCount ?? 0}{" "}
                total
              </dd>
            </div>
            <div className="rounded-xl border border-[#E4ECF7] bg-[#FAFCFF] px-4 py-3">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                Active students
              </dt>
              <dd className="mt-1 font-semibold text-slate-900">
                {enrollment?.activeStudents ?? "—"}
              </dd>
            </div>
            <div className="rounded-xl border border-[#E4ECF7] bg-[#FAFCFF] px-4 py-3">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                Pending requests
              </dt>
              <dd className="mt-1 font-semibold text-slate-900">
                {(enrollment?.pendingEnrollmentRequests ?? 0) > 0 ? (
                  <Link
                    href={`/courses/requests?courseId=${params.id}`}
                    className="text-blue-600 hover:underline"
                  >
                    {enrollment?.pendingEnrollmentRequests} pending →
                  </Link>
                ) : (
                  "0"
                )}
              </dd>
            </div>
            <div className="rounded-xl border border-[#E4ECF7] bg-[#FAFCFF] px-4 py-3">
              <dt className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                Category
              </dt>
              <dd className="mt-1 font-semibold text-slate-900">
                {courseMeta.category}
              </dd>
            </div>
          </dl>

          <div>
            <h4 className="mb-2 text-sm font-semibold text-slate-900">
              Enrolled students
            </h4>
            <div className="mb-3 flex flex-wrap items-end gap-2 rounded-xl border border-[#E4ECF7] bg-[#FAFCFF] p-3">
              <div className="min-w-[200px] flex-1">
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                  Add student
                </label>
                <select
                  value={addStudentId}
                  onChange={(e) => setAddStudentId(e.target.value)}
                  className="h-9 w-full rounded-xl border border-[#E4ECF7] bg-white px-3 text-sm"
                >
                  <option value="">Select student…</option>
                  {studentOptions
                    .filter(
                      (st) =>
                        !(enrollment?.students ?? []).some(
                          (s) => s.id === st.id
                        )
                    )
                    .map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.fullName || st.name || st.email}
                        {st.email ? ` — ${st.email}` : ""}
                      </option>
                    ))}
                </select>
              </div>
              <div className="min-w-[180px]">
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                  Teacher (optional)
                </label>
                <select
                  value={addTeacherId}
                  onChange={(e) => setAddTeacherId(e.target.value)}
                  className="h-9 w-full rounded-xl border border-[#E4ECF7] bg-white px-3 text-sm"
                >
                  <option value="">Course instructor (default)</option>
                  {staffOptions.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.fullName || t.name || t.email}
                    </option>
                  ))}
                </select>
              </div>
              <Button
                size="sm"
                disabled={!addStudentId || addBusy}
                onClick={() => void addStudent()}
              >
                {addBusy ? "Adding…" : "Add to course"}
              </Button>
            </div>
            <div className="table-scroll overflow-hidden rounded-xl border border-[#E4ECF7]">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50/80 text-[11px] uppercase tracking-[0.06em] text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Name</th>
                    <th className="px-4 py-2.5 font-semibold">Email</th>
                    <th className="px-4 py-2.5 font-semibold">Batch</th>
                    <th className="px-4 py-2.5 font-semibold">Teacher</th>
                    <th className="px-4 py-2.5 font-semibold">Enrolled</th>
                    <th className="px-4 py-2.5 font-semibold">Fees</th>
                    <th className="px-4 py-2.5 font-semibold">Attendance</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(enrollment?.students ?? []).map((s) => (
                    <tr
                      key={s.id}
                      className="border-t border-[#EEF3FA] transition-colors hover:bg-[#F8FBFF]"
                    >
                      <td className="px-4 py-3">
                        <Link
                          href={`/users/${s.id}`}
                          className="font-semibold text-slate-900 hover:text-blue-700"
                        >
                          {s.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {s.email}
                      </td>
                      <td className="px-4 py-3">{s.batch || "—"}</td>
                      <td className="px-4 py-3">
                        <select
                          value={s.teacherId ?? ""}
                          disabled={teacherBusyId === s.id}
                          onChange={(e) =>
                            void changeTeacher(s.id, e.target.value)
                          }
                          className="h-8 max-w-[170px] rounded-lg border border-[#E4ECF7] bg-white px-2 text-xs"
                          title="Change teacher for this student"
                        >
                          <option value="">
                            Course instructor
                            {courseMeta?.instructorName
                              ? ` (${courseMeta.instructorName})`
                              : ""}
                          </option>
                          {staffOptions.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.fullName || t.name || t.email}
                            </option>
                          ))}
                          {s.teacherId &&
                          !staffOptions.some((t) => t.id === s.teacherId) ? (
                            <option value={s.teacherId}>
                              {s.teacherName || "Current teacher"}
                            </option>
                          ) : null}
                        </select>
                        <span className="mt-1 block text-[11px] text-slate-500">
                          {s.teacherName ||
                            courseMeta?.instructorName ||
                            "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {s.enrolledAt}
                      </td>
                      <td className="px-4 py-3">
                        {s.feeStatus ? (
                          <Badge variant="outline">{s.feeStatus}</Badge>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="num px-4 py-3 font-semibold">
                        {s.attendancePercent}%
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {s.enrollmentStatus}
                        {s.accountStatus ? `, ${s.accountStatus}` : ""}
                      </td>
                      <td className="px-4 py-3">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={removingId === s.id}
                          onClick={() => void removeStudent(s.id, s.name)}
                        >
                          {removingId === s.id ? "Removing…" : "Remove"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {(enrollment?.students ?? []).length === 0 ? (
                    <TableEmptyRow
                      colSpan={9}
                      title="No enrolled students yet"
                      description="Add a student above, or wait for them to enroll in this course."
                    />
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      <CourseEditor
        value={value}
        onChange={setValue}
        saving={saving}
        submitLabel="Save changes"
        onCancel={() => router.push("/courses")}
        onSave={async () => {
          if (!params?.id) return;
          setSaving(true);
          try {
            const saved = await api<CourseDto>(`/courses/${params.id}`, {
              method: "PATCH",
              body: JSON.stringify(editorValueToPayload(value)),
            });
            await syncInstructorProfile(value);
            setCourseMeta(saved);
            setValue(courseToEditorValue(saved));
            show("Course saved. Students notified and app will refresh live.");
            router.push("/courses");
          } catch (e) {
            show(e instanceof Error ? e.message : "Could not save", "error");
          } finally {
            setSaving(false);
          }
        }}
      />
    </div>
  );
}
