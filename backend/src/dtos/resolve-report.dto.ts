import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class ResolveReportDto {
  @IsIn(['dismissed', 'warned', 'blocked'])
  status: 'dismissed' | 'warned' | 'blocked';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  adminNote?: string;
}
