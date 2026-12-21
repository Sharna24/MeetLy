import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, IsNotEmpty, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { MAX_INVITEES, MIN_INVITEES } from '../../backend/src/config/group-poke.config';
import { MOTIVE_MAX } from '../../backend/src/config/poke.config';

// What "poke several friends" must contain.
export class CreateGroupPokeDto {
  @IsArray()
  @ArrayMinSize(MIN_INVITEES, { message: `Pick at least ${MIN_INVITEES} friends` })
  @ArrayMaxSize(MAX_INVITEES, { message: `You can poke at most ${MAX_INVITEES} friends at once` })
  @IsUUID('all', { each: true })
  friendIds: string[];

  // The reason: "Study together?". Spaces around it are removed.
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Write a reason, like "Study together?"' })
  @MaxLength(MOTIVE_MAX)
  motive: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must look like 2026-12-14' })
  date: string;

  @IsInt() @Min(0) @Max(1439)
  startMin: number;

  @IsInt() @Min(1) @Max(1440)
  endMin: number;
}
