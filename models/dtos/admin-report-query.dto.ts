import { IsIn, IsOptional } from 'class-validator';
import {
  REPORT_CATEGORIES,
  REPORT_ITEM_TYPES,
  REPORT_VALIDATED_STATUSES,
  ReportCategory,
  ReportItemType,
  ReportValidatedStatus,
} from '../entities/report.entity';

// Filters and sorting for the admin reports table.
export class AdminReportQueryDto {
  @IsOptional()
  @IsIn(REPORT_VALIDATED_STATUSES)
  status?: ReportValidatedStatus;

  @IsOptional()
  @IsIn(REPORT_CATEGORIES)
  category?: ReportCategory;

  @IsOptional()
  @IsIn(REPORT_ITEM_TYPES)
  itemType?: ReportItemType;

  @IsOptional()
  @IsIn(['asc', 'desc', 'ASC', 'DESC'])
  sort?: 'asc' | 'desc' | 'ASC' | 'DESC';
}
