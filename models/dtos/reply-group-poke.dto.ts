import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { REPLY_NOTE_MAX } from '../../backend/src/config/group-poke.config';

// One friend's answer to a group poke: yes, no, or "how about this time instead?".
export class ReplyGroupPokeDto {
  @IsIn(['yes', 'no', 'suggest'], { message: 'answer must be yes, no or suggest' })
  answer: 'yes' | 'no' | 'suggest';

  // A short note that everybody in the poke can read.
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(REPLY_NOTE_MAX)
  note?: string;

  // Only for "suggest": the other time.
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must look like 2026-12-14' })
  date?: string;

  @IsOptional() @IsInt() @Min(0) @Max(1439)
  startMin?: number;

  @IsOptional() @IsInt() @Min(1) @Max(1440)
  endMin?: number;
}
