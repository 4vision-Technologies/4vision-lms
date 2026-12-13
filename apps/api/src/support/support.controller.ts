import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ChatKind, TicketKind, TicketStatus } from "@prisma/client";
import { AuthUser, CurrentUser } from "../common/decorators/current-user.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import {
  canOpenSupportChatWithUser,
  supportSenderIsAdmin,
} from "../common/production-guards";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { RolesGuard } from "../common/guards/roles.guard";
import { PrismaService } from "../prisma/prisma.service";
import { SupportService } from "./support.service";

@Controller("support")
@UseGuards(JwtAuthGuard, RolesGuard)
export class SupportController {
  constructor(
    private readonly support: SupportService,
    private readonly prisma: PrismaService
  ) {}

  @Get("tickets/me")
  myTickets(@CurrentUser() user: AuthUser) {
    return this.support.listTickets(user.sub);
  }

  @Get("tickets")
  @Roles("SUPER_ADMIN", "STAFF")
  tickets() {
    return this.support.listTickets();
  }

  @Post("tickets")
  createTicket(
    @CurrentUser() user: AuthUser,
    @Body() body: { kind: TicketKind; title: string; body: string }
  ) {
    return this.support.createTicket(user.sub, body);
  }

  @Patch("tickets/:id")
  @Roles("SUPER_ADMIN", "STAFF")
  updateTicket(
    @Param("id") id: string,
    @Body() body: { status: TicketStatus }
  ) {
    return this.support.updateTicketStatus(id, body.status);
  }

  @Get("survey/active")
  activeSurvey() {
    return this.support.activeSurvey();
  }

  @Post("survey/:id/responses")
  submitSurvey(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Body() body: { answers: Record<string, string> }
  ) {
    return this.support.submitSurvey(user.sub, id, body.answers ?? {});
  }

  @Get("survey/responses")
  @Roles("SUPER_ADMIN", "STAFF")
  surveyResponses() {
    return this.support.listSurveyResponses();
  }

  @Get("activity-summary")
  @Roles("SUPER_ADMIN", "STAFF")
  activitySummary() {
    return this.support.activitySummary();
  }

  @Get("chats/unread-summary")
  @Roles("SUPER_ADMIN", "STAFF")
  unreadSummary() {
    return this.support.unreadSummary();
  }

  @Get("chats")
  @Roles("SUPER_ADMIN", "STAFF")
  chats(@Query("kind") kind?: ChatKind) {
    return this.support.listChats(kind);
  }

  @Get("chats/me")
  myChat(
    @CurrentUser() user: AuthUser,
    @Query("kind") kind?: ChatKind
  ) {
    // Student, intern, staff, teacher — all can open admin chat.
    return this.support.myChat(user.sub, kind ?? ChatKind.ADMIN);
  }

  /** SUPER_ADMIN only: open ADMIN chat with any student / intern / teacher. */
  @Post("chats/open")
  @Roles("SUPER_ADMIN", "STAFF")
  openWithUser(
    @Body() body: { userId?: string },
    @CurrentUser() user: AuthUser
  ) {
    const targetId = body.userId?.trim();
    if (!targetId) {
      return this.support.myChat(user.sub, ChatKind.ADMIN);
    }
    // Teachers must not open student threads as 4VISION TECHNOLOGIES Admin.
    if (!canOpenSupportChatWithUser(user)) {
      throw new ForbiddenException(
        "Only admin can open support chats with other users",
      );
    }
    return this.support.openChatWithUser(targetId);
  }

  @Get("chats/:id")
  @Roles("SUPER_ADMIN", "STAFF")
  getChat(@Param("id") id: string) {
    return this.support.getThread(id);
  }

  @Post("chats/:id/read")
  @Roles("SUPER_ADMIN", "STAFF")
  markRead(@Param("id") id: string) {
    return this.support.markReadByAdmin(id);
  }

  @Post("chats/:id/messages")
  async postMessage(
    @Param("id") id: string,
    @CurrentUser() user: AuthUser,
    @Body()
    body: { text?: string; imageData?: string; imageName?: string }
  ) {
    // Only SUPER_ADMIN may speak as ADMIN on another user's support thread.
    // STAFF/teachers posting on their own thread remain USER.
    const thread = await this.prisma.chatThread.findUnique({
      where: { id },
      select: { userId: true },
    });
    const ownsThread = thread?.userId === user.sub;
    const isAdmin = supportSenderIsAdmin({ actor: user, ownsThread });

    const dbUser = await this.prisma.user.findUnique({
      where: { id: user.sub },
      select: { fullName: true, email: true },
    });
    const senderName =
      dbUser?.fullName?.trim() ||
      dbUser?.email ||
      (isAdmin ? "Admin" : "User");

    return this.support.postMessage(
      id,
      {
        senderId: user.sub,
        senderName,
        senderRole: isAdmin ? "ADMIN" : "USER",
        text: body.text ?? "",
        imageData: body.imageData,
        imageName: body.imageName,
      },
      { userId: user.sub, isAdmin }
    );
  }
}
