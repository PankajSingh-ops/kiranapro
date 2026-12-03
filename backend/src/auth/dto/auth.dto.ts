import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const lower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class RegisterDto {
  /** Full name of the shop owner */
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  /** @example "owner@example.com" */
  @Transform(lower)
  @IsEmail()
  email: string;

  /** 10-digit Indian mobile number. @example "9876543210" */
  @IsOptional()
  @Transform(trim)
  @Matches(/^[6-9]\d{9}$/, {
    message: 'phone must be a 10-digit mobile number',
  })
  phone?: string;

  /** At least 8 characters */
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password: string;
}

export class LoginDto {
  /** @example "owner@example.com" */
  @Transform(lower)
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(1)
  password: string;
}
