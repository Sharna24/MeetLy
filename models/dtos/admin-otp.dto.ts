import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class VerifyAdminOtpDto {
  @Matches(/^\d{6}$/, { message: 'The code is 6 digits' })
  otp: string;

  // Only needed when the server has ADMIN_ACCESS_CODE set.
  @IsOptional()
  @IsString()
  @MaxLength(100)
  code?: string;
}
