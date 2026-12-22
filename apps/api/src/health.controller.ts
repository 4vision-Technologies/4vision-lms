import { Controller, Get } from "@nestjs/common";
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { PrismaService } from "./prisma/prisma.service";

@Controller()
export class RootController {
  @Get()
  root() {
    return {
      ok: true,
      service: "fourvisionlms-api",
      health: "/health",
    };
  }
}

@Controller("health")
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  private deployedCommit(): string | null {
    if (process.env.APP_COMMIT) return process.env.APP_COMMIT;
    try {
      const marker = join(__dirname, "deploy-commit.txt");
      if (existsSync(marker)) {
        const value = readFileSync(marker, "utf8").trim();
        if (value) return value;
      }
    } catch {
      // Marker file is optional; health must never fail because of it.
    }
    return null;
  }

  @Get()
  async check() {
    await this.prisma.$queryRaw`SELECT 1`;
    return {
      ok: true,
      service: "fourvisionlms-api",
      db: "up",
      commit: this.deployedCommit(),
      uptimeSec: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }
}
