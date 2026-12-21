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

export class UpdateAdminTaskDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  title?: string;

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

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  // Send null to leave the task unassigned.
  @IsOptional()
  @IsUUID()
  assignedToId?: string | null;

  // Send null to unlink the report/user.
  @IsOptional()
  @IsUUID()
  relatedReportId?: string | null;

  @IsOptional()
  @IsUUID()
  relatedUserId?: string | null;
}
