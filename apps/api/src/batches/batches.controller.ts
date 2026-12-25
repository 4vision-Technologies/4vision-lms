import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from "@nestjs/common";
import { Roles } from "../common/decorators/roles.decorator";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { RolesGuard } from "../common/guards/roles.guard";
import { BatchesService, BatchWriteInput } from "./batches.service";

@Controller("batches")
@UseGuards(JwtAuthGuard, RolesGuard)
export class BatchesController {
  constructor(private readonly batches: BatchesService) {}

  /** All signed-in roles can read batches (admin forms, teacher course editor). */
  @Get()
  list() {
    return this.batches.list();
  }

  /** Department options for the batch create/edit form. */
  @Get("departments")
  departments() {
    return this.batches.listDepartments();
  }

  @Get(":id")
  get(@Param("id") id: string) {
    return this.batches.get(id);
  }

  @Post()
  @Roles("SUPER_ADMIN")
  create(@Body() body: BatchWriteInput) {
    return this.batches.create(body);
  }

  @Patch(":id")
  @Roles("SUPER_ADMIN")
  update(@Param("id") id: string, @Body() body: BatchWriteInput) {
    return this.batches.update(id, body);
  }

  /** PUT alias — separate method so Nest keeps both route metadata entries. */
  @Put(":id")
  @Roles("SUPER_ADMIN")
  updatePut(@Param("id") id: string, @Body() body: BatchWriteInput) {
    return this.batches.update(id, body);
  }

  @Delete(":id")
  @Roles("SUPER_ADMIN")
  remove(@Param("id") id: string) {
    return this.batches.remove(id);
  }
}
