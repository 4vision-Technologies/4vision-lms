import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  AccountStatus,
  AccountType,
  EnrollmentStatus,
  NotificationType,
  Prisma,
} from "@prisma/client";
import * as argon2 from "argon2";
import { createHash, randomBytes } from "crypto";
import { canChangeAccountType } from "../common/production-guards";
import {
  generateCredentialPassword,
  lmsLoginUrl,
  passwordFingerprint,
} from "../common/credentials";
import { MailService } from "../mail/mail.service";
import { NotificationsService } from "../notifications/notifications.service";
import { PrismaService } from "../prisma/prisma.service";
import { RealtimeGateway } from "../realtime/realtime.gateway";
import { CreateUserDto, ListUsersQueryDto, UpdateUserDto } from "./users.dto";

@Injectable()
export class UsersService {
  private readonly log = new Logger(UsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway
  ) {}

  private passwordPepper(): string {
    return this.config.get<string>("JWT_SECRET") ?? "fourvision-lms-password-pepper";
  }

  private fingerprintFor(password: string): string {
    return passwordFingerprint(password, this.passwordPepper());
  }

  private credentialLoginUrl(): string {
    return lmsLoginUrl(
      this.config.get<string>("APP_URL"),
      this.config.get<string>("LMS_LOGIN_URL")
    );
  }

  /**
   * Generate a cryptographically secure F4vision_ password and verify its
   * fingerprint is not already used by any account before saving.
   */
  private async generateUniqueCredential(): Promise<{
    password: string;
    fingerprint: string;
  }> {
    for (let attempt = 0; attempt < 12; attempt++) {
      const password = generateCredentialPassword();
      const fingerprint = this.fingerprintFor(password);
      const clash = await this.prisma.user.findUnique({
        where: { passwordFingerprint: fingerprint },
        select: { id: true },
      });
      if (!clash) return { password, fingerprint };
    }
    throw new BadRequestException(
      "Could not generate a unique password — please try again"
    );
  }

  async listBatches() {
    const rows = await this.prisma.batch.findMany({
      orderBy: [{ code: "asc" }, { name: "asc" }],
      include: { department: { select: { name: true } } },
    });
    return rows.map((b) => ({
      id: b.id,
      code: b.code,
      name: b.name,
      departmentId: b.departmentId,
      departmentName: b.department?.name ?? null,
    }));
  }

  private hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  private roleCodeFor(accountType: AccountType): string {
    switch (accountType) {
      case AccountType.SUPER_ADMIN:
        return "SUPER_ADMIN";
      case AccountType.STAFF:
        return "STAFF";
      case AccountType.STUDENT:
        return "STUDENT";
      case AccountType.INTERN:
        return "INTERN";
      default:
        return "STUDENT";
    }
  }

  private invitationLink(token: string): string {
    const appUrl = (this.config.get<string>("APP_URL") ?? "http://localhost:3000").replace(
      /\/$/,
      ""
    );
    return `${appUrl}/accept-invitation?token=${encodeURIComponent(token)}`;
  }

