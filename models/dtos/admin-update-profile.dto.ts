import { IsOptional, IsString, MaxLength } from 'class-validator';

// Fields an admin may change on their own profile.
export class AdminUpdateProfileDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  department?: string;

  @IsOptional()
  @IsString()
  @MaxLength(280)
  bio?: string;
}
