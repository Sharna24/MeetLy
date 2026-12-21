import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class WarnUserDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  message: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;
}