  /** Validate an assigned teacher is a staff/admin account (null clears it). */
  private async resolveTeacherId(
    teacherId?: string | null
  ): Promise<string | null> {
    const id = (teacherId ?? "").trim();
    if (!id) return null;
    const teacher = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true, accountType: true },
    });
    if (!teacher) throw new BadRequestException("Assigned teacher not found");
    if (
      teacher.accountType !== AccountType.STAFF &&
      teacher.accountType !== AccountType.SUPER_ADMIN
    ) {
      throw new BadRequestException(
        "Assigned teacher must be a teacher/staff account"
      );
    }
    return teacher.id;
  }

  /** Compact profile payload broadcast over Socket.IO to user + admin rooms. */
  private userEventPayload(u: {
    id: string;
    name?: string;
    fullName?: string;
    email: string;
    accountType: string;
    status: string;
    phone: string | null;
    track: string | null;
    designation: string | null;
    department: string | null;
    batch: string | null;
    profileImage: string | null;
    roles: string[];
  }) {
    return {
      userId: u.id,
      id: u.id,
      fullName: u.fullName ?? u.name ?? "",
      name: u.name ?? u.fullName ?? "",
      email: u.email,
      accountType: u.accountType,
      role: u.accountType,
      status: u.status,
      phone: u.phone,
      track: u.track,
      designation: u.designation,
      department: u.department,
      batch: u.batch,
      profileImage: u.profileImage,
      roles: u.roles,
    };
  }

  /** Seed one current-month fee case for a newly enrolled student course. */
  private async seedInitialFeeCase(
    studentId: string,
    course: { id: string; title: string },
    amount: number,
    dueDay: number,
    feeStartDate?: string | Date | null
  ) {
    if (!amount || amount <= 0) return null;
    const now = new Date();
    const monthLabel = now.toLocaleString("en-US", {
      month: "short",
      year: "numeric",
    });
    const existing = await this.prisma.feeCase.findFirst({
      where: { studentId, courseId: course.id, month: monthLabel },
      select: { id: true },
    });
    if (existing) return existing;
    const dueDate = new Date(now.getFullYear(), now.getMonth(), dueDay);
    return this.prisma.feeCase.create({
      data: {
        studentId,
        courseId: course.id,
        courseTitle: course.title,
        month: monthLabel,
        amount,
        status: "DUE",
        dueDate,
        monthlyFee: amount,
        dueDay,
        billingStart: feeStartDate ? new Date(feeStartDate) : now,
      },
      select: { id: true },
    });
  }

  private async createInvitation(userId: string, createdById?: string) {
    const ttlHours = Number(this.config.get("INVITATION_TTL_HOURS") ?? 24);
    const token = randomBytes(32).toString("hex");
    const tokenHash = this.hashToken(token);
    const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

    await this.prisma.invitation.updateMany({
      where: { userId, usedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await this.prisma.invitation.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
        createdById,
      },
    });

    return { token, expiresAt };
  }

  async list(query: ListUsersQueryDto) {
    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 20, 200);
    const where: Prisma.UserWhereInput = {};
    if (query.accountType) where.accountType = query.accountType;
    if (query.status) where.status = query.status;
    if (query.courseId?.trim()) {
      where.enrollments = { some: { courseId: query.courseId.trim() } };
    }
    if (query.q?.trim()) {
      const q = query.q.trim();
      where.OR = [
        { fullName: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { phone: { contains: q, mode: "insensitive" } },
        { track: { contains: q, mode: "insensitive" } },
      ];
    }

    const [total, items] = await this.prisma.$transaction([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { createdAt: "desc" },
        include: {
          roles: { include: { role: true } },
          department: true,
          batch: true,
          invitations: {
            orderBy: { createdAt: "desc" },
            take: 1,
          },
          enrollments: {
            include: {
              course: {
                select: {
                  id: true,
                  title: true,
                  batchLabel: true,
                  sections: { select: { topics: { select: { id: true } } } },
                },
              },
              teacher: { select: { id: true, fullName: true } },
            },
          },
          enrollmentRequests: {
            where: { status: "PENDING" },
            select: { id: true, courseId: true, status: true },
          },
          instructedCourses: {
            select: {
              id: true,
              title: true,
              batchLabel: true,
              totalFee: true,
              sections: {
                select: {
                  id: true,
                  title: true,
                  topics: { select: { id: true, title: true } },
                },
                orderBy: { sortOrder: "asc" },
              },
              enrollments: {
                where: { user: { accountType: "STUDENT" } },
                select: {
                  paidAmount: true,
                  userId: true,
                  teacherId: true,
                  user: {
                    select: {
                      id: true,
                      fullName: true,
                      email: true,
                      totalCourseFee: true,
                      monthlyFee: true,
                      status: true,
                    },
                  },
                },
              },
            },
          },
          teachingEnrollments: {
            where: { user: { accountType: "STUDENT" } },
            include: {
              course: {
                select: {
                  id: true,
                  title: true,
                  batchLabel: true,
                  totalFee: true,
                  sections: {
                    select: {
                      id: true,
                      title: true,
                      topics: { select: { id: true, title: true } },
                    },
                    orderBy: { sortOrder: "asc" },
                  },
                },
              },
              user: {
                select: {
                  id: true,
                  fullName: true,
                  email: true,
                  phone: true,
                  status: true,
                  totalCourseFee: true,
                  monthlyFee: true,
                },
              },
            },
          },
          projects: {
            select: {
              id: true,
              title: true,
              status: true,
              progressPercent: true,
            },
            take: 5,
            orderBy: { updatedAt: "desc" },
          },
        },
      }),
    ]);

    const userIds = items.map((u) => u.id);
    const completedByUser = new Map<string, Set<string>>();
    const studentIdsForTeachers = new Set<string>();
    const topicIdsForTeachers = new Set<string>();
    for (const u of items) {
      for (const c of u.instructedCourses) {
        for (const e of c.enrollments) {
          // An explicit Enrollment.teacherId overrides the course instructor.
          if (!e.teacherId || e.teacherId === u.id) {
            studentIdsForTeachers.add(e.userId);
          }
        }
        for (const s of c.sections) {
          for (const t of s.topics) topicIdsForTeachers.add(t.id);
        }
      }
      for (const te of u.teachingEnrollments) {
        if (te.teacherId !== u.id) continue;
        studentIdsForTeachers.add(te.userId);
        for (const s of te.course.sections) {
          for (const t of s.topics) topicIdsForTeachers.add(t.id);
        }
      }
    }
    if (userIds.length) {
      const progressRows = await this.prisma.topicProgress.findMany({
        where: { userId: { in: userIds }, completed: true },
        select: { userId: true, topicId: true },
      });
      for (const row of progressRows) {
        let set = completedByUser.get(row.userId);
        if (!set) {
          set = new Set();
          completedByUser.set(row.userId, set);
        }
        set.add(row.topicId);
      }
    }

    /** Topics completed by students in teacher courses (at least one student done). */
    const taughtTopicHits = new Set<string>();
    if (studentIdsForTeachers.size && topicIdsForTeachers.size) {
      const studentProgress = await this.prisma.topicProgress.findMany({
        where: {
          userId: { in: [...studentIdsForTeachers] },
          topicId: { in: [...topicIdsForTeachers] },
          completed: true,
        },
        select: { topicId: true },
      });
      for (const row of studentProgress) taughtTopicHits.add(row.topicId);
    }

    return {
      total,
      page,
      pageSize,
      items: items.map((u) => {
        const completedIds = completedByUser.get(u.id) ?? new Set<string>();
        const courses = u.enrollments.map((enr) => {
          const topics = enr.course.sections.flatMap((s) => s.topics);
          const done = topics.filter((t) => completedIds.has(t.id)).length;
          const progressPercent =
            topics.length === 0 ? 0 : Math.round((done / topics.length) * 100);
          return {
            id: enr.course.id,
            title: enr.course.title,
            batch: enr.course.batchLabel,
            enrolledAt: enr.enrolledAt.toISOString().slice(0, 10),
            startDate: enr.startDate?.toISOString().slice(0, 10) ?? null,
            status: enr.status,
            feeStatus: enr.feeStatus,
            paidAmount: enr.paidAmount,
            teacherId: enr.teacherId ?? null,
            teacherName: enr.teacher?.fullName ?? null,
            progressPercent,
            enrollmentStatus: enr.status,
          };
        });
        const progressPercent =
          courses.length === 0
            ? 0
            : Math.round(
                courses.reduce((s, c) => s + c.progressPercent, 0) /
                  courses.length
              );

        type TeachingEnrollmentRow = {
          id: string;
          name: string;
          email: string;
          status: string;
          totalCourseFee: number | null;
          monthlyFee: number | null;
          paidAmount: number;
          courseId: string;
          courseTitle: string;
          courseBatch: string | null;
          courseTotalFee: number;
        };
        type TeachingCourseBucket = {
          id: string;
          title: string;
          batch: string | null;
          topics: { id: string; title: string }[];
          studentIds: Set<string>;
        };

        const effectiveStudents = new Map<string, TeachingEnrollmentRow>();
        const teachingCourses = new Map<string, TeachingCourseBucket>();

        // Courses this user instructs (students without a teacher override).
        for (const c of u.instructedCourses) {
          teachingCourses.set(c.id, {
            id: c.id,
            title: c.title,
            batch: c.batchLabel,
            topics: c.sections.flatMap((s) => s.topics),
            studentIds: new Set(),
          });
          for (const e of c.enrollments) {
            if (e.teacherId && e.teacherId !== u.id) continue;
            const key = `${c.id}:${e.user.id}`;
            if (!effectiveStudents.has(key)) {
              effectiveStudents.set(key, {
                id: e.user.id,
                name: e.user.fullName,
                email: e.user.email,
                status: e.user.status,
                totalCourseFee: e.user.totalCourseFee ?? null,
                monthlyFee: e.user.monthlyFee ?? null,
                paidAmount: e.paidAmount ?? 0,
                courseId: c.id,
                courseTitle: c.title,
                courseBatch: c.batchLabel,
                courseTotalFee: c.totalFee ?? 0,
              });
            }
            teachingCourses.get(c.id)!.studentIds.add(e.user.id);
          }
        }

        // Per-student teacher assignments (including courses instructed by others).
        const assignedCourseTitles: string[] = [];
        for (const te of u.teachingEnrollments) {
          const c = te.course;
          if (!assignedCourseTitles.includes(c.title)) {
            assignedCourseTitles.push(c.title);
          }
          if (te.teacherId !== u.id) continue;
          if (!teachingCourses.has(c.id)) {
            teachingCourses.set(c.id, {
              id: c.id,
              title: c.title,
              batch: c.batchLabel,
              topics: c.sections.flatMap((s) => s.topics),
              studentIds: new Set(),
            });
          }
          teachingCourses.get(c.id)!.studentIds.add(te.user.id);
          const key = `${c.id}:${te.user.id}`;
          if (!effectiveStudents.has(key)) {
            effectiveStudents.set(key, {
              id: te.user.id,
              name: te.user.fullName,
              email: te.user.email,
              status: te.user.status,
              totalCourseFee: te.user.totalCourseFee ?? null,
              monthlyFee: te.user.monthlyFee ?? null,
              paidAmount: te.paidAmount ?? 0,
              courseId: c.id,
              courseTitle: c.title,
              courseBatch: c.batchLabel,
              courseTotalFee: c.totalFee ?? 0,
            });
          }
        }

        const studentMap = new Map<
          string,
          { id: string; name: string; email: string; status: string }
        >();
        let totalPaid = 0;
        let totalFees = 0;
        for (const st of effectiveStudents.values()) {
          if (!studentMap.has(st.id)) {
            studentMap.set(st.id, {
              id: st.id,
              name: st.name,
              email: st.email,
              status: st.status,
            });
          }
          totalPaid += st.paidAmount;
          totalFees +=
            st.totalCourseFee ?? st.courseTotalFee ?? st.monthlyFee ?? 0;
        }

        const topicTitles: string[] = [];
        const taughtTopicTitles: string[] = [];
        let topicsTotal = 0;
        let topicsTaught = 0;
        for (const c of teachingCourses.values()) {
          for (const t of c.topics) {
            topicsTotal += 1;
            topicTitles.push(t.title);
            if (taughtTopicHits.has(t.id)) {
              topicsTaught += 1;
              taughtTopicTitles.push(t.title);
            }
          }
        }

        const students = [...studentMap.values()];

        return {
          id: u.id,
          name: u.fullName,
          fullName: u.fullName,
          email: u.email,
          role: u.accountType,
          accountType: u.accountType,
          status: u.status,
          designation: u.designation,
          experience: u.experience,
          bio: u.bio,
          phone: u.phone,
          track: u.track,
          profileImage: u.profileImage,
          monthlyFee: u.monthlyFee,
          feeStartDate: u.feeStartDate,
          feeDueDay: u.feeDueDay,
          totalCourseFee: u.totalCourseFee,
          courseDurationMonths: u.courseDurationMonths,
          paymentType: u.paymentType,
          department: u.department?.name ?? null,
          departmentId: u.departmentId,
          batch: u.batch?.code ?? null,
          batchName: u.batch?.name ?? null,
          batchId: u.batchId,
          internshipStart: u.internshipStart?.toISOString().slice(0, 10) ?? null,
          internshipEnd: u.internshipEnd?.toISOString().slice(0, 10) ?? null,
          roles: u.roles.map((r) => r.role.code),
          courses,
          assignedCourses:
            courses.length > 0
              ? courses.map((c) => c.title)
              : Array.from(
                  new Set([
                    ...u.instructedCourses.map((c) => c.title),
                    ...assignedCourseTitles,
                  ])
                ),
          progressPercent,
          pendingEnrollmentRequests: u.enrollmentRequests.length,
          taughtCourses: [...teachingCourses.values()].map((c) => ({
            id: c.id,
            title: c.title,
            batch: c.batch,
            studentCount: c.studentIds.size,
            topicsTotal: c.topics.length,
            topicsTaught: c.topics.filter((t) => taughtTopicHits.has(t.id))
              .length,
          })),
          teachingStats: {
            studentCount: students.length,
            students,
            topicsTotal,
            topicsTaught,
            taughtTopicTitles: taughtTopicTitles.slice(0, 40),
            topicTitles: topicTitles.slice(0, 40),
            totalPaid,
            totalFees,
            remainingFees: Math.max(0, totalFees - totalPaid),
          },
          projects: u.projects,
          invitedAt: u.invitedAt,
          activatedAt: u.activatedAt,
          credentialsSentAt: u.credentialsSentAt,
          credentialsEmailCount: u.credentialsEmailCount,
          hasPassword: Boolean(u.passwordHash),
          lastLoginAt: u.lastLoginAt,
          latestInvitation: u.invitations[0]
            ? {
                id: u.invitations[0].id,
                expiresAt: u.invitations[0].expiresAt,
                usedAt: u.invitations[0].usedAt,
                revokedAt: u.invitations[0].revokedAt,
                sentAt: u.invitations[0].sentAt,
              }
            : null,
          createdAt: u.createdAt,
        };
      }),
    };
  }

  async getById(id: string) {
    const u = await this.prisma.user.findUnique({
      where: { id },
      include: {
        roles: { include: { role: true } },
        department: true,
        batch: true,
        invitations: { orderBy: { createdAt: "desc" }, take: 5 },
        enrollments: {
          orderBy: { enrolledAt: "desc" },
          include: {
            course: {
              select: {
                id: true,
                title: true,
                batchLabel: true,
                instructorId: true,
                monthlyFee: true,
                totalFee: true,
                durationMonths: true,
                instructor: { select: { id: true, fullName: true } },
              },
            },
            teacher: { select: { id: true, fullName: true, email: true } },
          },
        },
      },
    });
    if (!u) throw new NotFoundException("User not found");
    const enrolledCourses = u.enrollments.map((e) => ({
      id: e.course.id,
      courseId: e.course.id,
      title: e.course.title,
      batch: e.course.batchLabel,
      enrolledAt: e.enrolledAt.toISOString().slice(0, 10),
      startDate: e.startDate?.toISOString().slice(0, 10) ?? null,
      status: e.status,
      feeStatus: e.feeStatus,
      paidAmount: e.paidAmount,
      teacherId: e.teacherId ?? e.course.instructorId ?? null,
      teacherName:
        e.teacher?.fullName ?? e.course.instructor?.fullName ?? null,
    }));
    const assignedTeacher =
      u.enrollments.find((e) => e.teacher)?.teacher ?? null;
    return {
      id: u.id,
      name: u.fullName,
      fullName: u.fullName,
      email: u.email,
      role: u.accountType,
      accountType: u.accountType,
      status: u.status,
      designation: u.designation,
      experience: u.experience,
      bio: u.bio,
      phone: u.phone,
      track: u.track,
      profileImage: u.profileImage,
      monthlyFee: u.monthlyFee,
      feeStartDate: u.feeStartDate,
      feeDueDay: u.feeDueDay,
      totalCourseFee: u.totalCourseFee,
      courseDurationMonths: u.courseDurationMonths,
      paymentType: u.paymentType,
      installment1Amount: u.installment1Amount,
      installment2Amount: u.installment2Amount,
      department: u.department?.name ?? null,
      departmentId: u.departmentId,
      batch: u.batch?.code ?? null,
      batchName: u.batch?.name ?? null,
      batchId: u.batchId,
      roles: u.roles.map((r) => r.role.code),
      courses: enrolledCourses,
      enrollments: u.enrollments.map((e) => ({
        id: e.id,
        courseId: e.courseId,
        courseTitle: e.course.title,
        teacherId: e.teacherId,
        status: e.status,
        startDate: e.startDate?.toISOString().slice(0, 10) ?? null,
        enrolledAt: e.enrolledAt.toISOString(),
      })),
      assignedTeacher: assignedTeacher
        ? {
            id: assignedTeacher.id,
            name: assignedTeacher.fullName,
            email: assignedTeacher.email,
          }
        : u.enrollments[0]?.course.instructor
          ? {
              id: u.enrollments[0].course.instructor.id,
              name: u.enrollments[0].course.instructor.fullName,
              email: null,
            }
          : null,
      teacherId:
        assignedTeacher?.id ??
        u.enrollments[0]?.course.instructorId ??
        null,
      invitedAt: u.invitedAt,
      activatedAt: u.activatedAt,
      credentialsSentAt: u.credentialsSentAt,
      credentialsEmailCount: u.credentialsEmailCount,
      hasPassword: Boolean(u.passwordHash),
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
      // Never expose invitation tokenHash (or passwordHash).
      invitations: u.invitations.map((inv) => ({
        id: inv.id,
        expiresAt: inv.expiresAt,
        usedAt: inv.usedAt,
        revokedAt: inv.revokedAt,
        sentAt: inv.sentAt,
      })),
    };
  }

  /**
   * Admin generates a one-time temporary password.
   * Plaintext is returned once (and emailed when mail is configured) — never stored.
   */
  async generateTemporaryPassword(userId: string, actorId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException("User not found");
    if (user.accountType === AccountType.SUPER_ADMIN) {
      throw new ForbiddenException("Cannot reset SUPER_ADMIN via this endpoint");
    }

    const { password: temporaryPassword, fingerprint } =
      await this.generateUniqueCredential();
    const passwordHash = await argon2.hash(temporaryPassword, {
      type: argon2.argon2id,
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          passwordHash,
          passwordFingerprint: fingerprint,
          status: AccountStatus.ACTIVE,
          activatedAt: user.activatedAt ?? new Date(),
        },
      });
      await tx.invitation.updateMany({
        where: {
          userId,
          usedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.passwordResetToken.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: new Date() },
      });
    });

    let emailed = false;
    let emailError: string | undefined;
    try {
      await this.mail.sendTemporaryPassword({
        to: user.email,
        fullName: user.fullName,
        temporaryPassword,
      });
      emailed = true;
    } catch (e) {
      emailError = e instanceof Error ? e.message : "Email delivery failed";
      this.log.warn(
        `Temporary password email failed for ${user.email}: ${emailError}`
      );
    }

    void actorId; // reserved for future audit log
    return {
      userId: user.id,
      email: user.email,
      temporaryPassword,
      emailed,
      emailError,
    };
  }

  private credentialsPayload(
    user: { id: string; fullName: string; email: string; accountType: AccountType },
    password: string
  ) {
    return {
      userId: user.id,
      fullName: user.fullName,
      email: user.email,
      password,
      accountType: user.accountType,
      loginUrl: this.credentialLoginUrl(),
    };
  }

  private mailErrorMessage(e: unknown): string {
    const msg = e instanceof Error ? e.message : "Unknown email error";
    return msg.length > 300 ? `${msg.slice(0, 297)}…` : msg;
  }

  /**
   * Email the admin-reviewed credentials for a user that was just created.
   * Verifies the supplied password still matches the stored Argon2 hash first.
   */
  async sendLoginCredentials(userId: string, password: string, actorId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException("User not found");
    if (user.accountType === AccountType.SUPER_ADMIN) {
      throw new ForbiddenException(
        "Cannot email credentials for a SUPER_ADMIN account"
      );
    }
    if (user.status === AccountStatus.INACTIVE) {
      throw new BadRequestException(
        "This account is suspended. Activate it before sending login credentials."
      );
    }
    if (!user.passwordHash) {
      throw new BadRequestException(
        "This user has no password yet. Reset the password to generate new credentials."
      );
    }
    const plain = (password ?? "").trim();
    if (!plain) {
      throw new BadRequestException("Password is required to send credentials");
    }
    const matches = await argon2.verify(user.passwordHash, plain);
    if (!matches) {
      throw new ConflictException(
        "These credentials are no longer valid. Use Reset password or Resend login credentials to generate a new password."
      );
    }

    try {
      await this.mail.sendLoginCredentials({
        fullName: user.fullName,
        email: user.email,
        password: plain,
        accountType: user.accountType,
        loginUrl: this.credentialLoginUrl(),
      });
    } catch (e) {
      const msg = this.mailErrorMessage(e);
      this.log.error(`Credentials email failed for ${user.email}: ${msg}`);
      throw new BadGatewayException(`Email delivery failed: ${msg}`);
    }

    const sentAt = new Date();
    const nextStatus =
      user.status === AccountStatus.ACTIVE
        ? AccountStatus.ACTIVE
        : AccountStatus.EMAIL_SENT;
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        status: nextStatus,
        credentialsSentAt: sentAt,
        credentialsEmailCount: { increment: 1 },
      },
    });
    this.realtime.emitToAdmins("user:updated", {
      userId: user.id,
      status: nextStatus,
      credentialsSentAt: sentAt.toISOString(),
    });

    void actorId;
    return {
      ok: true,
      emailed: true,
      sentTo: user.email,
      sentAt: sentAt.toISOString(),
      status: nextStatus,
      loginUrl: this.credentialLoginUrl(),
    };
  }

  /**
   * Reset password: generate + save a fresh unique password, then try to email it.
   * The plaintext is returned once to the authorized admin even if email is unavailable.
   */
  async resetCredentials(userId: string, actorId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException("User not found");
    if (user.accountType === AccountType.SUPER_ADMIN) {
      throw new ForbiddenException(
        "Cannot reset SUPER_ADMIN password via this endpoint"
      );
    }
    if (user.status === AccountStatus.INACTIVE) {
      throw new BadRequestException(
        "This account is suspended. Activate it before resetting the password."
      );
    }

    const creds = await this.generateUniqueCredential();
    const passwordHash = await argon2.hash(creds.password, {
      type: argon2.argon2id,
    });
    const isActive = user.status === AccountStatus.ACTIVE;

    // Save first so the password shown to the admin is always the stored one.
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          passwordFingerprint: creds.fingerprint,
          status: isActive ? AccountStatus.ACTIVE : AccountStatus.INVITED,
          invitedAt: isActive ? user.invitedAt : new Date(),
        },
      }),
      this.prisma.invitation.updateMany({
        where: { userId: user.id, usedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.prisma.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      }),
    ]);

    let emailed = false;
    let emailError: string | undefined;
    let sentAt: Date | null = null;
    let nextStatus: AccountStatus = isActive
      ? AccountStatus.ACTIVE
      : AccountStatus.INVITED;
    try {
      await this.mail.sendLoginCredentials({
        fullName: user.fullName,
        email: user.email,
        password: creds.password,
        accountType: user.accountType,
        loginUrl: this.credentialLoginUrl(),
      });
      emailed = true;
      sentAt = new Date();
      nextStatus = isActive ? AccountStatus.ACTIVE : AccountStatus.EMAIL_SENT;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          status: nextStatus,
          credentialsSentAt: sentAt,
          credentialsEmailCount: { increment: 1 },
        },
      });
    } catch (e) {
      emailError = this.mailErrorMessage(e);
      this.log.warn(
        `Password reset email failed for ${user.email}: ${emailError}`
      );
    }

    this.realtime.emitToAdmins("user:updated", {
      userId: user.id,
      status: nextStatus,
      credentialsSentAt: sentAt ? sentAt.toISOString() : null,
    });
    void actorId;
    return {
      user: await this.getById(user.id),
      credentials: this.credentialsPayload(user, creds.password),
      emailed,
      emailError,
      sentAt: sentAt ? sentAt.toISOString() : null,
      status: nextStatus,
    };
  }

  /**
   * Resend login credentials: generate a new password, deliver the email, and
   * only commit the password change once delivery succeeds.
   */
  async resendCredentials(userId: string, actorId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException("User not found");
    if (user.accountType === AccountType.SUPER_ADMIN) {
      throw new ForbiddenException(
        "Cannot resend credentials for a SUPER_ADMIN account"
      );
    }
    if (user.status === AccountStatus.INACTIVE) {
      throw new BadRequestException(
        "This account is suspended. Activate it before resending login credentials."
      );
    }

    const creds = await this.generateUniqueCredential();
    const passwordHash = await argon2.hash(creds.password, {
      type: argon2.argon2id,
    });

    try {
      await this.mail.sendLoginCredentials({
        fullName: user.fullName,
        email: user.email,
        password: creds.password,
        accountType: user.accountType,
        loginUrl: this.credentialLoginUrl(),
      });
    } catch (e) {
      const msg = this.mailErrorMessage(e);
      this.log.error(`Resend credentials failed for ${user.email}: ${msg}`);
      throw new BadGatewayException(`Email delivery failed: ${msg}`);
    }

    const sentAt = new Date();
    const nextStatus =
      user.status === AccountStatus.ACTIVE
        ? AccountStatus.ACTIVE
        : AccountStatus.EMAIL_SENT;
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          passwordFingerprint: creds.fingerprint,
          status: nextStatus,
          credentialsSentAt: sentAt,
          credentialsEmailCount: { increment: 1 },
        },
      }),
      this.prisma.invitation.updateMany({
        where: { userId: user.id, usedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.prisma.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      }),
    ]);

    this.realtime.emitToAdmins("user:updated", {
      userId: user.id,
      status: nextStatus,
      credentialsSentAt: sentAt.toISOString(),
    });
    void actorId;
    return {
      user: await this.getById(user.id),
      credentials: this.credentialsPayload(user, creds.password),
      emailed: true,
      sentAt: sentAt.toISOString(),
      status: nextStatus,
    };
  }

  /** Comprehensive student detail for the admin dashboard. */
  async getStudentDetail(id: string) {
    const u = await this.prisma.user.findUnique({
      where: { id },
      include: {
        roles: { include: { role: true } },
        department: true,
        batch: true,
        enrollments: {
          include: {
            course: {
              include: {
                sections: { include: { topics: true } },
              },
            },
          },
        },
        attendanceRecords: {
          include: { course: true },
          orderBy: { date: "desc" },
          take: 30,
        },
        assignedTasks: {
          include: {
            course: { select: { title: true } },
            createdBy: { select: { fullName: true } },
          },
          orderBy: { createdAt: "desc" },
        },
        feeCases: {
          include: { messages: { orderBy: { createdAt: "asc" } } },
          orderBy: { dueDate: "desc" },
        },
        projects: {
          orderBy: { updatedAt: "desc" },
        },
        instructedCourses: {
          select: {
            id: true,
            title: true,
            batchLabel: true,
            _count: { select: { enrollments: true } },
          },
        },
        staffSchedule: true,
      },
    });
    if (!u) throw new NotFoundException("User not found");

    // Compute topic progress per enrollment
    const progress = await this.prisma.topicProgress.findMany({
      where: { userId: id, completed: true },
      select: { topicId: true },
    });
    const completedIds = new Set(progress.map((p) => p.topicId));

    const enrolledCourses = u.enrollments.map((enr) => {
      const topics = enr.course.sections.flatMap((s) => s.topics);
      const done = topics.filter((t) => completedIds.has(t.id)).length;
      return {
        id: enr.course.id,
        title: enr.course.title,
        category: enr.course.category,
        enrolledAt: enr.enrolledAt.toISOString().slice(0, 10),
        feeStatus: enr.feeStatus,
        paidAmount: enr.paidAmount,
        monthlyFee: enr.course.monthlyFee,
        totalFee: enr.course.totalFee,
        progressPercent: topics.length === 0 ? 0 : Math.round((done / topics.length) * 100),
        topicsDone: done,
        topicsTotal: topics.length,
      };
    });

    const attendance = u.attendanceRecords.map((r) => {
      const checkIn = r.checkInAt;
      const checkOut = r.checkOutAt;
      let durationMinutes: number | null = null;
      if (checkIn && checkOut) {
        durationMinutes = Math.round((checkOut.getTime() - checkIn.getTime()) / 60000);
      }
      return {
        id: r.id,
        date: r.date.toISOString().slice(0, 10),
        checkInAt: checkIn?.toISOString() ?? null,
        checkOutAt: checkOut?.toISOString() ?? null,
        status: r.status,
        autoCheckout: r.autoCheckout,
        durationMinutes,
        shiftStart: r.shiftStart,
        shiftEnd: r.shiftEnd,
        courseTitle: r.course?.title ?? null,
      };
    });

    const tasks = u.assignedTasks.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      status: t.status,
      courseTitle: t.course?.title ?? null,
      assignedBy: t.createdBy?.fullName ?? null,
      dueAt: t.dueAt?.toISOString() ?? null,
      submittedAt: t.submittedAt?.toISOString() ?? null,
      reviewStatus: t.reviewStatus,
      feedback: t.feedback,
      createdAt: t.createdAt.toISOString(),
    }));

    const fees = u.feeCases.map((f) => ({
      id: f.id,
      courseTitle: f.courseTitle,
      month: f.month,
      amount: f.amount,
      status: f.status,
      dueDate: f.dueDate.toISOString().slice(0, 10),
      monthlyFee: f.monthlyFee,
      paymentSubmittedAt: f.paymentSubmittedAt?.toISOString() ?? null,
      rejectionReason: f.rejectionReason,
      messages: f.messages.map((m) => ({
        id: m.id,
        senderName: m.senderName,
        senderRole: m.senderRole,
        text: m.text,
        hasScreenshot: m.hasScreenshot,
        sentAt: m.createdAt.toISOString(),
      })),
    }));

    const outstandingAmount = u.feeCases
      .filter((f) => f.status !== "PAID")
      .reduce((sum, f) => sum + f.amount, 0);

    // Today's attendance summary
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayRecord = u.attendanceRecords.find((r) => {
      const rDate = new Date(r.date);
      rDate.setHours(0, 0, 0, 0);
      return rDate.getTime() === today.getTime();
    });

    return {
      id: u.id,
      name: u.fullName,
      fullName: u.fullName,
      email: u.email,
      role: u.accountType,
      accountType: u.accountType,
      status: u.status,
      designation: u.designation,
      phone: u.phone,
      track: u.track,
      profileImage: u.profileImage,
      department: u.department?.name ?? null,
      batch: u.batch?.code ?? null,
      roles: u.roles.map((r) => r.role.code),
      createdAt: u.createdAt,
      monthlyFee: u.monthlyFee,
      feeStartDate: u.feeStartDate,
      feeDueDay: u.feeDueDay,
      // Sections
      personalInfo: {
        name: u.fullName,
        email: u.email,
        phone: u.phone,
        status: u.status,
        designation: u.designation,
        track: u.track,
        department: u.department?.name ?? null,
        batch: u.batch?.code ?? null,
        profileImage: u.profileImage,
        createdAt: u.createdAt.toISOString().slice(0, 10),
        internshipStart: u.internshipStart?.toISOString().slice(0, 10) ?? null,
        internshipEnd: u.internshipEnd?.toISOString().slice(0, 10) ?? null,
      },
      internshipStart: u.internshipStart?.toISOString().slice(0, 10) ?? null,
      internshipEnd: u.internshipEnd?.toISOString().slice(0, 10) ?? null,
      enrolledCourses,
      attendanceHistory: attendance,
      assignments: tasks,
      feeHistory: fees,
      outstandingAmount,
      projects: u.projects.map((p) => ({
        id: p.id,
        title: p.title,
        description: p.description,
        techStack: p.techStack,
        status: p.status,
        progressPercent: p.progressPercent,
        deadline: p.deadline?.toISOString().slice(0, 10) ?? null,
      })),
      taughtCourses: u.instructedCourses.map((c) => ({
        id: c.id,
        title: c.title,
        batch: c.batchLabel,
        enrolledCount: c._count.enrollments,
      })),
      todayAttendance: todayRecord
        ? {
            checkInAt: todayRecord.checkInAt?.toISOString() ?? null,
            checkOutAt: todayRecord.checkOutAt?.toISOString() ?? null,
            status: todayRecord.status,
            autoCheckout: todayRecord.autoCheckout,
          }
        : null,
      schedule: u.staffSchedule
        ? { startTime: u.staffSchedule.startTime, endTime: u.staffSchedule.endTime }
        : null,
    };
  }

  /**
   * Admin-only account creation. The server always generates a unique
   * F4vision_ password (Argon2id hash + uniqueness fingerprint) and immediately
   * emails the login credentials to the new user. The plaintext is returned
   * once in the creation response so the admin can review it or resend it.
   */
  async create(dto: CreateUserDto, createdById?: string) {
    if (dto.accountType === AccountType.SUPER_ADMIN) {
      throw new BadRequestException("Cannot create SUPER_ADMIN via this endpoint");
    }

    const email = dto.email.toLowerCase().trim();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException("An account with this email already exists");
    }

    const role = await this.prisma.role.findUnique({
      where: { code: this.roleCodeFor(dto.accountType) },
    });
    if (!role) throw new BadRequestException("Role missing — run seed");

    const { password, fingerprint } = await this.generateUniqueCredential();
    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
    });

    const user = await this.prisma.user.create({
      data: {
        fullName: dto.fullName.trim(),
        email,
        passwordHash,
        passwordFingerprint: fingerprint,
        accountType: dto.accountType,
        // Created – Email Pending until the admin sends the credentials email.
        status: AccountStatus.INVITED,
        designation: dto.designation,
        experience: dto.experience?.trim() || null,
        bio: dto.bio?.trim() || null,
        phone: dto.phone?.trim() || null,
        track: dto.track,
        departmentId: dto.departmentId,
        batchId: dto.batchId,
        internshipStart: dto.internshipStart
          ? new Date(dto.internshipStart)
          : null,
        internshipEnd: dto.internshipEnd
          ? new Date(dto.internshipEnd)
          : null,
        monthlyFee: dto.monthlyFee,
        totalCourseFee: dto.totalCourseFee,
        courseDurationMonths: dto.courseDurationMonths,
        paymentType: dto.paymentType,
        installment1Amount: dto.installment1Amount,
        installment2Amount: dto.installment2Amount,
        feeStartDate: dto.feeStartDate ? new Date(dto.feeStartDate) : null,
        feeDueDay: dto.feeDueDay ?? 5,
        createdById,
        invitedAt: new Date(),
        activatedAt: null,
        roles: { create: { roleId: role.id } },
      },
    });

    // Courses / teachers only apply to student accounts — staff and interns
    // must never be enrolled as students.
    const isStudent = dto.accountType === AccountType.STUDENT;
    const teacherId = isStudent
      ? await this.resolveTeacherId(dto.teacherId)
      : null;
    const enrollmentDate = dto.enrollmentStartDate
      ? new Date(dto.enrollmentStartDate)
      : null;
    const startDate = dto.courseStartDate
      ? new Date(dto.courseStartDate)
      : null;
    const courseIds = isStudent
      ? Array.from(
          new Set(
            (dto.courseIds ?? []).filter(
              (x) => typeof x === "string" && x.trim()
            )
          )
        )
      : [];
    const dueDay = dto.feeDueDay ?? 5;
    for (const courseId of courseIds) {
      const course = await this.prisma.course.findUnique({
        where: { id: courseId },
      });
      if (!course) continue;
      await this.prisma.enrollment.create({
        data: {
          userId: user.id,
          courseId,
          teacherId,
          status: dto.enrollmentStatus ?? EnrollmentStatus.ACTIVE,
          startDate,
          ...(enrollmentDate ? { enrolledAt: enrollmentDate } : {}),
        },
      });
      await this.prisma.enrollmentRequest.upsert({
        where: { userId_courseId: { userId: user.id, courseId } },
        update: {
          status: "APPROVED",
          reviewedAt: new Date(),
          adminNote: "Assigned on user create",
        },
        create: {
          userId: user.id,
          courseId,
          status: "APPROVED",
          reviewedAt: new Date(),
          adminNote: "Assigned on user create",
        },
      });
      const amount = dto.monthlyFee ?? course.monthlyFee;
      await this.seedInitialFeeCase(
        user.id,
        course,
        amount,
        dueDay,
        dto.feeStartDate ?? enrollmentDate
      );
    }
    if (isStudent && courseIds.length) {
      await this.notifications.notifyUser({
        userId: user.id,
        title: "Courses assigned",
        body: `${courseIds.length} course${courseIds.length > 1 ? "s" : ""} assigned to your account. Open the app to view your classes.`,
        type: NotificationType.GENERAL,
        data: { event: "enrollment_assigned", courseId: courseIds[0] },
      });
    }
    if (teacherId) {
      await this.notifications.notifyUser({
        userId: teacherId,
        title: "New student assigned",
        body: `${user.fullName} has been assigned to you.`,
        type: NotificationType.GENERAL,
        data: {
          event: "student_assigned",
          studentId: user.id,
        },
      });
      this.realtime.emitToUser(teacherId, "teaching:updated", {
        event: "student_assigned",
        studentId: user.id,
      });
    }
    if (isStudent && courseIds.length) {
      this.realtime.emitToAdmins("enrollment:updated", {
        userId: user.id,
        action: "assigned",
      });
    }

    this.realtime.emitToAdmins("user:created", {
      userId: user.id,
      fullName: user.fullName,
      email: user.email,
      accountType: user.accountType,
      status: user.status,
    });

    // Send the login credentials email right away so an added user never sits
    // in "Email Pending" unless delivery actually failed.
    let emailed = false;
    let emailError: string | undefined;
    let sentAt: Date | null = null;
    let status: AccountStatus = AccountStatus.INVITED;
    try {
      await this.mail.sendLoginCredentials({
        fullName: user.fullName,
        email: user.email,
        password,
        accountType: user.accountType,
        loginUrl: this.credentialLoginUrl(),
      });
      emailed = true;
      sentAt = new Date();
      status = AccountStatus.EMAIL_SENT;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          status,
          credentialsSentAt: sentAt,
          credentialsEmailCount: { increment: 1 },
        },
      });
      this.realtime.emitToAdmins("user:updated", {
        userId: user.id,
        status,
        credentialsSentAt: sentAt.toISOString(),
      });
    } catch (e) {
      emailError = this.mailErrorMessage(e);
      this.log.error(
        `Credentials email failed for ${user.email}: ${emailError}`
      );
    }

    return {
      user: await this.getById(user.id),
      credentials: this.credentialsPayload(user, password),
      emailed,
      emailError,
      sentAt: sentAt ? sentAt.toISOString() : null,
      status,
    };
  }

  /** Mobile/self profile — photo + phone only. */
  async updateSelf(
    userId: string,
    data: { profileImage?: string | null; phone?: string }
  ) {
    const existing = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) throw new NotFoundException("User not found");

    let profileImage = data.profileImage;
    if (typeof profileImage === "string" && profileImage.length > 2_500_000) {
      throw new BadRequestException("Photo too large — use a smaller image");
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(profileImage !== undefined ? { profileImage } : {}),
        ...(data.phone !== undefined
          ? { phone: data.phone?.trim() || null }
          : {}),
      },
    });
    const updated = await this.getById(userId);
    const payload = this.userEventPayload(updated);
    if (profileImage !== undefined) {
      this.realtime.emitToAdmins("profile:updated", {
        userId,
        profileImage: updated.profileImage ?? null,
        name: updated.name,
      });
      this.realtime.emitToAdmins("user:updated", payload);
    }
    // Keep the user's own devices in sync (name/photo/phone).
    this.realtime.emitToUser(userId, "user:updated", payload);
    this.realtime.emitToUser(userId, "profile:updated", {
      userId,
      profileImage: updated.profileImage ?? null,
      name: updated.name,
      phone: updated.phone ?? null,
    });
    return updated;
  }

  async update(
    id: string,
    dto: UpdateUserDto,
    actor?: { sub: string; accountType?: string; roles?: string[] },
  ) {
    const existing = await this.prisma.user.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("User not found");

    if (dto.email) {
      const email = dto.email.toLowerCase().trim();
      const clash = await this.prisma.user.findFirst({
        where: { email, NOT: { id } },
      });
      if (clash) throw new ConflictException("Email already registered");
    }

    if (dto.accountType === AccountType.SUPER_ADMIN) {
      throw new BadRequestException("Cannot set SUPER_ADMIN via this endpoint");
    }

    const nextAccountType = dto.accountType ?? existing.accountType;
    const isStudentAccount = nextAccountType === AccountType.STUDENT;
    if (
      !isStudentAccount &&
      dto.teacherId !== undefined &&
      (dto.teacherId ?? "").trim()
    ) {
      throw new BadRequestException(
        "Teachers can only be assigned to student accounts"
      );
    }
    if (
      !isStudentAccount &&
      Array.isArray(dto.courseIds) &&
      dto.courseIds.some((x) => typeof x === "string" && x.trim())
    ) {
      throw new BadRequestException(
        "Courses can only be assigned to student accounts"
      );
    }
    const requestedTeacherId =
      dto.teacherId !== undefined && isStudentAccount
        ? await this.resolveTeacherId(dto.teacherId)
        : undefined;

    // Teachers/staff cannot escalate or demote roles — admin only.
    if (
      dto.accountType &&
      dto.accountType !== existing.accountType &&
      actor &&
      !canChangeAccountType(actor)
    ) {
      throw new ForbiddenException("Only admin can change account type");
    }

    const data: Prisma.UserUpdateInput = {};
    if (dto.fullName !== undefined) data.fullName = dto.fullName.trim();
    if (dto.email !== undefined) data.email = dto.email.toLowerCase().trim();
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.designation !== undefined) data.designation = dto.designation;
    if (dto.experience !== undefined) {
      data.experience = dto.experience?.trim() || null;
    }
    if (dto.bio !== undefined) data.bio = dto.bio?.trim() || null;
    if (dto.phone !== undefined) data.phone = dto.phone?.trim() || null;
    if (dto.track !== undefined) data.track = dto.track?.trim() || null;
    if (dto.profileImage !== undefined) data.profileImage = dto.profileImage;
    if (dto.monthlyFee !== undefined) data.monthlyFee = dto.monthlyFee;
    if (dto.paymentType !== undefined) data.paymentType = dto.paymentType;
    if (dto.installment1Amount !== undefined) {
      data.installment1Amount = dto.installment1Amount;
    }
    if (dto.installment2Amount !== undefined) {
      data.installment2Amount = dto.installment2Amount;
    }
    if (dto.courseDurationMonths !== undefined) {
      data.courseDurationMonths = dto.courseDurationMonths;
    }
    if (dto.totalCourseFee !== undefined) {
      data.totalCourseFee = dto.totalCourseFee;
    }
    if (dto.internshipStart !== undefined) {
      data.internshipStart = dto.internshipStart
        ? new Date(dto.internshipStart)
        : null;
    }
    if (dto.internshipEnd !== undefined) {
      data.internshipEnd = dto.internshipEnd
        ? new Date(dto.internshipEnd)
        : null;
    }
    if (dto.feeStartDate !== undefined) {
      data.feeStartDate = dto.feeStartDate ? new Date(dto.feeStartDate) : null;
    }
    if (dto.feeDueDay !== undefined) data.feeDueDay = dto.feeDueDay;
    if (dto.departmentId !== undefined) {
      data.department = dto.departmentId
        ? { connect: { id: dto.departmentId } }
        : { disconnect: true };
    }
    if (dto.batchId !== undefined) {
      data.batch = dto.batchId
        ? { connect: { id: dto.batchId } }
        : { disconnect: true };
    }
    const passwordPlain = dto.password?.trim() || "";
    const passwordChanged = passwordPlain.length > 0;
    if (passwordChanged) {
      if (passwordPlain.length < 8) {
        throw new BadRequestException("Password must be at least 8 characters");
      }
      data.passwordHash = await argon2.hash(passwordPlain, {
        type: argon2.argon2id,
      });
      const fingerprint = this.fingerprintFor(passwordPlain);
      const clash = await this.prisma.user.findUnique({
        where: { passwordFingerprint: fingerprint },
        select: { id: true },
      });
      if (clash && clash.id !== id) {
        throw new BadRequestException(
          "This password is already in use by another account. Please choose a different password."
        );
      }
      data.passwordFingerprint = fingerprint;
      // Admin-set password is the login source of truth — activate so sign-in works.
      if (existing.status !== AccountStatus.ACTIVE) {
        data.status = AccountStatus.ACTIVE;
        data.activatedAt = existing.activatedAt ?? new Date();
      }
    }

    if (dto.accountType && dto.accountType !== existing.accountType) {
      data.accountType = dto.accountType;
      const role = await this.prisma.role.findUnique({
        where: { code: this.roleCodeFor(dto.accountType) },
      });
      if (role) {
        await this.prisma.userRole.deleteMany({ where: { userId: id } });
        await this.prisma.userRole.create({
          data: { userId: id, roleId: role.id },
        });
      }
    }

    await this.prisma.user.update({ where: { id }, data });

    const accountTypeChanged =
      dto.accountType !== undefined && dto.accountType !== existing.accountType;
    if (accountTypeChanged && !isStudentAccount) {
      // Role changed away from STUDENT: student-only enrollments no longer apply.
      await this.prisma.$transaction([
        this.prisma.enrollment.deleteMany({ where: { userId: id } }),
        this.prisma.enrollmentRequest.deleteMany({ where: { userId: id } }),
      ]);
      this.realtime.emitToAdmins("enrollment:updated", {
        userId: id,
        action: "role_changed",
      });
    }

    if (dto.status === AccountStatus.INACTIVE) {
      // Suspension must end active sessions immediately.
      await this.prisma.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    if (passwordChanged) {
      // Drop old sessions + open invites/reset tokens so the new password is authoritative.
      await this.prisma.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.prisma.invitation.updateMany({
        where: { userId: id, usedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.prisma.passwordResetToken.updateMany({
        where: { userId: id, usedAt: null },
        data: { usedAt: new Date() },
      });
    }

    type EnrollmentNotice = {
      userId: string;
      event: string;
      title: string;
      body: string;
      data: Record<string, string>;
    };
    const enrollmentEvents: EnrollmentNotice[] = [];
    const affectedTeacherIds = new Set<string>();
    const studentName =
      (typeof data.fullName === "string" && data.fullName) ||
      existing.fullName;

    if (isStudentAccount && dto.courseIds !== undefined) {
      const wanted = Array.from(
        new Set(dto.courseIds.filter((x) => typeof x === "string" && x.trim()))
      );
      const current = await this.prisma.enrollment.findMany({
        where: { userId: id },
        select: { courseId: true, teacherId: true },
      });
      const currentIds = new Set(current.map((c) => c.courseId));
      const wantedSet = new Set(wanted);
      const toRemove = [...currentIds].filter((cid) => !wantedSet.has(cid));
      const toAdd = wanted.filter((cid) => !currentIds.has(cid));
      const addedCourseTitles: string[] = [];
      if (toRemove.length) {
        const removedCourses = await this.prisma.course.findMany({
          where: { id: { in: toRemove } },
          select: { id: true, title: true },
        });
        await this.prisma.enrollment.deleteMany({
          where: { userId: id, courseId: { in: toRemove } },
        });
        for (const c of removedCourses) {
          enrollmentEvents.push({
            userId: id,
            event: "course_removed",
            title: "Course removed",
            body: `${c.title} was removed from your courses.`,
            data: { event: "course_removed", courseId: c.id },
          });
        }
      }
      for (const courseId of toAdd) {
        const course = await this.prisma.course.findUnique({
          where: { id: courseId },
        });
        if (!course) continue;
        await this.prisma.enrollment.create({
          data: {
            userId: id,
            courseId,
            teacherId: requestedTeacherId ?? null,
            status: dto.enrollmentStatus ?? EnrollmentStatus.ACTIVE,
            startDate: dto.courseStartDate
              ? new Date(dto.courseStartDate)
              : null,
            ...(dto.enrollmentStartDate
              ? { enrolledAt: new Date(dto.enrollmentStartDate) }
              : {}),
          },
        });
        await this.prisma.enrollmentRequest.upsert({
          where: { userId_courseId: { userId: id, courseId } },
          update: {
            status: "APPROVED",
            reviewedAt: new Date(),
            adminNote: "Assigned by admin",
          },
          create: {
            userId: id,
            courseId,
            status: "APPROVED",
            reviewedAt: new Date(),
            adminNote: "Assigned by admin",
          },
        });
        const amount =
          existing.monthlyFee ??
          (typeof dto.monthlyFee === "number" ? dto.monthlyFee : null) ??
          course.monthlyFee;
        await this.seedInitialFeeCase(
          id,
          course,
          amount,
          existing.feeDueDay ?? 5,
          existing.feeStartDate ?? null
        );
        enrollmentEvents.push({
          userId: id,
          event: "course_assigned",
          title: "New course assigned",
          body: `You have been enrolled in ${course.title}.`,
          data: { event: "course_assigned", courseId: course.id },
        });
        addedCourseTitles.push(course.title);
      }
      if (requestedTeacherId && addedCourseTitles.length) {
        this.realtime.emitToUser(requestedTeacherId, "teaching:updated", {
          event: "student_assigned",
          studentId: id,
        });
        await this.notifications.notifyUser({
          userId: requestedTeacherId,
          title: "New student assigned",
          body: `${studentName} was enrolled in ${addedCourseTitles.join(", ")}.`,
          type: NotificationType.GENERAL,
          data: { event: "student_assigned", studentId: id },
        });
      }
    }

    if (isStudentAccount && requestedTeacherId !== undefined) {
      const current = await this.prisma.enrollment.findMany({
        where: { userId: id },
        select: {
          teacherId: true,
          course: { select: { instructorId: true } },
        },
      });
      const changes = current.filter((row) => {
        const before = row.teacherId ?? row.course.instructorId ?? null;
        const after = requestedTeacherId ?? row.course.instructorId ?? null;
        return before !== after;
      });
      if (changes.length > 0) {
        for (const row of current) {
          const before = row.teacherId ?? row.course.instructorId ?? null;
          const after = requestedTeacherId ?? row.course.instructorId ?? null;
          if (before === after) continue;
          if (before) affectedTeacherIds.add(before);
        }
        await this.prisma.enrollment.updateMany({
          where: { userId: id },
          data: { teacherId: requestedTeacherId },
        });
        const teacher = requestedTeacherId
          ? await this.prisma.user.findUnique({
              where: { id: requestedTeacherId },
              select: { fullName: true },
            })
          : null;
        enrollmentEvents.push({
          userId: id,
          event: "teacher_assigned",
          title: requestedTeacherId ? "Teacher assigned" : "Teacher updated",
          body: requestedTeacherId
            ? `${teacher?.fullName ?? "A teacher"} has been assigned to you.`
            : "Your assigned teacher has been updated.",
          data: {
            event: "teacher_assigned",
            teacherId: requestedTeacherId ?? "",
          },
        });
        if (requestedTeacherId) {
          this.realtime.emitToUser(requestedTeacherId, "teaching:updated", {
            event: "student_assigned",
            studentId: id,
          });
          await this.notifications.notifyUser({
            userId: requestedTeacherId,
            title: "New student assigned",
            body: `${studentName} has been assigned to you.`,
            type: NotificationType.GENERAL,
            data: { event: "student_assigned", studentId: id },
          });
        }
      }
    }

    if (isStudentAccount && dto.enrollmentStatus !== undefined) {
      await this.prisma.enrollment.updateMany({
        where: { userId: id },
        data: { status: dto.enrollmentStatus },
      });
      enrollmentEvents.push({
        userId: id,
        event: "enrollment_status",
        title: "Enrollment status updated",
        body: `Your enrollment status is now ${dto.enrollmentStatus}.`,
        data: {
          event: "enrollment_status",
          status: dto.enrollmentStatus,
        },
      });
    }

    if (isStudentAccount && dto.courseStartDate !== undefined) {
      await this.prisma.enrollment.updateMany({
        where: { userId: id },
        data: {
          startDate: dto.courseStartDate
            ? new Date(dto.courseStartDate)
            : null,
        },
      });
    }
    if (isStudentAccount && dto.enrollmentStartDate !== undefined) {
      await this.prisma.enrollment.updateMany({
        where: { userId: id },
        data: {
          enrolledAt: dto.enrollmentStartDate
            ? new Date(dto.enrollmentStartDate)
            : new Date(),
        },
      });
    }

    for (const ev of enrollmentEvents) {
      await this.notifications.notifyUser({
        userId: ev.userId,
        title: ev.title,
        body: ev.body,
        type: NotificationType.GENERAL,
        data: ev.data,
      });
      this.realtime.emitToUser(ev.userId, "enrollment:updated", {
        userId: ev.userId,
        ...ev.data,
      });
      if (
        (ev.event === "course_assigned" ||
          ev.event === "course_removed") &&
        ev.data.courseId
      ) {
        this.realtime.emitToUser(ev.userId, "course_updated", {
          courseId: ev.data.courseId,
          event: ev.event,
        });
      }
    }
    if (enrollmentEvents.length) {
      this.realtime.emitToAdmins("enrollment:updated", {
        userId: id,
        action: "updated",
      });
      this.realtime.emitToAdmins("fees:updated", { studentId: id });
      this.realtime.emitToUser(id, "fees:updated", { studentId: id });
    }
    if (affectedTeacherIds.size) {
      for (const tid of affectedTeacherIds) {
        this.realtime.emitToUser(tid, "teaching:updated", {
          event: "teacher_reassigned",
          studentId: id,
        });
        if (tid !== requestedTeacherId) {
          await this.notifications.notifyUser({
            userId: tid,
            title: "Student reassigned",
            body: `${studentName} is no longer assigned to you.`,
            type: NotificationType.GENERAL,
            data: { event: "student_unassigned", studentId: id },
          });
        }
      }
    }

    const fresh = await this.getById(id);
    if (dto.status !== undefined && dto.status !== existing.status) {
      this.realtime.emitToAdmins("user:updated", {
        userId: id,
        status: dto.status,
      });
    }
    const profileTouched =
      dto.fullName !== undefined ||
      dto.email !== undefined ||
      dto.phone !== undefined ||
      dto.track !== undefined ||
      dto.designation !== undefined ||
      dto.experience !== undefined ||
      dto.bio !== undefined ||
      dto.profileImage !== undefined ||
      dto.batchId !== undefined ||
      dto.departmentId !== undefined ||
      dto.accountType !== undefined ||
      dto.status !== undefined;
    if (profileTouched) {
      const payload = this.userEventPayload(fresh);
      this.realtime.emitToUser(id, "user:updated", payload);
      this.realtime.emitToUser(id, "profile:updated", {
        userId: id,
        name: fresh.name,
        fullName: fresh.fullName,
        profileImage: fresh.profileImage ?? null,
        phone: fresh.phone ?? null,
        accountType: fresh.accountType,
        status: fresh.status,
      });
      this.realtime.emitToAdmins("user:updated", payload);
    }

    return fresh;
  }

  async resendInvitation(id: string, createdById?: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException("User not found");
    if (user.status === AccountStatus.ACTIVE && user.passwordHash) {
      throw new BadRequestException("User already activated");
    }

    const { token, expiresAt } = await this.createInvitation(user.id, createdById);
    await this.prisma.user.update({
      where: { id },
      data: { status: AccountStatus.INVITED, invitedAt: new Date() },
    });
    await this.mail.sendInvitation({
      fullName: user.fullName,
      email: user.email,
      accountType: user.accountType,
      invitationLink: this.invitationLink(token),
    });

    return { ok: true, expiresAt };
  }

  /**
   * Hard-delete a user and all account-owned data.
   * Login with that email/password will fail afterwards (user row gone).
   */
  async purgeUser(
    id: string,
    opts: { actorId: string; selfRequested: boolean }
  ) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException("User not found");

    if (user.accountType === AccountType.SUPER_ADMIN) {
      const adminCount = await this.prisma.user.count({
        where: { accountType: AccountType.SUPER_ADMIN },
      });
      if (adminCount <= 1) {
        throw new BadRequestException(
          "Cannot delete the last super admin account"
        );
      }
      if (opts.selfRequested) {
        throw new ForbiddenException(
          "Super admin cannot self-delete from the app"
        );
      }
    }

    const label = `${user.fullName} (${user.email})`;
    const accountType = user.accountType;

    if (opts.selfRequested) {
      await this.notifications.notifyAdmins({
        title: "Account deleted",
        body: `${label} deleted their account from the app. All of their data was removed.`,
        type: NotificationType.SYSTEM,
        data: {
          kind: "ACCOUNT_DELETED",
          email: user.email,
          accountType,
        },
      });
    } else if (opts.actorId !== id) {
      await this.notifications.notifyAdmins({
        title: "User removed by admin",
        body: `${label} was permanently deleted from the dashboard.`,
        type: NotificationType.SYSTEM,
        data: {
          kind: "ACCOUNT_DELETED",
          email: user.email,
          accountType,
          byAdminId: opts.actorId,
        },
      });
    }

    await this.prisma.$transaction(async (tx) => {
      // Break non-cascade FKs first
      await tx.user.updateMany({
        where: { createdById: id },
        data: { createdById: null },
      });
      await tx.feeMessage.updateMany({
        where: { senderId: id },
        data: { senderId: null },
      });
      await tx.taskMessage.updateMany({
        where: { senderId: id },
        data: { senderId: null },
      });
      await tx.chatMessage.updateMany({
        where: { senderId: id },
        data: { senderId: null },
      });
      await tx.task.updateMany({
        where: { createdById: id },
        data: { createdById: null },
      });
      await tx.project.updateMany({
        where: { createdById: id },
        data: { createdById: null },
      });

      // Remove tasks assigned to this user (their work items)
      await tx.taskMessage.deleteMany({
        where: { task: { assigneeId: id } },
      });
      await tx.task.deleteMany({ where: { assigneeId: id } });

      // Cascades: roles, invitations, enrollments, progress, attendance,
      // fee cases (+ messages), projects, tickets, surveys, chats, FCM, notifications
      await tx.user.delete({ where: { id } });
    });

    return { ok: true, deletedId: id, email: user.email };
  }
}
