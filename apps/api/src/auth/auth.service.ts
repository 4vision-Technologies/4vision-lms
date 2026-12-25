import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { AccountStatus } from "@prisma/client";
import * as argon2 from "argon2";
import { createHash, randomBytes, randomInt } from "crypto";
import { passwordFingerprint } from "../common/credentials";
import { MailService } from "../mail/mail.service";
import { PrismaService } from "../prisma/prisma.service";
import {
  AcceptInvitationDto,
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  ResetPasswordDto,
} from "./auth.dto";

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly mail: MailService
  ) {}

  private hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  private accessExpiresIn(): string {
    return this.config.get<string>("JWT_EXPIRES_IN") ?? "12h";
  }

  private refreshTtlMs(): number {
    const days = Number(this.config.get("REFRESH_TOKEN_DAYS") ?? 14);
    return Math.max(1, days) * 24 * 60 * 60 * 1000;
  }

  private passwordResetTtlMs(): number {
    const hours = Number(this.config.get("PASSWORD_RESET_TTL_HOURS") ?? 2);
    return Math.max(0.25, hours) * 60 * 60 * 1000;
  }

  private async issueRefreshToken(userId: string): Promise<string> {
    const raw = randomBytes(48).toString("hex");
    const tokenHash = this.hashToken(raw);
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt: new Date(Date.now() + this.refreshTtlMs()),
      },
    });
    return raw;
  }

  private async revokeUserRefreshTokens(userId: string) {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /**
   * Reject a password that another account already uses and return its
   * peppered fingerprint for storage alongside the Argon2 hash.
   */
  private async claimPasswordFingerprint(
    password: string,
    userId: string
  ): Promise<string> {
    const pepper =
      this.config.get<string>("JWT_SECRET") ?? "fourvision-lms-password-pepper";
    const fingerprint = passwordFingerprint(password, pepper);
    const clash = await this.prisma.user.findUnique({
      where: { passwordFingerprint: fingerprint },
      select: { id: true },
    });
    if (clash && clash.id !== userId) {
      throw new BadRequestException(
        "This password is already in use by another account. Please choose a different password."
      );
    }
    return fingerprint;
  }

  private async signUser(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        roles: { include: { role: true } },
        department: true,
        batch: true,
      },
    });
    const roles = user.roles.map((r) => r.role.code);
    const payload = {
      sub: user.id,
      email: user.email,
      accountType: user.accountType,
      roles,
    };
    const expiresIn = this.accessExpiresIn();
    const accessToken = await this.jwt.signAsync(payload, {
      secret: this.config.getOrThrow<string>("JWT_SECRET"),
      expiresIn: expiresIn as `${number}h` | `${number}d`,
    });
    const refreshToken = await this.issueRefreshToken(user.id);

    return {
      accessToken,
      refreshToken,
      expiresIn,
      user: {
        id: user.id,
        name: user.fullName,
        fullName: user.fullName,
        email: user.email,
        role: user.accountType,
        accountType: user.accountType,
        status: user.status,
        track: user.track,
        phone: user.phone,
        profileImage: user.profileImage,
        department: user.department?.name ?? null,
        batch: user.batch?.code ?? null,
        roles,
      },
    };
  }

  async login(dto: LoginDto) {
    const email = dto.email.toLowerCase().trim();
    const password = dto.password.trim();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { roles: { include: { role: true } } },
    });
    if (!user?.passwordHash) {
      throw new UnauthorizedException("Invalid email or password");
    }
    if (
      user.status !== AccountStatus.ACTIVE &&
      user.status !== AccountStatus.EMAIL_SENT &&
      user.status !== AccountStatus.INVITED
    ) {
      throw new UnauthorizedException("Invalid email or password");
    }
    const ok = await argon2.verify(user.passwordHash, password);
    if (!ok) throw new UnauthorizedException("Invalid email or password");

    const activatedNow = user.status !== AccountStatus.ACTIVE;
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        // First successful sign-in with emailed credentials activates the account.
        ...(activatedNow
          ? {
              status: AccountStatus.ACTIVE,
              activatedAt: user.activatedAt ?? new Date(),
            }
          : {}),
      },
    });

    return this.signUser(user.id);
  }

  async refresh(refreshToken: string) {
    const tokenHash = this.hashToken(refreshToken);
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
    });
    if (!row || row.revokedAt || row.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException("Invalid or expired refresh token");
    }
    const account = await this.prisma.user.findUnique({
      where: { id: row.userId },
      select: { status: true },
    });
    if (!account || account.status === AccountStatus.INACTIVE) {
      throw new UnauthorizedException("Account is suspended");
    }
    await this.prisma.refreshToken.update({
      where: { id: row.id },
      data: { revokedAt: new Date() },
    });
    return this.signUser(row.userId);
  }

  async logout(userId: string, refreshToken?: string) {
    if (refreshToken) {
      const tokenHash = this.hashToken(refreshToken);
      await this.prisma.refreshToken.updateMany({
        where: { userId, tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } else {
      await this.revokeUserRefreshTokens(userId);
    }
    return { ok: true };
  }

  async acceptInvitation(dto: AcceptInvitationDto) {
    const tokenHash = this.hashToken(dto.token);
    const invitation = await this.prisma.invitation.findFirst({
      where: { tokenHash, usedAt: null, revokedAt: null },
      include: { user: true },
    });
    if (!invitation) {
      throw new BadRequestException("Invalid or used invitation");
    }
    if (invitation.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException("Invitation has expired");
    }

    const passwordPlain = dto.password.trim();
    const fingerprint = await this.claimPasswordFingerprint(
      passwordPlain,
      invitation.userId
    );
    const passwordHash = await argon2.hash(passwordPlain, {
      type: argon2.argon2id,
    });

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: invitation.userId },
        data: {
          passwordHash,
          passwordFingerprint: fingerprint,
          status: AccountStatus.ACTIVE,
          activatedAt: new Date(),
        },
      }),
      this.prisma.invitation.update({
        where: { id: invitation.id },
        data: { usedAt: new Date() },
      }),
    ]);

    return this.signUser(invitation.userId);
  }

  /**
   * Always returns the same message (no email enumeration).
   * Sends a 6-digit code via Gmail/SMTP when the account exists.
   */
  async forgotPassword(dto: ForgotPasswordDto) {
    const email = dto.email.toLowerCase().trim();
    const generic = {
      ok: true,
      message:
        "If that email is registered, a reset code was sent. Check your inbox (and spam).",
    };

    const user = await this.prisma.user.findUnique({ where: { email } });
    if (
      !user?.passwordHash ||
      (user.status !== AccountStatus.ACTIVE &&
        user.status !== AccountStatus.EMAIL_SENT)
    ) {
      return generic;
    }

    const code = String(randomInt(100000, 999999));
    const tokenHash = this.hashToken(code);
    const expiresAt = new Date(Date.now() + this.passwordResetTtlMs());

    await this.prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    await this.prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash, expiresAt },
    });

    const appUrl = (
      this.config.get<string>("APP_URL") ?? "http://localhost:3000"
    ).replace(/\/$/, "");
    const resetLink = `${appUrl}/reset-password?email=${encodeURIComponent(email)}`;

    try {
      await this.mail.sendPasswordReset({
        fullName: user.fullName,
        email: user.email,
        resetCode: code,
        resetLink,
        expiresHours: Number(this.config.get("PASSWORD_RESET_TTL_HOURS") ?? 2),
      });
    } catch (e) {
      // Don't leak mail failures to clients.
      console.error("Password reset mail failed:", e);
    }

    return generic;
  }

  async resetPassword(dto: ResetPasswordDto) {
    const email = dto.email.toLowerCase().trim();
    const code = dto.code.trim();
    const password = dto.password.trim();
    const tokenHash = this.hashToken(code);

    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new BadRequestException("Invalid or expired reset code");
    }

    const row = await this.prisma.passwordResetToken.findFirst({
      where: {
        userId: user.id,
        tokenHash,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });
    if (!row) {
      throw new BadRequestException("Invalid or expired reset code");
    }

    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
    });
    const fingerprint = await this.claimPasswordFingerprint(password, user.id);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          passwordFingerprint: fingerprint,
          status: AccountStatus.ACTIVE,
          activatedAt: user.activatedAt ?? new Date(),
        },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: row.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    return {
      ok: true,
      message: "Password updated. You can sign in with your new password.",
    };
  }

  /** Logged-in user: verify current password, set a new one. */
  async changePassword(userId: string, dto: ChangePasswordDto) {
    const current = dto.currentPassword.trim();
    const next = dto.newPassword.trim();
    if (current === next) {
      throw new BadRequestException(
        "New password must be different from the current password"
      );
    }

    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });
    if (!user.passwordHash) {
      throw new BadRequestException("No password set on this account");
    }
    const ok = await argon2.verify(user.passwordHash, current);
    if (!ok) {
      throw new BadRequestException("Current password is incorrect");
    }

    const fingerprint = await this.claimPasswordFingerprint(next, userId);
    const passwordHash = await argon2.hash(next, { type: argon2.argon2id });
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { passwordHash, passwordFingerprint: fingerprint },
      }),
      this.prisma.passwordResetToken.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: new Date() },
      }),
    ]);

    return { ok: true, message: "Password changed successfully" };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        roles: { include: { role: true } },
        department: true,
        batch: true,
      },
    });
    return {
      id: user.id,
      name: user.fullName,
      fullName: user.fullName,
      email: user.email,
      role: user.accountType,
      accountType: user.accountType,
      status: user.status,
      designation: user.designation,
      phone: user.phone,
      track: user.track,
      profileImage: user.profileImage,
      department: user.department?.name ?? null,
      batch: user.batch?.code ?? null,
      roles: user.roles.map((r) => r.role.code),
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
    };
  }
}
