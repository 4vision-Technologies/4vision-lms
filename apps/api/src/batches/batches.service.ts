import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { RealtimeGateway } from "../realtime/realtime.gateway";

export type BatchWriteInput = {
  code?: string;
  name?: string;
  departmentId?: string | null;
};

const BATCH_INCLUDE = {
  department: { select: { id: true, name: true } },
  _count: {
    select: {
      users: { where: { accountType: "STUDENT" } },
      courses: true,
    },
  },
} satisfies Prisma.BatchInclude;

type BatchRow = Prisma.BatchGetPayload<{ include: typeof BATCH_INCLUDE }>;

@Injectable()
export class BatchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway
  ) {}

  private normalizeCode(raw?: string | null) {
    return (raw ?? "").trim().toUpperCase().replace(/\s+/g, "-");
  }

  private format(batch: BatchRow) {
    return {
      id: batch.id,
      code: batch.code,
      name: batch.name,
      departmentId: batch.departmentId,
      departmentName: batch.department?.name ?? null,
      studentsCount: batch._count.users,
      coursesCount: batch._count.courses,
      createdAt: batch.createdAt.toISOString(),
      updatedAt: batch.updatedAt.toISOString(),
    };
  }

  private async assertDepartment(departmentId?: string | null) {
    if (departmentId === undefined) return undefined;
    const trimmed = (departmentId ?? "").trim();
    if (!trimmed) return null;
    const dept = await this.prisma.department.findUnique({
      where: { id: trimmed },
      select: { id: true },
    });
    if (!dept) throw new BadRequestException("Department not found");
    return dept.id;
  }

  private async assertCodeAvailable(code: string, excludeId?: string) {
    const existing = await this.prisma.batch.findFirst({
      where: {
        code: { equals: code, mode: "insensitive" },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true, code: true },
    });
    if (existing) {
      throw new ConflictException(
        `Batch code "${existing.code}" already exists`
      );
    }
  }

  private emitChange(action: string, batchId: string) {
    this.realtime.emitToAdmins("batch:updated", { batchId, action });
  }

  async list() {
    const rows = await this.prisma.batch.findMany({
      include: BATCH_INCLUDE,
      orderBy: [{ code: "asc" }, { name: "asc" }],
    });
    return rows.map((b) => this.format(b));
  }

  async get(id: string) {
    const row = await this.prisma.batch.findUnique({
      where: { id },
      include: BATCH_INCLUDE,
    });
    if (!row) throw new NotFoundException("Batch not found");
    return this.format(row);
  }

  async listDepartments() {
    const rows = await this.prisma.department.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        _count: { select: { batches: true } },
      },
    });
    return rows.map((d) => ({
      id: d.id,
      name: d.name,
      batchesCount: d._count.batches,
    }));
  }

  async create(input: BatchWriteInput) {
    const code = this.normalizeCode(input.code);
    if (!code) throw new BadRequestException("Batch code is required");
    const name = (input.name ?? "").trim() || code;
    await this.assertCodeAvailable(code);
    const departmentId = await this.assertDepartment(input.departmentId);

    const row = await this.prisma.batch.create({
      data: { code, name, departmentId: departmentId ?? null },
      include: BATCH_INCLUDE,
    });
    this.emitChange("created", row.id);
    return this.format(row);
  }

  async update(id: string, input: BatchWriteInput) {
    const existing = await this.prisma.batch.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Batch not found");

    const patch: { code?: string; name?: string; departmentId?: string | null } =
      {};
    let codeChanged: { from: string; to: string } | null = null;

    if (input.code !== undefined) {
      const code = this.normalizeCode(input.code);
      if (!code) throw new BadRequestException("Batch code is required");
      if (code !== existing.code) {
        await this.assertCodeAvailable(code, id);
        patch.code = code;
        codeChanged = { from: existing.code, to: code };
      }
    }
    if (input.name !== undefined) {
      const name = (input.name ?? "").trim();
      if (!name) throw new BadRequestException("Batch name is required");
      patch.name = name;
    }
    if (input.departmentId !== undefined) {
      patch.departmentId = await this.assertDepartment(input.departmentId);
    }

    if (!Object.keys(patch).length) {
      return this.get(id);
    }

    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.batch.update({
        where: { id },
        data: patch,
        include: BATCH_INCLUDE,
      });
      // Keep legacy course batch labels in sync when a batch code is renamed.
      if (codeChanged) {
        await tx.course.updateMany({
          where: { batchLabel: codeChanged.from },
          data: { batchLabel: codeChanged.to },
        });
      }
      return updated;
    });

    this.emitChange("updated", row.id);
    return this.format(row);
  }

  async remove(id: string) {
    const existing = await this.prisma.batch.findUnique({
      where: { id },
      select: { id: true, code: true },
    });
    if (!existing) throw new NotFoundException("Batch not found");

    const [users, courses] = await this.prisma.$transaction([
      this.prisma.user.updateMany({
        where: { batchId: id },
        data: { batchId: null },
      }),
      this.prisma.course.updateMany({
        where: {
          OR: [{ batchId: id }, { batchLabel: existing.code }],
        },
        data: { batchId: null, batchLabel: null },
      }),
      this.prisma.batch.delete({ where: { id } }),
    ]);

    this.emitChange("deleted", id);
    return {
      ok: true,
      id,
      detachedUsers: users.count,
      detachedCourses: courses.count,
    };
  }
}
