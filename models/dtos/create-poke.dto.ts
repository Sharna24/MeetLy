import { Transform } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { MOTIVE_MAX } from '../../backend/src/config/poke.config';

// What "send a poke" must contain.
export class CreatePokeDto {
  @IsUUID()
  friendId: string;

  // The reason: "Lunch?", "Study together?". Spaces around it are removed.
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Write a reason, like "Lunch?"' })
  @MaxLength(MOTIVE_MAX)
  motive: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must look like 2026-12-14' })
  date: string;

  @IsInt() @Min(0) @Max(1439)
  startMin: number;

  @IsInt() @Min(1) @Max(1440)
  endMin: number;
}
