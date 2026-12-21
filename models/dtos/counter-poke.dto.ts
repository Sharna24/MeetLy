import { IsInt, Matches, Max, Min } from 'class-validator';

// What "suggest another time" must contain.
export class CounterPokeDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must look like 2026-12-14' })
  date: string;

  @IsInt() @Min(0) @Max(1439)
  startMin: number;

  @IsInt() @Min(1) @Max(1440)
  endMin: number;
}
