import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import { AccountStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const header = request.headers.authorization as string | undefined;
    if (!header?.startsWith("Bearer ")) {
      throw new UnauthorizedException("Missing bearer token");
    }
    let payload: { sub?: string } & Record<string, unknown>;
    try {
      payload = this.jwt.verify(header.slice(7), {
        secret: this.config.getOrThrow<string>("JWT_SECRET"),
      });
    } catch {
      throw new UnauthorizedException("Invalid or expired token");
    }
    if (!payload?.sub) {
      throw new UnauthorizedException("Invalid or expired token");
    }
    // Suspended or deleted accounts lose API access immediately, even with a
    // still-valid access token.
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { status: true },
    });
    if (!user) {
      throw new UnauthorizedException("Account no longer exists");
    }
    if (user.status === AccountStatus.INACTIVE) {
      throw new UnauthorizedException("Account is suspended");
    }
    request.user = payload;
    return true;
  }
}
