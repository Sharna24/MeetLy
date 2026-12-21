import {
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { TASK_PRIORITIES, TASK_STATUSES, TASK_TYPES } from '../entities/admin-task.entity';

export class CreateAdminTaskDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsIn(TASK_TYPES)
  type?: (typeof TASK_TYPES)[number];

  @IsOptional()
  @IsIn(TASK_STATUSES)
  status?: (typeof TASK_STATUSES)[number];

  @IsOptional()
  @IsIn(TASK_PRIORITIES)
  priority?: (typeof TASK_PRIORITIES)[number];

  // ISO date string from the browser, for example "2026-12-22T10:00:00.000Z".
  @IsDateString()
  dueDate: string;

  // If omitted, the admin creating the task is assigned to it.
  @IsOptional()
  @IsUUID()
  assignedToId?: string;

  @IsOptional()
  @IsUUID()
  relatedReportId?: string;

  @IsOptional()
  @IsUUID()
  relatedUserId?: string;
}
