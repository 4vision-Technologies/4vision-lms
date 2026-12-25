import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { NotificationType, Prisma } from "@prisma/client";
import { NotificationsService } from "../notifications/notifications.service";
import { PrismaService } from "../prisma/prisma.service";
import { RealtimeGateway } from "../realtime/realtime.gateway";

type OutlineTopicInput = {
  id?: string;
  title: string;
  minutes?: number;
  order?: number;
};

type OutlineSectionInput = {
  id?: string;
  title: string;
  order?: number;
  topics?: OutlineTopicInput[];
};

type CourseWriteInput = {
  title?: string;
  category?: string;
  description?: string | null;
  thumbnailUrl?: string | null;
  durationMonths?: number;
  monthlyFee?: number;
  totalFee?: number;
  installmentFee?: number;
  installmentCount?: number;
  published?: boolean;
  allowEnrollmentRequests?: boolean;
  instructorId?: string | null;
  batchLabel?: string | null;
  startMonth?: string | null;
  outline?: OutlineSectionInput[];
};

export type EnrollmentStatusLabel =
  | "NOT_ENROLLED"
  | "REQUEST_PENDING"
  | "APPROVED"
  | "REJECTED"
  | "ENROLLED";

export type CourseActor = {
  sub: string;
  accountType: string;
};

