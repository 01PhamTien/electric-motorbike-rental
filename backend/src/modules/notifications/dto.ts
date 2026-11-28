import { IsOptional, IsString, MaxLength, Matches } from 'class-validator';

export class RegisterPushDeviceDto {
  @IsString()
  @MaxLength(255)
  @Matches(/^(Expo|Exponent)PushToken\\[[A-Za-z0-9+\\/_=-]+\\]$/, { message: 'Expo push token không hợp lệ' })
  expoPushToken: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  deviceName?: string;
}

export class UnregisterPushDeviceDto {
  @IsString()
  @MaxLength(255)
  @Matches(/^(Expo|Exponent)PushToken\\[[A-Za-z0-9+\\/_=-]+\\]$/, { message: 'Expo push token không hợp lệ' })
  expoPushToken: string;
}
