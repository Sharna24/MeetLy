import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsUUID } from 'class-validator';
import { ROUTINE_DETAIL, ROUTINE_VISIBILITY, RoutineDetail, RoutineVisibility } from '../../backend/src/config/visibility.config';

// R4: what the Routine sharing page may change. Every field is optional, so one choice can be
// saved at a time; sending none of them is an error.
export class UpdateRoutineSharingDto {
  @IsOptional()
  @IsIn(ROUTINE_VISIBILITY)
  visibility?: RoutineVisibility;

  @IsOptional()
  @IsIn(ROUTINE_DETAIL)
  detail?: RoutineDetail;

  // The friends who may see it when visibility is "selected".
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  friendIds?: string[];
}
