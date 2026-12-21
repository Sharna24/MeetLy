import { Transform } from 'class-transformer';
import { IsEmail, MaxLength } from 'class-validator';

export class CreateBlockReviewDto {
  // The blocked user types their email in the appeal form.
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  @MaxLength(255)
  email: string;
}
