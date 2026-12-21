import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import {
  REPORT_CATEGORIES,
  REPORT_ITEM_TYPES,
  ReportCategory,
  ReportItemType,
} from '../entities/report.entity';

// New reporting flow: the browser sends ONLY item ids (never the text of the message/poke/post).
// The old user-level flow (reportedUserId + note) is still accepted for backwards compatibility.
export class CreateReportDto {
  @IsOptional()
  @IsIn(REPORT_ITEM_TYPES)
  itemType?: ReportItemType;

  @IsOptional()
  @IsUUID()
  itemId?: string;

  // Optional for item reports (the server derives the accused from the item).
  @IsOptional()
  @IsUUID()
  reportedUserId?: string;

  @IsIn(REPORT_CATEGORIES)
  category: ReportCategory;

  // "reason" is required only for the "Other" category, max 500 characters.
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  // Legacy alias for "reason" used by older clients.
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
