"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { api } from "@/lib/api";
import { useSnackbar } from "@/components/ui/snackbar";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import {
  CourseEditor,
  emptyCourseValue,
  editorValueToPayload,
  syncInstructorProfile,
  type CourseEditorValue,
} from "@/components/courses/course-editor";

export default function NewCoursePage() {
  const router = useRouter();
  const { show } = useSnackbar();
  const [value, setValue] = useState<CourseEditorValue>(emptyCourseValue);
  const [saving, setSaving] = useState(false);

  return (
    <div>
      <PageHeader
        icon={Plus}
        title="Add course tile"
        description="Set fees, cover, details and roadmap. Publish to show on the student app immediately."
        actions={
          <Button asChild variant="secondary">
            <Link href="/courses">
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Courses
            </Link>
          </Button>
        }
      />

      <CourseEditor
        value={value}
        onChange={setValue}
        saving={saving}
        submitLabel="Create & publish"
        onCancel={() => router.push("/courses")}
        onSave={async () => {
          setSaving(true);
          try {
            const created = await api<{ id: string }>("/courses", {
              method: "POST",
              body: JSON.stringify(editorValueToPayload(value)),
            });
            await syncInstructorProfile(value);
            show("Course created. Live for students if published.");
            router.push(`/courses/${created.id}`);
          } catch (e) {
            show(e instanceof Error ? e.message : "Could not create course", "error");
          } finally {
            setSaving(false);
          }
        }}
      />
    </div>
  );
}
