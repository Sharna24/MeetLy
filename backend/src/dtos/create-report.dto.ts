import { IsNotEmpty, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateReportDto {
  @IsUUID()
  reportedUserId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  category: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  note: string;
}
