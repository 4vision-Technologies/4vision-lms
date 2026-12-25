import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";
import { AuthUser, CurrentUser } from "../common/decorators/current-user.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { RolesGuard } from "../common/guards/roles.guard";
import { CoursesService } from "./courses.service";

@Controller("courses")
@UseGuards(JwtAuthGuard, RolesGuard)
export class CoursesController {
  constructor(private readonly courses: CoursesService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query("all") all?: string
  ) {
    const isStaff = ["SUPER_ADMIN", "STAFF"].includes(user.accountType);
    const publishedOnly = all !== "1" || !isStaff;
    return this.courses.list(user.sub, publishedOnly, {
      includeOutline: isStaff && !publishedOnly,
    });
  }

  /** Teacher/staff: courses they instruct + enrolled students. */
  @Get("teaching/mine")
  @Roles("SUPER_ADMIN", "STAFF")
  myTeaching(@CurrentUser() user: AuthUser) {
    return this.courses.listTeachingRoster(user.sub, user.accountType);
  }

  /** Dynamic course categories from the database. */
  @Get("categories")
  categories() {
    return this.courses.categories();
  }

  /** Admin: list enrollment requests (optional courseId / status filters). */
  @Get("enrollment-requests")
  @Roles("SUPER_ADMIN", "STAFF")
  listEnrollmentRequests(
    @Query("courseId") courseId?: string,
    @Query("status") status?: string
  ) {
    return this.courses.listEnrollmentRequests(courseId, status);
  }

  @Get(":id/students")
  @Roles("SUPER_ADMIN", "STAFF")
  enrolledStudents(@Param("id") id: string) {
    return this.courses.listEnrolledStudents(id);
  }

  /** Admin: enroll a student directly from the course roster. */
  @Post(":id/students")
  @Roles("SUPER_ADMIN", "STAFF")
  addStudent(
    @Param("id") id: string,
    @Body()
    body: {
      studentId?: string;
      teacherId?: string | null;
      status?: string | null;
      startDate?: string | null;
      enrolledAt?: string | null;
    }
  ) {
    return this.courses.addStudentToCourse(id, body);
  }

  /** Admin: change a student's teacher/status/dates on one course. */
  @Patch(":id/students/:studentId")
  @Roles("SUPER_ADMIN", "STAFF")
  updateStudent(
    @Param("id") id: string,
    @Param("studentId") studentId: string,
    @Body()
    body: {
      teacherId?: string | null;
      status?: string | null;
      startDate?: string | null;
      enrolledAt?: string | null;
    }
  ) {
    return this.courses.updateStudentEnrollment(id, studentId, body);
  }

  /** PUT alias for full update semantics. */
  @Put(":id/students/:studentId")
  @Roles("SUPER_ADMIN", "STAFF")
  updateStudentPut(
    @Param("id") id: string,
    @Param("studentId") studentId: string,
    @Body()
    body: {
      teacherId?: string | null;
      status?: string | null;
      startDate?: string | null;
      enrolledAt?: string | null;
    }
  ) {
    return this.courses.updateStudentEnrollment(id, studentId, body);
  }

  /** Admin: remove a student from this course. */
  @Delete(":id/students/:studentId")
  @Roles("SUPER_ADMIN", "STAFF")
  removeStudent(
    @Param("id") id: string,
    @Param("studentId") studentId: string
  ) {
    return this.courses.removeStudentFromCourse(id, studentId);
  }

  @Get(":id")
  get(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    const isStaff = ["SUPER_ADMIN", "STAFF"].includes(user.accountType);
    return this.courses.get(id, user.sub, { includeOutline: isStaff });
  }

  /**
   * Get course content with enrollment-based access control.
   * Non-enrolled users receive only public info (no outline/lessons).
   */
  @Get(":id/content")
  getContent(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.courses.getContent(id, user.sub);
  }

  /** Check enrollment status for the current user. */
  @Get(":id/enrollment")
  checkEnrollment(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.courses.checkEnrollment(user.sub, id);
  }

  /**
   * Submit enrollment REQUEST (does not auto-enroll).
   * Blocked when course.allowEnrollmentRequests is false.
   */
  @Post(":id/enroll")
  enroll(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Body() body?: { note?: string }
  ) {
    return this.courses.enroll(user.sub, id, body?.note);
  }

  @Post(":id/enrollment-requests")
  requestEnrollment(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Body() body?: { note?: string }
  ) {
    return this.courses.requestEnrollment(user.sub, id, body?.note);
  }

  @Post("enrollment-requests/:requestId/approve")
  @Roles("SUPER_ADMIN", "STAFF")
  approveRequest(
    @Param("requestId") requestId: string,
    @CurrentUser() user: AuthUser,
    @Body() body?: { adminNote?: string }
  ) {
    return this.courses.reviewEnrollmentRequest(
      requestId,
      user.sub,
      "APPROVE",
      body?.adminNote
    );
  }

  @Post("enrollment-requests/:requestId/reject")
  @Roles("SUPER_ADMIN", "STAFF")
  rejectRequest(
    @Param("requestId") requestId: string,
    @CurrentUser() user: AuthUser,
    @Body() body?: { adminNote?: string }
  ) {
    return this.courses.reviewEnrollmentRequest(
      requestId,
      user.sub,
      "REJECT",
      body?.adminNote
    );
  }

  @Post("topics/:topicId/progress")
  toggleTopic(
    @Param("topicId") topicId: string,
    @CurrentUser() user: AuthUser,
    @Body() body: { completed?: boolean }
  ) {
    return this.courses.toggleTopic(user.sub, topicId, body.completed !== false);
  }

  @Post()
  @Roles("SUPER_ADMIN", "STAFF")
  create(
    @CurrentUser() user: AuthUser,
    @Body() body: Record<string, unknown>
  ) {
    return this.courses.create(body as never, {
      sub: user.sub,
      accountType: user.accountType,
    });
  }

  @Patch(":id")
  @Roles("SUPER_ADMIN", "STAFF")
  update(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: Record<string, unknown>
  ) {
    return this.courses.update(id, body as never, {
      sub: user.sub,
      accountType: user.accountType,
    });
  }

  @Put(":id")
  @Roles("SUPER_ADMIN", "STAFF")
  updatePut(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: Record<string, unknown>
  ) {
    return this.courses.update(id, body as never, {
      sub: user.sub,
      accountType: user.accountType,
    });
  }

  @Delete(":id")
  @Roles("SUPER_ADMIN", "STAFF")
  remove(@Param("id") id: string, @CurrentUser() user: AuthUser) {
    return this.courses.remove(id, {
      sub: user.sub,
      accountType: user.accountType,
    });
  }
}
