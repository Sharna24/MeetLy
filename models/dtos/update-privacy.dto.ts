import { IsBoolean } from 'class-validator';

// User privacy settings. Only these fields can be changed by the user.
export class UpdatePrivacyDto {
  @IsBoolean()
  ghostMode: boolean;
}
