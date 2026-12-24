import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { AccountType, NotificationType, TaskStatus } from "@prisma/client";
import {
  canAssignOnCourse,
  canAssignToStudent,
} from "../common/production-guards";
import { NotificationsService } from "../notifications/notifications.service";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService
  ) {}

  async listTasks(filters?: { assigneeId?: string; audience?: AccountType }) {
    const rows = await this.prisma.task.findMany({
      where: {
        assigneeId: filters?.assigneeId,
        audience: filters?.audience,
      },
      include: {
        assignee: true,
        createdBy: true,
        course: { select: { id: true, title: true } },
        messages: { orderBy: { createdAt: "asc" } },
      },
      orderBy: { updatedAt: "desc" },
    });
    return rows.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      studyNotes: t.studyNotes,
      assignedToId: t.assigneeId,
      assignedToName: t.assignee?.fullName ?? null,
      assignedBy: t.createdBy?.fullName ?? null,
      audience: t.audience,
      status: t.status,
      dueAt: t.dueAt?.toISOString() ?? null,
      timerMinutes: t.timerMinutes,
      spentMinutes: t.spentMinutes,
      courseId: t.courseId,
      courseTitle: t.course?.title ?? null,
      submissionText: t.submissionText,
      submissionFileName: t.submissionFileName,
      submittedAt: t.submittedAt?.toISOString() ?? null,
      reviewerId: t.reviewerId,
      reviewedAt: t.reviewedAt?.toISOString() ?? null,
      feedback: t.feedback,
      reviewStatus: t.reviewStatus,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      chat: t.messages.map((m) => ({
        id: m.id,
        senderName: m.senderName,
        senderRole: m.senderRole,
        text: m.text,
        sentAt: m.createdAt.toISOString(),
      })),
    }));
  }

  async createTask(
    data: {
      title: string;
      description?: string;
      studyNotes?: string;
      audience?: AccountType;
      assigneeId?: string;
      createdById?: string;
      dueAt?: string;
      timerMinutes?: number;
      courseId?: string;
    },
    actor?: { teacherId: string; accountType: string },
  ) {
    // Production guard: STAFF cannot assign outside their instructed course.
    if (actor && data.assigneeId) {
      if (!data.courseId) {
        throw new ForbiddenException(
          "courseId required when assigning to a student",
        );
      }
      const course = await this.prisma.course.findUnique({
        where: { id: data.courseId },
        select: { id: true, instructorId: true },
      });
      if (!course) throw new NotFoundException("Course not found");
      const own = canAssignOnCourse({
        accountType: actor.accountType,
        teacherId: actor.teacherId,
        instructorId: course.instructorId,
      });
      if (!own.ok) throw new ForbiddenException(own.reason);

      const enrollments = await this.prisma.enrollment.findMany({
        where: { courseId: data.courseId },
        select: { userId: true },
      });
      const enroll = canAssignToStudent({
        assigneeId: data.assigneeId,
        courseId: data.courseId,
        enrolledIds: enrollments.map((e) => e.userId),
      });
      if (!enroll.ok) throw new ForbiddenException(enroll.reason);
    }

    const t = await this.prisma.task.create({
      data: {
        title: data.title,
        description: data.description,
        studyNotes: data.studyNotes,
        audience: data.audience ?? AccountType.STUDENT,
        assigneeId: data.assigneeId,
        createdById: data.createdById,
        courseId: data.courseId,
        dueAt: data.dueAt ? new Date(data.dueAt) : undefined,
        timerMinutes: data.timerMinutes ?? 0,
        status: TaskStatus.ASSIGNED,
      },
    });
    if (data.assigneeId) {
      await this.notifications.notifyUser({
        userId: data.assigneeId,
        title: "New assignment",
        body: data.title,
        type: NotificationType.TASK,
        data: { taskId: t.id },
      });
    }
    return (await this.listTasks()).find((x) => x.id === t.id);
  }

  /**
   * Assign the same task to many students (whole course/batch or selected IDs).
   * Teachers may only target students enrolled in courses they instruct.
   */
  async assignToStudents(
    teacherId: string,
    accountType: string,
    data: {
      title: string;
      description?: string;
      studyNotes?: string;
      courseId: string;
      assigneeIds?: string[];
      dueAt?: string;
      timerMinutes?: number;
    },
  ) {
    const course = await this.prisma.course.findUnique({
      where: { id: data.courseId },
      select: { id: true, title: true, instructorId: true },
    });
    if (!course) throw new NotFoundException("Course not found");
    const own = canAssignOnCourse({
      accountType,
      teacherId,
      instructorId: course.instructorId,
    });
    if (!own.ok) throw new ForbiddenException(own.reason);

    const enrollments = await this.prisma.enrollment.findMany({
      where: { courseId: data.courseId },
      select: { userId: true },
    });
    const enrolledIds = new Set(enrollments.map((e) => e.userId));
    let targets =
      data.assigneeIds && data.assigneeIds.length > 0
        ? data.assigneeIds.filter((id) => enrolledIds.has(id))
        : [...enrolledIds];

    if (targets.length === 0) {
      throw new NotFoundException("No students to assign");
    }

    const created = [];
    for (const assigneeId of targets) {
      const row = await this.createTask(
        {
          title: data.title,
          description: data.description,
          studyNotes: data.studyNotes,
          audience: AccountType.STUDENT,
          assigneeId,
          createdById: teacherId,
          courseId: data.courseId,
          dueAt: data.dueAt,
          timerMinutes: data.timerMinutes,
        },
        // Already validated course ownership above — skip nested re-check noise
        undefined,
      );
      if (row) created.push(row);
    }
    return { courseId: data.courseId, assigned: created.length, tasks: created };
  }

  /** Tasks created by this teacher (to track student completion). */
  async listAssignedBy(teacherId: string, accountType: string) {
    if (accountType === "SUPER_ADMIN") {
      return this.listTasks({ audience: AccountType.STUDENT });
    }
    const rows = await this.prisma.task.findMany({
      where: { createdById: teacherId },
      include: {
        assignee: true,
        createdBy: true,
        course: { select: { id: true, title: true } },
        messages: { orderBy: { createdAt: "asc" } },
      },
      orderBy: { updatedAt: "desc" },
    });
    return rows.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      studyNotes: t.studyNotes,
      assignedToId: t.assigneeId,
      assignedToName: t.assignee?.fullName ?? null,
      assignedBy: t.createdBy?.fullName ?? null,
      audience: t.audience,
      status: t.status,
      dueAt: t.dueAt?.toISOString() ?? null,
      timerMinutes: t.timerMinutes,
      spentMinutes: t.spentMinutes,
      courseId: t.courseId,
      courseTitle: t.course?.title ?? null,
      submissionText: t.submissionText,
      submissionFileName: t.submissionFileName,
      submittedAt: t.submittedAt?.toISOString() ?? null,
      reviewerId: t.reviewerId,
      reviewedAt: t.reviewedAt?.toISOString() ?? null,
      feedback: t.feedback,
      reviewStatus: t.reviewStatus,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      chat: t.messages.map((m) => ({
        id: m.id,
        senderName: m.senderName,
        senderRole: m.senderRole,
        text: m.text,
        sentAt: m.createdAt.toISOString(),
      })),
    }));
  }

  /** Student submits an assignment (text response + optional file). */
  async submitAssignment(
    taskId: string,
    userId: string,
    data: { submissionText?: string; submissionFileData?: string; submissionFileName?: string },
  ) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException("Assignment not found");
    if (task.assigneeId !== userId) {
      throw new ForbiddenException("This assignment is not assigned to you");
    }

    await this.prisma.task.update({
      where: { id: taskId },
      data: {
        submissionText: data.submissionText ?? null,
        submissionFileData: data.submissionFileData ?? null,
        submissionFileName: data.submissionFileName ?? null,
        submittedAt: new Date(),
        status: TaskStatus.SUBMITTED,
      },
    });

    // Notify the creator (teacher/admin)
    if (task.createdById) {
      await this.notifications.notifyUser({
        userId: task.createdById,
        title: "Assignment submitted",
        body: `${task.title} has been submitted`,
        type: NotificationType.TASK,
        data: { taskId, event: "submitted" },
      });
    }

    return (await this.listTasks()).find((x) => x.id === taskId);
  }

  /** Teacher/admin reviews a submission — approve, reject, or request revision. */
  async reviewAssignment(
    taskId: string,
    reviewerId: string,
    data: { reviewStatus: string; feedback?: string },
  ) {
    const task = await this.prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new NotFoundException("Assignment not found");

    const statusMap: Record<string, TaskStatus> = {
      APPROVED: TaskStatus.DONE,
      REJECTED: TaskStatus.ASSIGNED,
      REVISION_REQUESTED: TaskStatus.ASSIGNED,
      REVIEWED: TaskStatus.REVIEWED,
    };
    const newStatus = statusMap[data.reviewStatus] ?? TaskStatus.REVIEWED;

    await this.prisma.task.update({
      where: { id: taskId },
      data: {
        reviewStatus: data.reviewStatus,
        feedback: data.feedback ?? null,
        reviewedAt: new Date(),
        reviewerId,
        status: newStatus,
      },
    });

    // Notify the student
    if (task.assigneeId) {
      const titleMap: Record<string, string> = {
        APPROVED: "Assignment approved",
        REJECTED: "Assignment rejected",
        REVISION_REQUESTED: "Revision requested",
        REVIEWED: "Assignment reviewed",
      };
      await this.notifications.notifyUser({
        userId: task.assigneeId,
        title: titleMap[data.reviewStatus] ?? "Assignment reviewed",
        body: data.feedback
          ? `${task.title}: ${data.feedback}`
          : task.title,
        type: NotificationType.TASK,
        data: { taskId, event: "reviewed", reviewStatus: data.reviewStatus },
      });
    }

    return (await this.listTasks()).find((x) => x.id === taskId);
  }

  /** Get tasks for a specific student (admin view). */
  async tasksForStudent(studentId: string) {
    return this.listTasks({ assigneeId: studentId });
  }

  /**
   * Task-thread chat: student ↔ assigning teacher (admin can also post).
   * Messages are stored on the task and the other party is notified.
   */
  async addMessage(
    taskId: string,
    actor: { actorId: string; accountType: string; fullName?: string },
    text: string,
  ) {
    const trimmed = text.trim();
    if (!trimmed) throw new NotFoundException("Message text required");

    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      include: { assignee: true, createdBy: true },
    });
    if (!task) throw new NotFoundException("Task not found");

    const isAdmin = actor.accountType === "SUPER_ADMIN";
    const isAssignee = task.assigneeId === actor.actorId;
    const isCreator = task.createdById === actor.actorId;
    if (!isAdmin && !isAssignee && !isCreator) {
      throw new ForbiddenException("Not allowed to chat on this task");
    }

    const sender = await this.prisma.user.findUnique({
      where: { id: actor.actorId },
      select: { fullName: true, accountType: true },
    });
    const senderRole =
      isAdmin || actor.accountType === "STAFF" || isCreator ? "ADMIN" : "USER";
    const senderName =
      actor.fullName?.trim() ||
      sender?.fullName ||
      (senderRole === "ADMIN" ? "Teacher" : "Student");

    const msg = await this.prisma.taskMessage.create({
      data: {
        taskId,
        senderId: actor.actorId,
        senderName,
        senderRole,
        text: trimmed,
      },
    });

    // Notify the other party (teacher ↔ student) with a clean chat-style alert.
    const notifyIds = new Set<string>();
    if (isAssignee && task.createdById) notifyIds.add(task.createdById);
    if ((isCreator || isAdmin) && task.assigneeId) notifyIds.add(task.assigneeId);
    const preview =
      trimmed.length > 100 ? `${trimmed.slice(0, 97)}…` : trimmed;
    for (const userId of notifyIds) {
      if (userId === actor.actorId) continue;
      await this.notifications.notifyUser({
        userId,
        title: senderName,
        body: `${task.title} · ${preview}`,
        type: NotificationType.TASK,
        data: {
          taskId,
          event: "chat",
          senderName,
          senderRole,
        },
      });
    }

    return {
      id: msg.id,
      senderName: msg.senderName,
      senderRole: msg.senderRole,
      text: msg.text,
      sentAt: msg.createdAt.toISOString(),
    };
  }

  async updateTask(
    id: string,
    data: Partial<{
      status: TaskStatus;
      spentMinutes: number;
      title: string;
      description: string;
      studyNotes: string;
      dueAt: string | null;
    }>,
    actor?: { actorId: string; accountType: string },
  ) {
    const task = await this.prisma.task.findUnique({ where: { id } });
    if (!task) throw new NotFoundException("Task not found");

    const isAdmin = actor?.accountType === "SUPER_ADMIN";
    const isCreator = actor && task.createdById === actor.actorId;
    const isAssignee = actor && task.assigneeId === actor.actorId;
    // Assignees may only patch status/spentMinutes (timer/complete).
    const contentEdit =
      data.title !== undefined ||
      data.description !== undefined ||
      data.studyNotes !== undefined ||
      data.dueAt !== undefined;
    if (actor && contentEdit && !isAdmin && !isCreator) {
      throw new ForbiddenException("Only the teacher who assigned this can edit it");
    }
    if (actor && !isAdmin && !isCreator && !isAssignee) {
      throw new ForbiddenException("Not allowed to update this task");
    }

    const patch: Record<string, unknown> = {};
    if (data.status !== undefined) patch.status = data.status;
    if (data.spentMinutes !== undefined) patch.spentMinutes = data.spentMinutes;
    if (isAdmin || isCreator || !actor) {
      if (data.title !== undefined) patch.title = data.title.trim();
      if (data.description !== undefined) patch.description = data.description;
      if (data.studyNotes !== undefined) patch.studyNotes = data.studyNotes;
      if (data.dueAt !== undefined) {
        patch.dueAt = data.dueAt ? new Date(data.dueAt) : null;
      }
    }

    await this.prisma.task.update({ where: { id }, data: patch });

    if ((isAdmin || isCreator) && contentEdit && task.assigneeId) {
      await this.notifications.notifyUser({
        userId: task.assigneeId,
        title: "Assignment updated",
        body: data.title?.trim() || task.title,
        type: NotificationType.TASK,
        data: { taskId: id, event: "updated" },
      });
    }

    const list = await this.listTasks();
    const row = list.find((x) => x.id === id);
    if (!row) throw new NotFoundException("Task not found");
    return row;
  }

  async deleteTask(
    id: string,
    actor: { actorId: string; accountType: string },
  ) {
    const task = await this.prisma.task.findUnique({ where: { id } });
    if (!task) throw new NotFoundException("Task not found");

    const isAdmin = actor.accountType === "SUPER_ADMIN";
    if (!isAdmin && task.createdById !== actor.actorId) {
      throw new ForbiddenException("Only the teacher who assigned this can delete it");
    }

    if (task.assigneeId) {
      await this.notifications.notifyUser({
        userId: task.assigneeId,
        title: "Assignment removed",
        body: `"${task.title}" was deleted by your teacher`,
        type: NotificationType.TASK,
        data: { taskId: id, event: "deleted" },
      });
    }

    await this.prisma.task.delete({ where: { id } });
    return { ok: true, id };
  }

  async listProjects(internId?: string) {
    const rows = await this.prisma.project.findMany({
      where: internId ? { internId } : undefined,
      include: { intern: true, createdBy: true },
      orderBy: { updatedAt: "desc" },
    });
    return rows.map((p) => ({
      id: p.id,
      title: p.title,
      description: p.description,
      internId: p.internId,
      internName: p.intern.fullName,
      assignedBy: p.createdBy?.fullName ?? null,
      status: p.status,
      deadline: p.deadline?.toISOString().slice(0, 10) ?? null,
      startDate: p.createdAt.toISOString().slice(0, 10),
      techStack: p.techStack,
      repoUrl: p.repoUrl,
      progressPercent: p.progressPercent,
      updatedAt: p.updatedAt.toISOString(),
      createdAt: p.createdAt.toISOString(),
    }));
  }

  async createProject(data: {
    title: string;
    description?: string;
    internId: string;
    createdById?: string;
    deadline?: string;
    techStack?: string;
    repoUrl?: string;
  }) {
    const title = data.title?.trim();
    if (!title) throw new BadRequestException("Project title is required");
    if (!data.internId) throw new BadRequestException("Select an intern");

    const intern = await this.prisma.user.findUnique({
      where: { id: data.internId },
      select: { id: true, accountType: true },
    });
    if (!intern) throw new NotFoundException("Intern not found");
    if (intern.accountType !== AccountType.INTERN) {
      throw new BadRequestException("Selected user is not an intern");
    }

    const created = await this.prisma.project.create({
      data: {
        title,
        description: data.description?.trim() || undefined,
        internId: data.internId,
        createdById: data.createdById,
        deadline: data.deadline ? new Date(data.deadline) : undefined,
        techStack: data.techStack?.trim() || undefined,
        repoUrl: data.repoUrl?.trim() || undefined,
        status: TaskStatus.ASSIGNED,
      },
    });

    await this.notifications.notifyUser({
      userId: data.internId,
      title: "New project assigned",
      body: title,
      type: NotificationType.GENERAL,
      data: { event: "project_assigned", projectId: created.id },
    });

    return this.listProjects(data.internId);
  }

  async updateProject(
    id: string,
    data: Partial<{
      status: TaskStatus;
      progressPercent: number;
      title: string;
      description: string;
    }>,
    actor?: { userId: string; accountType: string },
  ) {
    const existing = await this.prisma.project.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Project not found");

    // Interns may only update their own project; staff/admin may update any.
    if (
      actor &&
      actor.accountType !== "SUPER_ADMIN" &&
      actor.accountType !== "STAFF" &&
      existing.internId !== actor.userId
    ) {
      throw new ForbiddenException("You can only update your own projects");
    }

    const patch: {
      status?: TaskStatus;
      progressPercent?: number;
      title?: string;
      description?: string;
    } = {};
    if (data.status !== undefined) {
      if (!Object.values(TaskStatus).includes(data.status)) {
        throw new BadRequestException("Invalid project status");
      }
      patch.status = data.status;
    }
    if (data.progressPercent !== undefined) {
      const pct = Number(data.progressPercent);
      if (!Number.isFinite(pct)) {
        throw new BadRequestException(
          "Progress must be a number between 0 and 100",
        );
      }
      patch.progressPercent = Math.min(100, Math.max(0, Math.round(pct)));
    }
    if (data.title !== undefined) patch.title = data.title.trim();
    if (data.description !== undefined) patch.description = data.description;

    const updated = await this.prisma.project.update({
      where: { id },
      data: patch,
    });

    // Intern progress updates go back to the mentor/admin who assigned it.
    if (
      actor?.accountType === "INTERN" &&
      existing.createdById &&
      existing.createdById !== actor.userId
    ) {
      await this.notifications.notifyUser({
        userId: existing.createdById,
        title: "Project updated",
        body: `${updated.title} — ${updated.status} (${updated.progressPercent}%)`,
        type: NotificationType.GENERAL,
        data: { event: "project_updated", projectId: updated.id },
      });
    }

    const list = await this.listProjects(
      actor?.accountType === "SUPER_ADMIN" || actor?.accountType === "STAFF"
        ? undefined
        : actor?.userId,
    );
    const row = list.find((x) => x.id === id);
    if (!row) throw new NotFoundException("Project not found");
    return row;
  }
}
