import { Matches } from 'class-validator';

// Query of "when are we both free?": /pokes/free-with/:friendId?date=2026-12-14
export class FreeWithQueryDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must look like 2026-12-14' })
  date: string;
}
