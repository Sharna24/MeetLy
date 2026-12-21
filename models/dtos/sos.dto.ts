import { IsLatitude, IsLongitude, IsNumber, IsOptional, IsUUID, Matches, Max, Min } from 'class-validator';

export class AddTrustedDto {
  @IsUUID()
  userId: string;
}

// Location updates while an alert is active: both coordinates are required.
export class SosLocationDto {
  @IsLatitude()
  latitude: number;

  @IsLongitude()
  longitude: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100000)
  accuracy?: number;
}

// Triggering: location is optional, so the alert still goes out if GPS fails.
export class TriggerSosDto {
  @IsOptional()
  @IsLatitude()
  latitude?: number;

  @IsOptional()
  @IsLongitude()
  longitude?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100000)
  accuracy?: number;
}

export class PhoneDto {
  @Matches(/^\+?[0-9]{7,15}$/, { message: 'Use digits only, with an optional leading +' })
  phone: string;
}