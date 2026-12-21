import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../backend/src/common/guards/jwt-auth.guard';
import { AdminGuard } from '../../backend/src/common/guards/admin.guard';
import type { AuthRequest } from '../../backend/src/common/auth-request';
import { CreateAdminTaskDto } from '../../models/dtos/create-admin-task.dto';
import { UpdateAdminTaskDto } from '../../models/dtos/update-admin-task.dto';
import { TaskQueryDto } from '../../models/dtos/task-query.dto';
import { AdminTasksService } from '../services/admin-tasks.service';

@Controller('admin/tasks')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminTasksController {
  constructor(private readonly tasks: AdminTasksService) {}

  @Get()
  list(@Req() req: AuthRequest, @Query() query: TaskQueryDto) {
    return this.tasks.list(req.user.sub, query);
  }

  // Admins available in the "Assign to" dropdown. Must stay above ":id".
  @Get('admins')
  listAdmins() {
    return this.tasks.listAdmins();
  }

  @Get(':id')
  get(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.tasks.get(id);
  }

  @Post()
  create(@Req() req: AuthRequest, @Body() dto: CreateAdminTaskDto) {
    return this.tasks.create(req.user.sub, dto);
  }

  @Patch(':id/done')
  markDone(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.tasks.markDone(id);
  }

  @Patch(':id')
  update(
    @Req() req: AuthRequest,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateAdminTaskDto,
  ) {
    return this.tasks.update(req.user.sub, id, dto);
  }

  @Delete(':id')
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.tasks.remove(id);
  }
}
