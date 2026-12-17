import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsUUID, Matches } from 'class-validator';

// Query of "when are we all free?":
//   /availability/together?friendIds=ID1,ID2&date=2026-12-14
export class TogetherQueryDto {
  // "ID1,ID2" arrives as one piece of text; turn it into a list.
  @Transform(({ value }) =>
    typeof value === 'string' ? value.split(',').map((s) => s.trim()).filter(Boolean) : value,
  )
  @IsArray()
  @ArrayMinSize(1, { message: 'Choose at least one friend' })
  @ArrayMaxSize(5, { message: 'Choose at most 5 friends' })
  @ArrayUnique({ message: 'Each friend can only be chosen once' })
  @IsUUID(undefined, { each: true, message: 'friendIds must be a list of ids' })
  friendIds: string[];

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must look like 2026-12-14' })
  date: string;
}
