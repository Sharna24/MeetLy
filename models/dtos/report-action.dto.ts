import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { SUSPENSION_MAX_DAYS } from '../../backend/src/config/report.config';

export const REPORT_ACTION_TYPES = ['dismiss', 'warn', 'suspend', 'mark_resolved'] as const;
export type ReportActionType = (typeof REPORT_ACTION_TYPES)[number];

// Body of PATCH /admin/reports/:id/action. Every action needs an admin note.
export class ReportActionDto {
  @IsIn(REPORT_ACTION_TYPES)
  action: ReportActionType;

  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  note: string;

  // Warn: optional warning message sent to the accused (defaults to the admin note).
  @IsOptional()
  @IsString()
  @MaxLength(500)
  message?: string;

  // Suspend: reason shown to the accused (defaults to the admin note).
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  // Suspend: how many days the account is suspended for.
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(SUSPENSION_MAX_DAYS)
  durationDays?: number;
}
