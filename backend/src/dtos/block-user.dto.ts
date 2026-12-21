import { IsOptional, IsString, MaxLength } from 'class-validator';

// Optional note recorded when an admin blocks a user directly (All Users page).
// The note is shown to admins when the blocked user asks for a block review.
export class BlockUserDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
