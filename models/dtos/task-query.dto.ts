import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional } from 'class-validator';
import { TASK_PRIORITIES, TASK_STATUSES, TASK_TYPES } from '../entities/admin-task.entity';

const toBoolean = ({ value }: { value: unknown }) => value === true || value === 'true' || value === '1';

export class TaskQueryDto {
  @IsOptional()
  @IsIn(TASK_STATUSES)
  status?: (typeof TASK_STATUSES)[number];

  @IsOptional()
  @IsIn(TASK_PRIORITIES)
  priority?: (typeof TASK_PRIORITIES)[number];

  @IsOptional()
  @IsIn(TASK_TYPES)
  type?: (typeof TASK_TYPES)[number];

  // true = only tasks whose due date has passed and are not done.
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  overdue?: boolean;

  // true = only tasks assigned to the logged-in admin.
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  assignedToMe?: boolean;
}
