import { IsOptional, IsString, MaxLength } from 'class-validator';

export class AssignBadgeDto {
  // null (or an empty string) clears the badge.
  @IsOptional()
  @IsString()
  @MaxLength(60)
  badgeTitle?: string | null;
}
