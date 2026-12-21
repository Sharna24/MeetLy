import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { BUILDING_IDS } from '../../backend/src/common/campus-buildings';

export class CheckInDto {
  @IsIn(BUILDING_IDS)
  building: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  room?: string;

  @IsInt()
  @Min(15)
  @Max(480)
  durationMinutes: number;
}