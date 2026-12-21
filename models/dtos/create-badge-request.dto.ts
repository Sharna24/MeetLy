import { IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { BADGE_CATEGORIES, BadgeCategory } from '../entities/badge-request.entity';

export class CreateBadgeRequestDto {
  @IsUUID()
  userId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  title: string;

  @IsIn(BADGE_CATEGORIES)
  category: BadgeCategory;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  reason?: string;
}