@Injectable()
export class CoursesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway
  ) {}

  private progressFor(
    topics: { id: string }[],
    completedIds: Set<string>
  ): { done: number; total: number; percent: number } {
    const total = topics.length;
    const done = topics.filter((t) => completedIds.has(t.id)).length;
    return {
      done,
      total,
      percent: total === 0 ? 0 : Math.round((done / total) * 100),
    };
  }

  private mapCourse(
    c: {
      id: string;
      title: string;
      category: string;
      description: string | null;
      thumbnailUrl: string | null;
      durationMonths: number;
      monthlyFee: number;
      totalFee: number;
      installmentFee: number;
      installmentCount: number;
      published: boolean;
      allowEnrollmentRequests?: boolean;
      instructorId?: string | null;
      startMonth: string | null;
      rating: number;
      batchLabel: string | null;
      batch?: { code: string; name: string } | null;
      sections: {
        id: string;
        title: string;
        sortOrder: number;
        topics: {
          id: string;
          title: string;
          minutes: number;
          sortOrder: number;
        }[];
      }[];
      enrollments?:
        | {
            paidAmount: number;
            feeStatus: string;
            status?: string;
            startDate?: Date | null;
            enrolledAt?: Date;
            teacherId?: string | null;
            teacher?: { id: string; fullName: string } | null;
          }[]
        | false;
      enrollmentRequests?: { status: string }[] | false;
      instructor?: {
        id: string;
        fullName: string;
        experience?: string | null;
        bio?: string | null;
        designation?: string | null;
      } | null;
      _count: { enrollments: number };
    },
    completedIds: Set<string>,
    opts?: {
      studentFees?: {
        monthlyFee: number | null;
        totalCourseFee: number | null;
        paymentType: string | null;
        installment1Amount: number | null;
        installment2Amount: number | null;
        courseDurationMonths: number | null;
        batchCode: string | null;
      } | null;
      paidFromFees?: number | null;
      /** Admin/staff editors need outline even when not enrolled. */
      includeOutline?: boolean;
    }
  ) {
    const topics = c.sections.flatMap((s) => s.topics);
    const enrollment = Array.isArray(c.enrollments) ? c.enrollments[0] : null;
    const request = Array.isArray(c.enrollmentRequests)
      ? c.enrollmentRequests[0]
      : null;
    const progress = this.progressFor(topics, completedIds);
    const enrollmentStatus = this.resolveEnrollmentStatus(
      Boolean(enrollment),
      request?.status
    );

    const student = opts?.studentFees;
    const enrolled = Boolean(enrollment);
    // Enrolled students see their admin-configured plan when present.
    const monthlyFee =
      enrolled && student?.monthlyFee != null ? student.monthlyFee : c.monthlyFee;
    const rawTotalFee =
      enrolled && student?.totalCourseFee != null
        ? student.totalCourseFee
        : c.totalFee;
    const totalFee =
      rawTotalFee > 0
        ? rawTotalFee
        : Math.max(0, monthlyFee) * Math.max(1, c.durationMonths || 1);
    let installmentCount = Math.max(
      1,
      c.installmentCount || c.durationMonths || 1
    );
    const rawInstallmentFee = c.installmentFee;
    let installmentFee =
      rawInstallmentFee > 0
        ? rawInstallmentFee
        : totalFee > 0
          ? Math.round(totalFee / installmentCount)
          : 0;
    let paymentType: string | null = null;
    if (enrolled && student) {
      paymentType = student.paymentType;
      if (student.paymentType === "TWO_INSTALLMENTS") {
        installmentCount = 2;
        const a = student.installment1Amount ?? 0;
        const b = student.installment2Amount ?? 0;
        installmentFee = a || b || Math.round(totalFee / 2);
      } else if (student.paymentType === "MONTHLY") {
        installmentCount = Math.max(
          1,
          student.courseDurationMonths ?? c.durationMonths ?? installmentCount
        );
        installmentFee = monthlyFee || installmentFee;
      }
    }
    installmentCount = Math.max(1, installmentCount);

    const paidAmount = Math.max(
      enrollment?.paidAmount ?? 0,
      opts?.paidFromFees ?? 0
    );
    const remainingBalance = Math.max(0, totalFee - paidAmount);
    let feeStatus = enrollment?.feeStatus ?? null;
    if (enrolled) {
      if (paidAmount <= 0) feeStatus = feeStatus || "DUE";
      else if (totalFee > 0 && paidAmount >= totalFee) feeStatus = "PAID";
      else if (paidAmount > 0) feeStatus = "PARTIAL";
    }

    const batch =
      (enrolled ? student?.batchCode : null) ||
      c.batch?.code ||
      c.batchLabel ||
      null;

    return {
      id: c.id,
      title: c.title,
      category: c.category,
      description: c.description,
      thumbnailUrl: c.thumbnailUrl,
      durationMonths: c.durationMonths,
      monthlyFee,
      totalFee,
      installmentFee,
      installmentCount,
      paymentType,
      remainingBalance,
      installment1Amount: student?.installment1Amount ?? null,
      installment2Amount: student?.installment2Amount ?? null,
      published: c.published,
      allowEnrollmentRequests: Boolean(c.allowEnrollmentRequests),
      instructorId: c.instructorId ?? null,
      instructorName: c.instructor?.fullName ?? null,
      instructorExperience:
        c.instructor?.experience || c.instructor?.designation || null,
      instructorBio: c.instructor?.bio ?? null,
      startMonth: c.startMonth,
      rating: c.rating,
      batch,
      enrolledCount: c._count.enrollments,
      enrolled,
      enrollmentStatus,
      enrollmentState: enrollment?.status ?? null,
      enrolledAt: enrollment?.enrolledAt
        ? enrollment.enrolledAt.toISOString().slice(0, 10)
        : null,
      startDate: enrollment?.startDate
        ? enrollment.startDate.toISOString().slice(0, 10)
        : null,
      assignedTeacherId: enrollment?.teacher?.id ?? c.instructorId ?? null,
      assignedTeacherName:
        enrollment?.teacher?.fullName ?? c.instructor?.fullName ?? null,
      requestStatus: request?.status ?? null,
      paidAmount,
      feeStatus,
      progressPercent: progress.percent,
      outline:
        enrollment || opts?.includeOutline
          ? c.sections.map((s) => ({
              id: s.id,
              title: s.title,
              order: s.sortOrder,
              topics: s.topics
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map((t) => ({
                  id: t.id,
                  title: t.title,
                  minutes: t.minutes,
                  order: t.sortOrder,
                  completed: completedIds.has(t.id),
                })),
            }))
          : [],
      topicsTotal: topics.length,
      topicsDone: enrollment
        ? topics.filter((t) => completedIds.has(t.id)).length
        : 0,
    };
  }

  private resolveEnrollmentStatus(
    enrolled: boolean,
    requestStatus?: string | null
  ): EnrollmentStatusLabel {
    if (enrolled) return "ENROLLED";
    if (requestStatus === "PENDING") return "REQUEST_PENDING";
    if (requestStatus === "APPROVED") return "APPROVED";
    if (requestStatus === "REJECTED") return "REJECTED";
    return "NOT_ENROLLED";
  }

  async list(
    userId?: string,
    publishedOnly = true,
    opts?: { includeOutline?: boolean }
  ) {
    const includeOutline = Boolean(opts?.includeOutline);
    const [courses, student, feePaidRows] = await Promise.all([
      this.prisma.course.findMany({
        where: publishedOnly ? { published: true } : undefined,
        include: {
          sections: {
            include: { topics: true },
            orderBy: { sortOrder: "asc" },
          },
          enrollments: userId
            ? {
                where: { userId },
                include: {
                  teacher: { select: { id: true, fullName: true } },
                },
              }
            : false,
          enrollmentRequests: userId ? { where: { userId } } : false,
          batch: { select: { code: true, name: true } },
          instructor: {
            select: {
              id: true,
              fullName: true,
              experience: true,
              bio: true,
              designation: true,
            },
          },
          _count: { select: { enrollments: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      userId
        ? this.prisma.user.findUnique({
            where: { id: userId },
            select: {
              monthlyFee: true,
              totalCourseFee: true,
              paymentType: true,
              installment1Amount: true,
              installment2Amount: true,
              courseDurationMonths: true,
              batch: { select: { code: true } },
            },
          })
        : Promise.resolve(null),
      userId
        ? this.prisma.feeCase.groupBy({
            by: ["courseId"],
            where: { studentId: userId, courseId: { not: null } },
            _sum: { amountPaid: true },
          })
        : Promise.resolve([]),
    ]);

    let completedIds = new Set<string>();
    if (userId) {
      const progress = await this.prisma.topicProgress.findMany({
        where: { userId, completed: true },
        select: { topicId: true },
      });
      completedIds = new Set(progress.map((p) => p.topicId));
    }

    const paidByCourse = new Map<string, number>();
    for (const row of feePaidRows) {
      if (row.courseId) {
        paidByCourse.set(row.courseId, row._sum.amountPaid ?? 0);
      }
    }

    const studentFees = student
      ? {
          monthlyFee: student.monthlyFee,
          totalCourseFee: student.totalCourseFee,
          paymentType: student.paymentType,
          installment1Amount: student.installment1Amount,
          installment2Amount: student.installment2Amount,
          courseDurationMonths: student.courseDurationMonths,
          batchCode: student.batch?.code ?? null,
        }
      : null;

    return courses.map((c) =>
      this.mapCourse(c, completedIds, {
        studentFees,
        paidFromFees: paidByCourse.get(c.id) ?? 0,
        includeOutline,
      })
    );
  }

  async get(
    id: string,
    userId?: string,
    opts?: { includeOutline?: boolean }
  ) {
    const list = await this.list(userId, false, opts);
    const course = list.find((c) => c.id === id);
    if (!course) throw new NotFoundException("Course not found");
    return course;
  }

  /**
   * Student self-service: submit an enrollment REQUEST (never auto-enrolls).
   * Backend enforces allowEnrollmentRequests; direct Enrollment rows are
   * created only by admin approve or admin user courseIds sync.
   */
  async enroll(userId: string, courseId: string, note?: string) {
    return this.requestEnrollment(userId, courseId, note);
  }

  async requestEnrollment(userId: string, courseId: string, note?: string) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
    });
    if (!course || !course.published) {
      throw new NotFoundException("Course not found");
    }
    const requester = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { accountType: true, fullName: true },
    });
    if (requester && requester.accountType !== "STUDENT") {
      throw new ForbiddenException(
        "Only student accounts can request course enrollment"
      );
    }

    const existingEnrollment = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
    if (existingEnrollment) {
      return {
        status: "ENROLLED" as EnrollmentStatusLabel,
        message: "Already enrolled in this course.",
        enrollment: existingEnrollment,
      };
    }

    if (!course.allowEnrollmentRequests) {
      throw new ForbiddenException(
        "Direct enrollment is unavailable for this course. Please contact the admin via chat to request enrollment."
      );
    }

    const existing = await this.prisma.enrollmentRequest.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
    if (existing?.status === "PENDING") {
      return {
        status: "REQUEST_PENDING" as EnrollmentStatusLabel,
        message: "Your enrollment request is already pending admin review.",
        request: existing,
      };
    }

    const request = await this.prisma.enrollmentRequest.upsert({
      where: { userId_courseId: { userId, courseId } },
      update: {
        status: "PENDING",
        note: note?.trim() || null,
        adminNote: null,
        reviewedById: null,
        reviewedAt: null,
      },
      create: {
        userId,
        courseId,
        status: "PENDING",
        note: note?.trim() || null,
      },
    });

    this.realtime.emitToAdmins("enrollment:updated", {
      courseId,
      userId,
      action: "requested",
    });
    await this.notifications
      .notifyStaffAndAdmins({
        title: "New enrollment request",
        body: `${requester?.fullName ?? "A student"} requested enrollment in ${course.title}.`,
        type: NotificationType.GENERAL,
        data: { event: "enrollment_requested", courseId, studentId: userId },
      })
      .catch(() => undefined);

    return {
      status: "REQUEST_PENDING" as EnrollmentStatusLabel,
      message: "Enrollment request submitted. Waiting for admin approval.",
      request,
    };
  }

  async listEnrollmentRequests(courseId?: string, status?: string) {
    const where: Record<string, unknown> = {};
    if (courseId) where.courseId = courseId;
    if (status) where.status = status;
    const rows = await this.prisma.enrollmentRequest.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            track: true,
            accountType: true,
            status: true,
            batch: { select: { code: true, name: true } },
          },
        },
        course: {
          select: {
            id: true,
            title: true,
            category: true,
            batchLabel: true,
            allowEnrollmentRequests: true,
          },
        },
        reviewedBy: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => ({
      id: r.id,
      status: r.status,
      note: r.note,
      adminNote: r.adminNote,
      createdAt: r.createdAt.toISOString(),
      reviewedAt: r.reviewedAt?.toISOString() ?? null,
      student: {
        id: r.user.id,
        name: r.user.fullName,
        email: r.user.email,
        phone: r.user.phone,
        track: r.user.track,
        accountType: r.user.accountType,
        accountStatus: r.user.status,
        batch: r.user.batch?.code ?? null,
      },
      course: r.course,
      reviewedBy: r.reviewedBy
        ? { id: r.reviewedBy.id, name: r.reviewedBy.fullName }
        : null,
    }));
  }

  async reviewEnrollmentRequest(
    requestId: string,
    reviewerId: string,
    action: "APPROVE" | "REJECT",
    adminNote?: string
  ) {
    const request = await this.prisma.enrollmentRequest.findUnique({
      where: { id: requestId },
      include: {
        course: {
          include: { instructor: { select: { id: true, fullName: true } } },
        },
        user: {
          select: {
            id: true,
            fullName: true,
            accountType: true,
            monthlyFee: true,
            feeDueDay: true,
            feeStartDate: true,
          },
        },
      },
    });
    if (!request) throw new NotFoundException("Enrollment request not found");
    if (request.status !== "PENDING") {
      throw new BadRequestException(
        `Request is already ${request.status.toLowerCase()}`
      );
    }
    if (request.user.accountType !== "STUDENT") {
      throw new BadRequestException(
        "Only student accounts can be enrolled in courses"
      );
    }

    if (action === "REJECT") {
      const updated = await this.prisma.enrollmentRequest.update({
        where: { id: requestId },
        data: {
          status: "REJECTED",
          adminNote: adminNote?.trim() || null,
          reviewedById: reviewerId,
          reviewedAt: new Date(),
        },
      });
      const note = adminNote?.trim();
      await this.notifications
        .notifyUser({
          userId: request.userId,
          title: "Enrollment request declined",
          body: `Your request for ${request.course.title} was not approved.${note ? ` Note: ${note}` : ""}`,
          type: NotificationType.GENERAL,
          data: {
            event: "enrollment_rejected",
            courseId: request.courseId,
            requestId,
          },
        })
        .catch(() => undefined);
      this.realtime.emitToUser(request.userId, "enrollment:updated", {
        event: "enrollment_rejected",
        courseId: request.courseId,
        requestId,
      });
      this.realtime.emitToAdmins("enrollment:updated", {
        courseId: request.courseId,
        userId: request.userId,
        action: "rejected",
      });
      return {
        status: "REJECTED" as EnrollmentStatusLabel,
        request: updated,
      };
    }

    const [enrollment, updated] = await this.prisma.$transaction([
      this.prisma.enrollment.upsert({
        where: {
          userId_courseId: {
            userId: request.userId,
            courseId: request.courseId,
          },
        },
        update: {},
        create: { userId: request.userId, courseId: request.courseId },
      }),
      this.prisma.enrollmentRequest.update({
        where: { id: requestId },
        data: {
          status: "APPROVED",
          adminNote: adminNote?.trim() || null,
          reviewedById: reviewerId,
          reviewedAt: new Date(),
        },
      }),
    ]);

    // Seed the first fee case so the student sees a due fee immediately.
    const amount = request.user.monthlyFee ?? request.course.monthlyFee;
    if (amount && amount > 0) {
      const now = new Date();
      const monthLabel = now.toLocaleString("en-US", {
        month: "short",
        year: "numeric",
      });
      const existingFee = await this.prisma.feeCase.findFirst({
        where: {
          studentId: request.userId,
          courseId: request.courseId,
          month: monthLabel,
        },
        select: { id: true },
      });
      if (!existingFee) {
        const dueDay = request.user.feeDueDay ?? 5;
        await this.prisma.feeCase.create({
          data: {
            studentId: request.userId,
            courseId: request.courseId,
            courseTitle: request.course.title,
            month: monthLabel,
            amount,
            status: "DUE",
            dueDate: new Date(now.getFullYear(), now.getMonth(), dueDay),
            monthlyFee: amount,
            dueDay,
            billingStart: request.user.feeStartDate ?? now,
          },
        });
      }
    }

    const teacherName = request.course.instructor?.fullName;
    await this.notifications
      .notifyUser({
        userId: request.userId,
        title: "Enrollment approved",
        body: `You are now enrolled in ${request.course.title}.${teacherName ? ` Your teacher is ${teacherName}.` : ""}`,
        type: NotificationType.GENERAL,
        data: {
          event: "enrollment_approved",
          courseId: request.courseId,
          requestId,
        },
      })
      .catch(() => undefined);
    this.realtime.emitToUser(request.userId, "enrollment:updated", {
      event: "enrollment_approved",
      courseId: request.courseId,
      requestId,
    });
    this.realtime.emitToUser(request.userId, "course_updated", {
      event: "enrollment_approved",
      courseId: request.courseId,
    });
    this.realtime.emitToUser(request.userId, "fees:updated", {
      studentId: request.userId,
      courseId: request.courseId,
    });
    this.realtime.emitToAdmins("enrollment:updated", {
      courseId: request.courseId,
      userId: request.userId,
      action: "approved",
    });
    this.realtime.emitToAdmins("fees:updated", {
      studentId: request.userId,
      courseId: request.courseId,
    });
    if (request.course.instructorId) {
      this.realtime.emitToUser(request.course.instructorId, "teaching:updated", {
        event: "student_enrolled",
        studentId: request.userId,
        courseId: request.courseId,
      });
      await this.notifications
        .notifyUser({
          userId: request.course.instructorId,
          title: "New student enrolled",
          body: `${request.user.fullName} enrolled in ${request.course.title}.`,
          type: NotificationType.GENERAL,
          data: {
            event: "student_enrolled",
            studentId: request.userId,
            courseId: request.courseId,
          },
        })
        .catch(() => undefined);
    }

    return {
      status: "ENROLLED" as EnrollmentStatusLabel,
      enrollment,
      request: updated,
    };
  }

  async toggleTopic(userId: string, topicId: string, completed: boolean) {
    // Verify enrollment before allowing progress marking
    const topic = await this.prisma.courseTopic.findUnique({
      where: { id: topicId },
      include: { section: { select: { courseId: true } } },
    });
    if (!topic) throw new NotFoundException("Topic not found");

    const courseId = topic.section.courseId;
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });

    // SUPER_ADMIN and STAFF can mark progress on any course
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { accountType: true },
    });
    const isStaff = user?.accountType === "SUPER_ADMIN" || user?.accountType === "STAFF";

    if (!enrollment && !isStaff) {
      throw new ForbiddenException(
        "You must be enrolled in this course to mark progress.",
      );
    }

    return this.prisma.topicProgress.upsert({
      where: { userId_topicId: { userId, topicId } },
      update: {
        completed,
        completedAt: completed ? new Date() : null,
      },
      create: {
        userId,
        topicId,
        completed,
        completedAt: completed ? new Date() : null,
      },
    });
  }

  /** Dynamic course categories from the database. */
  async categories() {
    return this.prisma.courseCategory.findMany({
      where: { active: true },
      orderBy: { sortOrder: "asc" },
    });
  }

  /**
   * Get course content with enrollment-based access control.
   * - Enrolled users (or staff) get the full outline with topics.
   * - Non-enrolled users get only public info (title, thumbnail, description,
   *   duration, fees, enrollment status) — NO outline/topics/lessons.
   */
  async getContent(id: string, userId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id },
      include: {
        sections: {
          include: { topics: true },
          orderBy: { sortOrder: "asc" },
        },
        enrollments: { where: { userId } },
        _count: { select: { enrollments: true } },
      },
    });

    if (!course) throw new NotFoundException("Course not found");
    if (!course.published) {
      // Only staff can see unpublished courses
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { accountType: true },
      });
      if (user?.accountType !== "SUPER_ADMIN" && user?.accountType !== "STAFF") {
        throw new NotFoundException("Course not found");
      }
    }

    const enrollment = course.enrollments[0] ?? null;
    const isEnrolled = Boolean(enrollment);

    const [user, request] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { accountType: true },
      }),
      this.prisma.enrollmentRequest.findUnique({
        where: { userId_courseId: { userId, courseId: id } },
      }),
    ]);
    const isStaff = user?.accountType === "SUPER_ADMIN" || user?.accountType === "STAFF";
    const enrollmentStatus = this.resolveEnrollmentStatus(
      isEnrolled,
      request?.status
    );

    // Public fields always returned
    const publicInfo = {
      id: course.id,
      title: course.title,
      category: course.category,
      description: course.description,
      thumbnailUrl: course.thumbnailUrl,
      durationMonths: course.durationMonths,
      monthlyFee: course.monthlyFee,
      totalFee: course.totalFee,
      installmentFee: course.installmentFee,
      installmentCount: course.installmentCount,
      published: course.published,
      allowEnrollmentRequests: course.allowEnrollmentRequests,
      startMonth: course.startMonth,
      rating: course.rating,
      batch: course.batchLabel,
      enrolledCount: course._count.enrollments,
      enrolled: isEnrolled,
      enrollmentStatus,
      requestStatus: request?.status ?? null,
      paidAmount: enrollment?.paidAmount ?? 0,
      feeStatus: enrollment?.feeStatus ?? null,
    };

    // Non-enrolled (non-staff) users get ONLY public info — no outline
    if (!isEnrolled && !isStaff) {
      const lockedMessage =
        enrollmentStatus === "REQUEST_PENDING"
          ? "Your enrollment request is pending admin approval."
          : enrollmentStatus === "REJECTED"
            ? "Your enrollment request was rejected. Contact admin via chat for help."
            : course.allowEnrollmentRequests
              ? "Request enrollment to access the full content. An admin must approve your request."
              : "Direct enrollment is unavailable. Contact the admin via chat to request enrollment.";
      return {
        ...publicInfo,
        progressPercent: 0,
        outline: [],
        locked: true,
        message: lockedMessage,
      };
    }

    // Enrolled or staff: return full content with progress
    const progress = await this.prisma.topicProgress.findMany({
      where: { userId, completed: true },
      select: { topicId: true },
    });
    const completedIds = new Set(progress.map((p) => p.topicId));

    const topics = course.sections.flatMap((s) => s.topics);
    const done = topics.filter((t) => completedIds.has(t.id)).length;
    const percent = topics.length === 0 ? 0 : Math.round((done / topics.length) * 100);

    return {
      ...publicInfo,
      progressPercent: percent,
      outline: course.sections.map((s) => ({
        id: s.id,
        title: s.title,
        order: s.sortOrder,
        topics: s.topics
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((t) => ({
            id: t.id,
            title: t.title,
            minutes: t.minutes,
            order: t.sortOrder,
            completed: completedIds.has(t.id),
          })),
      })),
      locked: false,
    };
  }

  /** Check enrollment + request status for a user/course pair. */
  async checkEnrollment(userId: string, courseId: string) {
    const [enrollment, request, course] = await Promise.all([
      this.prisma.enrollment.findUnique({
        where: { userId_courseId: { userId, courseId } },
      }),
      this.prisma.enrollmentRequest.findUnique({
        where: { userId_courseId: { userId, courseId } },
      }),
      this.prisma.course.findUnique({
        where: { id: courseId },
        select: { allowEnrollmentRequests: true },
      }),
    ]);
    const enrolled = Boolean(enrollment);
    return {
      enrolled,
      enrollmentStatus: this.resolveEnrollmentStatus(enrolled, request?.status),
      allowEnrollmentRequests: Boolean(course?.allowEnrollmentRequests),
      request: request
        ? {
            id: request.id,
            status: request.status,
            note: request.note,
            adminNote: request.adminNote,
            createdAt: request.createdAt.toISOString(),
          }
        : null,
      enrollment,
    };
  }

  private async replaceOutline(courseId: string, outline: OutlineSectionInput[]) {
    const existing = await this.prisma.courseSection.findMany({
      where: { courseId },
      include: { topics: true },
    });
    const keepSectionIds = new Set(
      outline.map((s) => s.id).filter((id): id is string => Boolean(id))
    );
    const removeSections = existing.filter((s) => !keepSectionIds.has(s.id));
    if (removeSections.length) {
      await this.prisma.courseSection.deleteMany({
        where: { id: { in: removeSections.map((s) => s.id) } },
      });
    }

    for (let si = 0; si < outline.length; si++) {
      const section = outline[si];
      const title = (section.title || "").trim() || `Module ${si + 1}`;
      const topics = section.topics ?? [];
      let sectionId = section.id;

      if (sectionId && existing.some((s) => s.id === sectionId)) {
        await this.prisma.courseSection.update({
          where: { id: sectionId },
          data: { title, sortOrder: section.order ?? si },
        });
      } else {
        const created = await this.prisma.courseSection.create({
          data: {
            courseId,
            title,
            sortOrder: section.order ?? si,
          },
        });
        sectionId = created.id;
      }

      const existingSection = existing.find((s) => s.id === sectionId);
      const keepTopicIds = new Set(
        topics.map((t) => t.id).filter((id): id is string => Boolean(id))
      );
      if (existingSection) {
        const removeTopics = existingSection.topics.filter(
          (t) => !keepTopicIds.has(t.id)
        );
        if (removeTopics.length) {
          await this.prisma.courseTopic.deleteMany({
            where: { id: { in: removeTopics.map((t) => t.id) } },
          });
        }
      }

      for (let ti = 0; ti < topics.length; ti++) {
        const topic = topics[ti];
        const topicTitle = (topic.title || "").trim() || `Lecture ${ti + 1}`;
        const minutes = Math.max(5, Number(topic.minutes) || 45);
        if (topic.id && existingSection?.topics.some((t) => t.id === topic.id)) {
          await this.prisma.courseTopic.update({
            where: { id: topic.id },
            data: {
              title: topicTitle,
              minutes,
              sortOrder: topic.order ?? ti,
              sectionId,
            },
          });
        } else {
          await this.prisma.courseTopic.create({
            data: {
              sectionId: sectionId!,
              title: topicTitle,
              minutes,
              sortOrder: topic.order ?? ti,
            },
          });
        }
      }
    }
  }

  /** Resolve admin category tab name → CourseCategory row (create if missing). */
  private async resolveCategory(name: string) {
    const trimmed = name.trim() || "General";
    const existing = await this.prisma.courseCategory.findFirst({
      where: { name: { equals: trimmed, mode: "insensitive" } },
    });
    if (existing) {
      if (!existing.active) {
        await this.prisma.courseCategory.update({
          where: { id: existing.id },
          data: { active: true },
        });
      }
      return { id: existing.id, name: existing.name };
    }
    const created = await this.prisma.courseCategory.create({
      data: { name: trimmed, active: true, sortOrder: 99 },
    });
    return { id: created.id, name: created.name };
  }

  /**
   * Keep fee fields internally consistent: total defaults to monthly × duration,
   * installment count stays ≥ 1 and installment amount defaults to total/count.
   */
  private normalizeCourseFees(input: {
    durationMonths: number;
    monthlyFee: number;
    totalFee: number;
    installmentFee: number;
    installmentCount: number;
  }) {
    const durationMonths = Math.max(1, Math.round(input.durationMonths || 1));
    const monthlyFee = Math.max(0, Math.round(input.monthlyFee || 0));
    const totalFee =
      input.totalFee > 0
        ? Math.round(input.totalFee)
        : monthlyFee * durationMonths;
    const installmentCount =
      input.installmentCount > 0
        ? Math.round(input.installmentCount)
        : Math.max(1, durationMonths);
    const installmentFee =
      input.installmentFee > 0
        ? Math.round(input.installmentFee)
        : totalFee > 0
          ? Math.round(totalFee / installmentCount)
          : 0;
    return {
      durationMonths,
      monthlyFee,
      totalFee,
      installmentFee,
      installmentCount,
    };
  }

  private actorIsSuperAdmin(actor?: CourseActor) {
    return !actor || actor.accountType === "SUPER_ADMIN";
  }

  /** STAFF may only edit/delete courses where they are the instructor. */
  private assertCanManageCourse(
    existing: { instructorId: string | null },
    actor?: CourseActor
  ) {
    if (this.actorIsSuperAdmin(actor)) return;
    if (existing.instructorId !== actor!.sub) {
      throw new ForbiddenException(
        "You can only modify courses assigned to you"
      );
    }
  }

  async create(data: CourseWriteInput, actor?: CourseActor) {
    const title = (data.title || "").trim();
    if (!title) throw new BadRequestException("Title is required");
    const cat = await this.resolveCategory(data.category || "General");
    const fees = this.normalizeCourseFees({
      durationMonths: data.durationMonths ?? 3,
      monthlyFee: data.monthlyFee ?? 0,
      totalFee: data.totalFee ?? 0,
      installmentFee: data.installmentFee ?? 0,
      installmentCount: data.installmentCount ?? 0,
    });

    // Teachers own the courses they create; admins may assign any instructor.
    const instructorId = this.actorIsSuperAdmin(actor)
      ? (data.instructorId ?? null)
      : actor!.sub;

    const course = await this.prisma.course.create({
      data: {
        title,
        category: cat.name,
        categoryId: cat.id,
        description: data.description ?? null,
        thumbnailUrl: data.thumbnailUrl ?? null,
        durationMonths: fees.durationMonths,
        monthlyFee: fees.monthlyFee,
        totalFee: fees.totalFee,
        installmentFee: fees.installmentFee,
        installmentCount: fees.installmentCount,
        published: data.published ?? false,
        allowEnrollmentRequests: data.allowEnrollmentRequests ?? false,
        instructorId,
        batchLabel: data.batchLabel ?? null,
        startMonth: data.startMonth ?? null,
      },
    });

    if (data.outline?.length) {
      await this.replaceOutline(course.id, data.outline);
    }

    this.realtime.emitToAdmins("course:updated", { courseId: course.id });
    if (instructorId) {
      this.realtime.emitToUser(instructorId, "teaching:updated", {
        courseId: course.id,
        action: "created",
      });
    }

    return this.get(course.id, undefined, { includeOutline: true });
  }

  async update(id: string, data: CourseWriteInput, actor?: CourseActor) {
    const existing = await this.prisma.course.findUniqueOrThrow({
      where: { id },
    });
    this.assertCanManageCourse(existing, actor);

    // Teachers cannot hand a course to someone else (or take over another).
    const safeData: CourseWriteInput = { ...data };
    if (!this.actorIsSuperAdmin(actor)) {
      delete safeData.instructorId;
    }

    const patch: Record<string, unknown> = {};
    if (safeData.title !== undefined) patch.title = safeData.title.trim();
    if (safeData.category !== undefined) {
      const cat = await this.resolveCategory(safeData.category);
      patch.category = cat.name;
      patch.categoryId = cat.id;
    }
    if (safeData.description !== undefined)
      patch.description = safeData.description;
    if (safeData.thumbnailUrl !== undefined)
      patch.thumbnailUrl = safeData.thumbnailUrl;
    if (safeData.durationMonths !== undefined)
      patch.durationMonths = safeData.durationMonths;
    if (safeData.monthlyFee !== undefined)
      patch.monthlyFee = safeData.monthlyFee;
    if (safeData.totalFee !== undefined) patch.totalFee = safeData.totalFee;
    if (safeData.installmentFee !== undefined)
      patch.installmentFee = safeData.installmentFee;
    if (safeData.installmentCount !== undefined)
      patch.installmentCount = safeData.installmentCount;
    if (safeData.published !== undefined) patch.published = safeData.published;
    if (safeData.allowEnrollmentRequests !== undefined) {
      patch.allowEnrollmentRequests = safeData.allowEnrollmentRequests;
    }
    if (safeData.instructorId !== undefined)
      patch.instructorId = safeData.instructorId;
    if (safeData.batchLabel !== undefined)
      patch.batchLabel = safeData.batchLabel;
    if (safeData.startMonth !== undefined)
      patch.startMonth = safeData.startMonth;

    const feeTouched =
      safeData.durationMonths !== undefined ||
      safeData.monthlyFee !== undefined ||
      safeData.totalFee !== undefined ||
      safeData.installmentFee !== undefined ||
      safeData.installmentCount !== undefined;
    if (feeTouched) {
      const fees = this.normalizeCourseFees({
        durationMonths: safeData.durationMonths ?? existing.durationMonths,
        monthlyFee: safeData.monthlyFee ?? existing.monthlyFee,
        totalFee: safeData.totalFee ?? existing.totalFee,
        installmentFee: safeData.installmentFee ?? existing.installmentFee,
        installmentCount: safeData.installmentCount ?? existing.installmentCount,
      });
      patch.durationMonths = fees.durationMonths;
      patch.monthlyFee = fees.monthlyFee;
      patch.totalFee = fees.totalFee;
      patch.installmentFee = fees.installmentFee;
      patch.installmentCount = fees.installmentCount;
    }

    if (Object.keys(patch).length) {
      await this.prisma.course.update({ where: { id }, data: patch });
    }

    if (safeData.outline) {
      await this.replaceOutline(id, safeData.outline);
    }

    const fresh = await this.get(id, undefined, { includeOutline: true });
    await this.notifyEnrolledOfCourseUpdate(id, fresh);

    // Instructor reassignment: give the new teacher their roster immediately and
    // refresh the old teacher's list so access is revoked in real time.
    if (
      safeData.instructorId !== undefined &&
      safeData.instructorId !== existing.instructorId
    ) {
      this.realtime.emitToAdmins("course:updated", { courseId: id });
      if (existing.instructorId) {
        this.realtime.emitToUser(existing.instructorId, "teaching:updated", {
          courseId: id,
          action: "unassigned",
        });
      }
      if (safeData.instructorId) {
        this.realtime.emitToUser(safeData.instructorId, "teaching:updated", {
          courseId: id,
          action: "assigned",
        });
        await this.notifications.notifyUser({
          userId: safeData.instructorId,
          title: "Course assigned",
          body: `You have been assigned as instructor for ${(fresh.title || "a course").trim()}. Open Teaching to view your students.`,
          type: NotificationType.GENERAL,
          data: { courseId: id, event: "course_assigned" },
        });
      }
    }
    return fresh;
  }

  /** Push + socket so enrolled students refresh course details without pull. */
  private async notifyEnrolledOfCourseUpdate(
    courseId: string,
    course: {
      title?: string;
      instructorName?: string | null;
      instructorId?: string | null;
    }
  ) {
    this.realtime.emitToAdmins("course:updated", { courseId });
    const enrollments = await this.prisma.enrollment.findMany({
      where: { courseId, user: { accountType: "STUDENT" } },
      select: { userId: true },
    });
    if (!enrollments.length) return;

    const title = (course.title || "Course").trim();
    const instructor =
      (course.instructorName || "").trim() || "your instructor";
    const body = `${title} was updated. Instructor: ${instructor}. Open the course to see the latest modules and details.`;
    const payload = {
      courseId,
      event: "course_updated",
      instructorName: instructor,
    };

    await Promise.all(
      enrollments.map(async (e) => {
        this.realtime.emitToUser(e.userId, "course_updated", payload);
        this.realtime.emitToUser(e.userId, "course:updated", payload);
        await this.notifications.notifyUser({
          userId: e.userId,
          title: "Course updated",
          body,
          type: NotificationType.GENERAL,
          data: {
            courseId,
            event: "course_updated",
            instructorName: instructor,
          },
        });
      })
    );
  }

  async remove(id: string, actor?: CourseActor) {
    const existing = await this.prisma.course.findUniqueOrThrow({
      where: { id },
    });
    this.assertCanManageCourse(existing, actor);
    // Clear optional FKs that are not cascading, then delete.
    await this.prisma.$transaction([
      this.prisma.attendanceRecord.updateMany({
        where: { courseId: id },
        data: { courseId: null },
      }),
      this.prisma.feeCase.updateMany({
        where: { courseId: id },
        data: { courseId: null },
      }),
      this.prisma.course.delete({ where: { id } }),
    ]);
    this.realtime.emitToAdmins("course:updated", { courseId: id });
    if (existing.instructorId && existing.instructorId !== actor?.sub) {
      this.realtime.emitToUser(existing.instructorId, "teaching:updated", {
        courseId: id,
        action: "deleted",
      });
    }
    return { ok: true };
  }

  /**
   * Teacher roster: courses where this user is instructor or teaches a student
   * (admins see all). Only STUDENT accounts are listed, and a teacher only sees
   * students whose effective teacher (enrollment.teacherId ?? course instructor)
   * is themselves — so reassignment immediately revokes the old teacher's view.
   */
  async listTeachingRoster(userId: string, accountType: string) {
    const isAdmin = accountType === "SUPER_ADMIN";
    const courses = await this.prisma.course.findMany({
      where: isAdmin
        ? undefined
        : {
            OR: [
              { instructorId: userId },
              {
                enrollments: {
                  some: {
                    teacherId: userId,
                    user: { accountType: "STUDENT" },
                  },
                },
              },
            ],
          },
      select: {
        id: true,
        title: true,
        category: true,
        batchLabel: true,
        instructorId: true,
        enrollments: {
          where: { user: { accountType: "STUDENT" } },
          include: {
            teacher: { select: { id: true, fullName: true } },
            user: {
              select: {
                id: true,
                fullName: true,
                email: true,
                phone: true,
                accountType: true,
                status: true,
                profileImage: true,
                batch: { select: { code: true, name: true } },
              },
            },
          },
          orderBy: { enrolledAt: "desc" },
        },
      },
      orderBy: { title: "asc" },
    });

    return courses
      .map((c) => {
        const visible = c.enrollments.filter((e) => {
          if (isAdmin) return true;
          const effectiveTeacherId = e.teacherId ?? c.instructorId;
          return effectiveTeacherId === userId;
        });
        return {
          id: c.id,
          title: c.title,
          category: c.category,
          batch: c.batchLabel,
          instructorId: c.instructorId,
          enrolledCount: visible.length,
          students: visible.map((e) => ({
            id: e.user.id,
            name: e.user.fullName,
            email: e.user.email,
            phone: e.user.phone,
            accountType: e.user.accountType,
            status: e.user.status,
            profileImage: e.user.profileImage ?? null,
            batch: e.user.batch?.code ?? c.batchLabel,
            enrollmentStatus: e.status,
            startDate: e.startDate?.toISOString().slice(0, 10) ?? null,
            enrolledAt: e.enrolledAt.toISOString().slice(0, 10),
            teacherId: e.teacherId ?? c.instructorId ?? null,
            teacherName: e.teacher?.fullName ?? null,
            feeStatus: e.feeStatus,
            paidAmount: e.paidAmount,
          })),
        };
      })
      .filter(
        (c) => isAdmin || c.instructorId === userId || c.students.length > 0
      );
  }

  /** Admin: enrolled students for a course with fee + attendance summary. */
  async listEnrolledStudents(courseId: string) {
    await this.prisma.course.findUniqueOrThrow({ where: { id: courseId } });
    const enrollments = await this.prisma.enrollment.findMany({
      where: { courseId, user: { accountType: "STUDENT" } },
      include: {
        teacher: { select: { id: true, fullName: true } },
        user: {
          include: {
            batch: true,
            feeCases: {
              where: { courseId },
              orderBy: { dueDate: "desc" },
              take: 1,
            },
            attendanceRecords: {
              where: { courseId },
              take: 90,
              orderBy: { date: "desc" },
            },
          },
        },
      },
      orderBy: { enrolledAt: "desc" },
    });

    const pending = await this.prisma.enrollmentRequest.count({
      where: {
        courseId,
        status: "PENDING",
        user: { accountType: "STUDENT" },
      },
    });

    const students = enrollments.map((e) => {
      const att = e.user.attendanceRecords;
      const presentish = att.filter((a) =>
        ["PRESENT", "LATE", "CHECKED_OUT"].includes(a.status)
      ).length;
      const attendancePercent =
        att.length === 0 ? 0 : Math.round((presentish / att.length) * 100);
      const latestFee = e.user.feeCases[0];
      return {
        id: e.user.id,
        name: e.user.fullName,
        email: e.user.email,
        phone: e.user.phone,
        batch: e.user.batch?.code ?? null,
        enrolledAt: e.enrolledAt.toISOString().slice(0, 10),
        startDate: e.startDate?.toISOString().slice(0, 10) ?? null,
        enrollmentStatus: e.status,
        accountStatus: e.user.status,
        teacherId: e.teacherId ?? null,
        teacherName: e.teacher?.fullName ?? null,
        feeStatus: latestFee?.status ?? e.feeStatus,
        paidAmount: e.paidAmount,
        attendancePercent,
      };
    });

    return {
      courseId,
      pendingEnrollmentRequests: pending,
      totalEnrolled: students.length,
      activeStudents: students.filter((s) => s.accountStatus === "ACTIVE")
        .length,
      students,
    };
  }

  private async resolveTeacherId(teacherId?: string | null) {
    const id = (teacherId ?? "").trim();
    if (!id) return null;
    const teacher = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, accountType: true },
    });
    if (!teacher) throw new BadRequestException("Assigned teacher not found");
    if (
      teacher.accountType !== "STAFF" &&
      teacher.accountType !== "SUPER_ADMIN"
    ) {
      throw new BadRequestException(
        "Assigned teacher must be a teacher/staff account"
      );
    }
    return teacher.id;
  }

  private normalizeEnrollmentStatus(
    status?: string | null
  ): "ACTIVE" | "PENDING" | "COMPLETED" | "SUSPENDED" {
    if (!status) return "ACTIVE";
    const upper = status.toUpperCase();
    if (!["ACTIVE", "PENDING", "COMPLETED", "SUSPENDED"].includes(upper)) {
      throw new BadRequestException("Invalid enrollment status");
    }
    return upper as "ACTIVE" | "PENDING" | "COMPLETED" | "SUSPENDED";
  }

  /** Admin: subscribe a single course to a student. */
  async updateStudentEnrollment(
    courseId: string,
    studentId: string,
    body: {
      teacherId?: string | null;
      status?: string | null;
      startDate?: string | null;
      enrolledAt?: string | null;
    }
  ) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: { instructor: { select: { id: true, fullName: true } } },
    });
    if (!course) throw new NotFoundException("Course not found");
    const existing = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: studentId, courseId } },
      include: {
        user: { select: { id: true, fullName: true, accountType: true } },
      },
    });
    if (!existing) {
      throw new NotFoundException("Student is not enrolled in this course");
    }

    const data: Prisma.EnrollmentUpdateInput = {};
    let nextTeacherId = existing.teacherId ?? null;
    if (body.teacherId !== undefined) {
      nextTeacherId = await this.resolveTeacherId(body.teacherId);
      data.teacher = nextTeacherId
        ? { connect: { id: nextTeacherId } }
        : { disconnect: true };
    }
    if (body.status !== undefined) {
      data.status = this.normalizeEnrollmentStatus(body.status);
    }
    if (body.startDate !== undefined) {
      data.startDate = body.startDate ? new Date(body.startDate) : null;
    }
    if (body.enrolledAt !== undefined) {
      data.enrolledAt = body.enrolledAt
        ? new Date(body.enrolledAt)
        : existing.enrolledAt;
    }

    const updated = await this.prisma.enrollment.update({
      where: { userId_courseId: { userId: studentId, courseId } },
      data,
      include: { teacher: { select: { id: true, fullName: true } } },
    });

    const beforeEffective = existing.teacherId ?? course.instructorId ?? null;
    const afterEffective = nextTeacherId ?? course.instructorId ?? null;
    const teacherChanged =
      body.teacherId !== undefined && beforeEffective !== afterEffective;
    const teacherName =
      updated.teacher?.fullName ?? course.instructor?.fullName ?? null;

    if (teacherChanged) {
      await this.notifications
        .notifyUser({
          userId: studentId,
          title: "Teacher updated",
          body: afterEffective
            ? `${teacherName ?? "A teacher"} is now your teacher for ${course.title}.`
            : `Your teacher for ${course.title} has been updated.`,
          type: NotificationType.GENERAL,
          data: {
            event: "teacher_assigned",
            courseId,
            teacherId: afterEffective ?? "",
          },
        })
        .catch(() => undefined);
      this.realtime.emitToUser(studentId, "enrollment:updated", {
        event: "teacher_assigned",
        courseId,
        teacherId: afterEffective ?? "",
      });
      this.realtime.emitToUser(studentId, "course_updated", {
        event: "teacher_assigned",
        courseId,
      });
      if (afterEffective) {
        await this.notifications
          .notifyUser({
            userId: afterEffective,
            title: "New student assigned",
            body: `${existing.user.fullName} has been assigned to you for ${course.title}.`,
            type: NotificationType.GENERAL,
            data: {
              event: "student_assigned",
              studentId,
              courseId,
            },
          })
          .catch(() => undefined);
        this.realtime.emitToUser(afterEffective, "teaching:updated", {
          event: "student_assigned",
          studentId,
          courseId,
        });
      }
      if (beforeEffective && beforeEffective !== afterEffective) {
        this.realtime.emitToUser(beforeEffective, "teaching:updated", {
          event: "student_reassigned",
          studentId,
          courseId,
        });
        await this.notifications
          .notifyUser({
            userId: beforeEffective,
            title: "Student reassigned",
            body: `${existing.user.fullName} is no longer assigned to you for ${course.title}.`,
            type: NotificationType.GENERAL,
            data: {
              event: "student_unassigned",
              studentId,
              courseId,
            },
          })
          .catch(() => undefined);
      }
    }
    if (
      body.status !== undefined ||
      body.startDate !== undefined ||
      body.enrolledAt !== undefined
    ) {
      this.realtime.emitToUser(studentId, "enrollment:updated", {
        event: "enrollment_updated",
        courseId,
      });
    }
    this.realtime.emitToAdmins("enrollment:updated", {
      courseId,
      userId: studentId,
      action: "updated",
    });

    return {
      courseId,
      studentId,
      teacherId: updated.teacherId ?? null,
      effectiveTeacherId: afterEffective,
      teacherName,
      status: updated.status,
      startDate: updated.startDate?.toISOString().slice(0, 10) ?? null,
      enrolledAt: updated.enrolledAt.toISOString().slice(0, 10),
    };
  }

  /** Admin: enroll a student directly from the course roster page. */
  async addStudentToCourse(
    courseId: string,
    body: {
      studentId?: string;
      teacherId?: string | null;
      status?: string | null;
      startDate?: string | null;
      enrolledAt?: string | null;
    }
  ) {
    const studentId = (body?.studentId ?? "").trim();
    if (!studentId) throw new BadRequestException("Student is required");
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: { instructor: { select: { id: true, fullName: true } } },
    });
    if (!course) throw new NotFoundException("Course not found");
    const student = await this.prisma.user.findUnique({
      where: { id: studentId },
      select: {
        id: true,
        fullName: true,
        accountType: true,
        monthlyFee: true,
        feeDueDay: true,
        feeStartDate: true,
      },
    });
    if (!student) throw new NotFoundException("Student not found");
    if (student.accountType !== "STUDENT") {
      throw new BadRequestException(
        "Only student accounts can be enrolled in courses"
      );
    }
    const existing = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: studentId, courseId } },
    });
    if (existing) {
      throw new BadRequestException(
        "Student is already enrolled in this course"
      );
    }
    const teacherId = await this.resolveTeacherId(body.teacherId);
    const enrollment = await this.prisma.enrollment.create({
      data: {
        userId: studentId,
        courseId,
        teacherId,
        status: this.normalizeEnrollmentStatus(body.status),
        startDate: body.startDate ? new Date(body.startDate) : null,
        ...(body.enrolledAt ? { enrolledAt: new Date(body.enrolledAt) } : {}),
      },
    });
    await this.prisma.enrollmentRequest.upsert({
      where: { userId_courseId: { userId: studentId, courseId } },
      update: {
        status: "APPROVED",
        reviewedAt: new Date(),
        adminNote: "Assigned by admin",
      },
      create: {
        userId: studentId,
        courseId,
        status: "APPROVED",
        reviewedAt: new Date(),
        adminNote: "Assigned by admin",
      },
    });

    const amount = student.monthlyFee ?? course.monthlyFee;
    if (amount && amount > 0) {
      const now = new Date();
      const monthLabel = now.toLocaleString("en-US", {
        month: "short",
        year: "numeric",
      });
      const existingFee = await this.prisma.feeCase.findFirst({
        where: { studentId, courseId, month: monthLabel },
        select: { id: true },
      });
      if (!existingFee) {
        const dueDay = student.feeDueDay ?? 5;
        await this.prisma.feeCase.create({
          data: {
            studentId,
            courseId,
            courseTitle: course.title,
            month: monthLabel,
            amount,
            status: "DUE",
            dueDate: new Date(now.getFullYear(), now.getMonth(), dueDay),
            monthlyFee: amount,
            dueDay,
            billingStart: student.feeStartDate ?? now,
          },
        });
      }
    }

    const effectiveTeacherId = teacherId ?? course.instructorId ?? null;
    await this.notifications
      .notifyUser({
        userId: studentId,
        title: "New course assigned",
        body: `You have been enrolled in ${course.title}.`,
        type: NotificationType.GENERAL,
        data: { event: "course_assigned", courseId },
      })
      .catch(() => undefined);
    this.realtime.emitToUser(studentId, "enrollment:updated", {
      event: "course_assigned",
      courseId,
    });
    this.realtime.emitToUser(studentId, "course_updated", {
      event: "course_assigned",
      courseId,
    });
    this.realtime.emitToUser(studentId, "fees:updated", {
      studentId,
      courseId,
    });
    this.realtime.emitToAdmins("enrollment:updated", {
      courseId,
      userId: studentId,
      action: "assigned",
    });
    this.realtime.emitToAdmins("fees:updated", {
      studentId,
      courseId,
    });
    if (effectiveTeacherId) {
      await this.notifications
        .notifyUser({
          userId: effectiveTeacherId,
          title: "New student assigned",
          body: `${student.fullName} has been added to ${course.title}.`,
          type: NotificationType.GENERAL,
          data: {
            event: "student_assigned",
            studentId,
            courseId,
          },
        })
        .catch(() => undefined);
      this.realtime.emitToUser(effectiveTeacherId, "teaching:updated", {
        event: "student_assigned",
        studentId,
        courseId,
      });
    }

    const teacher = teacherId
      ? await this.prisma.user.findUnique({
          where: { id: teacherId },
          select: { fullName: true },
        })
      : null;
    return {
      courseId,
      studentId,
      enrollmentId: enrollment.id,
      teacherId: teacherId ?? null,
      effectiveTeacherId,
      teacherName: teacher?.fullName ?? course.instructor?.fullName ?? null,
      status: enrollment.status,
      startDate: enrollment.startDate?.toISOString().slice(0, 10) ?? null,
      enrolledAt: enrollment.enrolledAt.toISOString().slice(0, 10),
    };
  }

  /** Admin: remove a student from one course (enrollment only). */
  async removeStudentFromCourse(courseId: string, studentId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: {
        id: true,
        title: true,
        instructorId: true,
        instructor: { select: { fullName: true } },
      },
    });
    if (!course) throw new NotFoundException("Course not found");
    const existing = await this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: studentId, courseId } },
      include: { user: { select: { id: true, fullName: true } } },
    });
    if (!existing) {
      throw new NotFoundException("Student is not enrolled in this course");
    }
    await this.prisma.enrollment.delete({
      where: { userId_courseId: { userId: studentId, courseId } },
    });
    await this.prisma.enrollmentRequest.deleteMany({
      where: { userId: studentId, courseId },
    });

    const teacherId = existing.teacherId ?? course.instructorId ?? null;
    await this.notifications
      .notifyUser({
        userId: studentId,
        title: "Course removed",
        body: `${course.title} was removed from your courses.`,
        type: NotificationType.GENERAL,
        data: { event: "course_removed", courseId },
      })
      .catch(() => undefined);
    this.realtime.emitToUser(studentId, "enrollment:updated", {
      event: "course_removed",
      courseId,
    });
    this.realtime.emitToUser(studentId, "course_updated", {
      event: "course_removed",
      courseId,
    });
    this.realtime.emitToUser(studentId, "fees:updated", {
      studentId,
      courseId,
    });
    this.realtime.emitToAdmins("enrollment:updated", {
      courseId,
      userId: studentId,
      action: "removed",
    });
    this.realtime.emitToAdmins("fees:updated", {
      studentId,
      courseId,
    });
    if (teacherId) {
      this.realtime.emitToUser(teacherId, "teaching:updated", {
        event: "student_removed",
        studentId,
        courseId,
      });
      await this.notifications
        .notifyUser({
          userId: teacherId,
          title: "Student removed",
          body: `${existing.user.fullName} was removed from ${course.title}.`,
          type: NotificationType.GENERAL,
          data: {
            event: "student_unassigned",
            studentId,
            courseId,
          },
        })
        .catch(() => undefined);
    }
    return { ok: true, courseId, studentId };
  }
}
