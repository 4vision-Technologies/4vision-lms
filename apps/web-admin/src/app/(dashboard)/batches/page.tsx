"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Building2,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from "lucide-react";
import { api } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { NativeSelect, FormField } from "@/components/ui/native-select";
import { PageHeader, PageMetaPill } from "@/components/ui/page-header";
import { SearchInput } from "@/components/ui/search-input";
import { Skeleton } from "@/components/ui/skeleton";
import { useSnackbar } from "@/components/ui/snackbar";

type BatchRow = {
  id: string;
  code: string;
  name: string;
  departmentId: string | null;
  departmentName: string | null;
  studentsCount: number;
  coursesCount: number;
  createdAt: string;
  updatedAt: string;
};

type DepartmentRow = {
  id: string;
  name: string;
  batchesCount: number;
};

export default function BatchesPage() {
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [departments, setDepartments] = useState<DepartmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");

  // Create form
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [creating, setCreating] = useState(false);

  // Edit modal
  const [editing, setEditing] = useState<BatchRow | null>(null);
  const [editCode, setEditCode] = useState("");
  const [editName, setEditName] = useState("");
  const [editDepartmentId, setEditDepartmentId] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const { show } = useSnackbar();
  const confirm = useConfirm();

  const loadBatches = useCallback(async () => {
    const rows = await api<BatchRow[]>("/batches");
    setBatches(rows);
  }, []);

  const loadDepartments = useCallback(async () => {
    try {
      const rows = await api<DepartmentRow[]>("/batches/departments");
      setDepartments(rows);
    } catch {
      /* department select is optional */
    }
  }, []);

  const refresh = useCallback(
    async (mode: "initial" | "manual" = "manual") => {
      if (mode === "initial") setLoading(true);
      else setRefreshing(true);
      try {
        await Promise.all([loadBatches(), loadDepartments()]);
      } catch (e) {
        show(String(e), "error");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [loadBatches, loadDepartments, show]
  );

  useEffect(() => {
    void refresh("initial");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return batches;
    return batches.filter(
      (b) =>
        b.code.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        (b.departmentName ?? "").toLowerCase().includes(q)
    );
  }, [batches, query]);

  const totalStudents = useMemo(
    () => batches.reduce((sum, b) => sum + b.studentsCount, 0),
    [batches]
  );

  async function handleCreate() {
    const trimmedCode = code.trim().toUpperCase();
    const trimmedName = name.trim();
    if (!trimmedCode) {
      show("Batch code is required", "error");
      return;
    }
    if (!trimmedName) {
      show("Batch name is required", "error");
      return;
    }
    setCreating(true);
    try {
      const created = await api<BatchRow>("/batches", {
        method: "POST",
        body: JSON.stringify({
          code: trimmedCode,
          name: trimmedName,
          departmentId: departmentId || null,
        }),
      });
      setBatches((prev) =>
        [...prev.filter((b) => b.id !== created.id), created].sort((a, b) =>
          a.code.localeCompare(b.code)
        )
      );
      setCode("");
      setName("");
      setDepartmentId("");
      show(`Batch ${created.code} created`);
      void loadDepartments();
    } catch (e) {
      show(String(e), "error");
    } finally {
      setCreating(false);
    }
  }

  function openEdit(row: BatchRow) {
    setEditing(row);
    setEditCode(row.code);
    setEditName(row.name);
    setEditDepartmentId(row.departmentId ?? "");
  }

  async function handleEditSave() {
    if (!editing) return;
    const trimmedCode = editCode.trim().toUpperCase();
    const trimmedName = editName.trim();
    if (!trimmedCode) {
      show("Batch code is required", "error");
      return;
    }
    if (!trimmedName) {
      show("Batch name is required", "error");
      return;
    }
    setSavingEdit(true);
    try {
      const updated = await api<BatchRow>(`/batches/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          code: trimmedCode,
          name: trimmedName,
          departmentId: editDepartmentId || null,
        }),
      });
      setBatches((prev) =>
        prev
          .map((b) => (b.id === updated.id ? updated : b))
          .sort((a, b) => a.code.localeCompare(b.code))
      );
      setEditing(null);
      show(`Batch ${updated.code} updated`);
    } catch (e) {
      show(String(e), "error");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDelete(row: BatchRow) {
    const ok = await confirm({
      title: `Delete batch ${row.code}?`,
      message: `"${row.name}" will be removed. ${row.studentsCount} student${
        row.studentsCount === 1 ? "" : "s"
      } and ${row.coursesCount} course${
        row.coursesCount === 1 ? "" : "s"
      } linked to it will be unlinked (not deleted).`,
      confirmLabel: "Delete batch",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await api(`/batches/${row.id}`, { method: "DELETE" });
      setBatches((prev) => prev.filter((b) => b.id !== row.id));
      show(`Batch ${row.code} deleted`);
      void loadDepartments();
    } catch (e) {
      show(String(e), "error");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Batches"
        description="Create, rename, and remove batch codes used across students, courses, and the mobile app — no seed script needed."
        icon={Layers}
        meta={
          <>
            <PageMetaPill label="Batches" value={batches.length} />
            <PageMetaPill label="Students" value={totalStudents} />
          </>
        }
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => void refresh("manual")}
            disabled={refreshing}
          >
            <RefreshCw
              className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
        }
      />

      {/* Create form */}
      <div className="glass-card p-5">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-blue-500 text-white shadow-sm shadow-blue-600/30 ring-1 ring-inset ring-white/20">
            <Plus className="h-4 w-4" strokeWidth={2} />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Add a new batch
            </h2>
            <p className="text-xs text-slate-500">
              New batches appear immediately in user forms, course editors, and
              the app.
            </p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)_auto] lg:items-end">
          <FormField label="Batch code" htmlFor="new-batch-code">
            <Input
              id="new-batch-code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="e.g. FV-FLUTTER-DEC-26"
              maxLength={40}
            />
          </FormField>
          <FormField label="Batch name" htmlFor="new-batch-name">
            <Input
              id="new-batch-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Flutter Dec 26"
              maxLength={80}
            />
          </FormField>
          <FormField label="Department" htmlFor="new-batch-dept" optional>
            <NativeSelect
              id="new-batch-dept"
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
            >
              <option value="">No department</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          <Button
            type="button"
            onClick={() => void handleCreate()}
            disabled={creating || !code.trim() || !name.trim()}
            className="h-10"
          >
            <Plus className="h-4 w-4" />
            {creating ? "Adding…" : "Add batch"}
          </Button>
        </div>
      </div>

      {/* List */}
      <div className="glass-card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[#EEF3FA] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">All batches</h2>
            <p className="text-xs text-slate-500">
              {filtered.length} of {batches.length} shown
            </p>
          </div>
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search by code, name, or department…"
            className="sm:max-w-xs"
          />
        </div>

        {loading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-14 w-full rounded-xl" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="text-sm font-semibold text-slate-700">
              {batches.length === 0 ? "No batches yet" : "No batches match your search"}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {batches.length === 0
                ? "Add your first batch above to start assigning students."
                : "Try a different code or name."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#EEF3FA] text-[11px] font-bold uppercase tracking-wide text-slate-400">
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3 text-center">Students</th>
                  <th className="px-4 py-3 text-center">Courses</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5FB]">
                {filtered.map((b) => (
                  <tr key={b.id} className="transition-colors hover:bg-[#FAFCFF]">
                    <td className="px-4 py-3">
                      <Badge variant="default" className="font-mono text-[11px]">
                        {b.code}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {b.name}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {b.departmentName ? (
                        <span className="inline-flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5 text-slate-400" />
                          {b.departmentName}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="num inline-flex items-center gap-1.5 font-semibold text-slate-800">
                        <Users className="h-3.5 w-3.5 text-slate-400" />
                        {b.studentsCount}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="num inline-flex items-center gap-1.5 font-semibold text-slate-800">
                        <BookOpen className="h-3.5 w-3.5 text-slate-400" />
                        {b.coursesCount}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openEdit(b)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={`Delete ${b.code}`}
                          title="Delete batch"
                          onClick={() => void handleDelete(b)}
                        >
                          <Trash2 className="h-4 w-4 text-rose-500" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit modal */}
      <Modal
        open={editing !== null}
        onClose={() => {
          if (!savingEdit) setEditing(null);
        }}
        title="Edit batch"
        description={
          editing
            ? `Update code, name, or department for ${editing.code}.`
            : undefined
        }
        icon={Pencil}
        dismissible={!savingEdit}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditing(null)}
              disabled={savingEdit}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void handleEditSave()}
              disabled={
                savingEdit || !editCode.trim() || !editName.trim()
              }
            >
              {savingEdit ? "Saving…" : "Save changes"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormField label="Batch code" htmlFor="edit-batch-code">
            <Input
              id="edit-batch-code"
              value={editCode}
              onChange={(e) => setEditCode(e.target.value.toUpperCase())}
              maxLength={40}
            />
          </FormField>
          <FormField label="Batch name" htmlFor="edit-batch-name">
            <Input
              id="edit-batch-name"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              maxLength={80}
            />
          </FormField>
          <FormField label="Department" htmlFor="edit-batch-dept" optional>
            <NativeSelect
              id="edit-batch-dept"
              value={editDepartmentId}
              onChange={(e) => setEditDepartmentId(e.target.value)}
            >
              <option value="">No department</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </NativeSelect>
          </FormField>
          {editing && editing.studentsCount + editing.coursesCount > 0 ? (
            <p className="rounded-xl border border-[#E4ECF7] bg-[#FAFCFF] px-3 py-2 text-xs leading-relaxed text-slate-500">
              Renaming the code updates it everywhere it is linked. Currently in
              use by {editing.studentsCount} student
              {editing.studentsCount === 1 ? "" : "s"} and{" "}
              {editing.coursesCount} course
              {editing.coursesCount === 1 ? "" : "s"}.
            </p>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}
