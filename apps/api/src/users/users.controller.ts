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
import { CreateUserDto, ListUsersQueryDto, SendCredentialsDto, UpdateUserDto } from "./users.dto";
import { UsersService } from "./users.service";

@Controller("users")
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @Roles("SUPER_ADMIN", "STAFF")
  list(@Query() query: ListUsersQueryDto) {
    return this.users.list(query);
  }

  /** Batches for student assignment dropdowns. */
  @Get("meta/batches")
  @Roles("SUPER_ADMIN", "STAFF")
  listBatches() {
    return this.users.listBatches();
  }

  /** Self hard-delete — any signed-in app user. */
  @Delete("me")
  @Roles("SUPER_ADMIN", "STAFF", "STUDENT", "INTERN")
  deleteMe(@CurrentUser() actor: AuthUser) {
    return this.users.purgeUser(actor.sub, {
      actorId: actor.sub,
      selfRequested: true,
    });
  }

  /** App user: update own profile photo / phone. */
  @Patch("me")
  @Roles("SUPER_ADMIN", "STAFF", "STUDENT", "INTERN")
  updateMe(
    @CurrentUser() actor: AuthUser,
    @Body() body: { profileImage?: string | null; phone?: string }
  ) {
    return this.users.updateSelf(actor.sub, body);
  }

  @Put("me")
  @Roles("SUPER_ADMIN", "STAFF", "STUDENT", "INTERN")
  updateMePut(
    @CurrentUser() actor: AuthUser,
    @Body() body: { profileImage?: string | null; phone?: string }
  ) {
    return this.users.updateSelf(actor.sub, body);
  }

  @Get(":id")
  @Roles("SUPER_ADMIN", "STAFF")
  get(@Param("id") id: string) {
    return this.users.getById(id);
  }

  /** Comprehensive student detail for admin dashboard. */
  @Get(":id/detail")
  @Roles("SUPER_ADMIN", "STAFF")
  detail(@Param("id") id: string) {
    return this.users.getStudentDetail(id);
  }

  @Post()
  @Roles("SUPER_ADMIN")
  create(@Body() dto: CreateUserDto, @CurrentUser() actor: AuthUser) {
    return this.users.create(dto, actor.sub);
  }

  @Patch(":id")
  @Roles("SUPER_ADMIN")
  update(
    @Param("id") id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.users.update(id, dto, actor);
  }

  @Put(":id")
  @Roles("SUPER_ADMIN")
  updatePut(
    @Param("id") id: string,
    @Body() dto: UpdateUserDto,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.users.update(id, dto, actor);
  }

  @Post(":id/resend-invitation")
  @Roles("SUPER_ADMIN")
  resend(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.users.resendInvitation(id, actor.sub);
  }

  /** Admin: generate a one-time temporary password (returned once, never stored). */
  @Post(":id/temporary-password")
  @Roles("SUPER_ADMIN")
  temporaryPassword(
    @Param("id") id: string,
    @CurrentUser() actor: AuthUser
  ) {
    return this.users.generateTemporaryPassword(id, actor.sub);
  }

  /** Admin: email the generated credentials after reviewing them in the create modal. */
  @Post(":id/send-credentials")
  @Roles("SUPER_ADMIN")
  sendCredentials(
    @Param("id") id: string,
    @Body() dto: SendCredentialsDto,
    @CurrentUser() actor: AuthUser
  ) {
    return this.users.sendLoginCredentials(id, dto.password, actor.sub);
  }

  /** Admin: resend fresh login credentials (new unique password, emailed). */
  @Post(":id/resend-credentials")
  @Roles("SUPER_ADMIN")
  resendCredentials(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.users.resendCredentials(id, actor.sub);
  }

  /** Admin: reset password to a new unique F4vision_ credential (shown once + emailed). */
  @Post(":id/reset-password")
  @Roles("SUPER_ADMIN")
  resetPassword(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.users.resetCredentials(id, actor.sub);
  }

  /** Admin hard-delete — wipes all of that user's data. */
  @Delete(":id")
  @Roles("SUPER_ADMIN")
  remove(@Param("id") id: string, @CurrentUser() actor: AuthUser) {
    return this.users.purgeUser(id, {
      actorId: actor.sub,
      selfRequested: false,
    });
  }
}
