import { PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Role } from '../../generated/prisma/enums';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const lower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;
// Trim, and treat "" from an empty form field as "not given"
const optional = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const v = value.trim();
  return v === '' ? undefined : v;
};
const optionalUpper = ({ value }: { value: unknown }) => {
  const v = optional({ value });
  return typeof v === 'string' ? v.toUpperCase() : v;
};

export class CreateStoreDto {
  /** @example "Sharma General Store" */
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name: string;

  @IsOptional()
  @Transform(optional)
  @Matches(/^[6-9]\d{9}$/, {
    message: 'phone must be a 10-digit mobile number',
  })
  phone?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(250)
  address?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  state?: string;

  @IsOptional()
  @Transform(optional)
  @Matches(/^\d{6}$/, { message: 'pincode must be 6 digits' })
  pincode?: string;

  /** 15-character GST number, if the shop is registered. @example "09ABCDE1234F1Z5" */
  @IsOptional()
  @Transform(optionalUpper)
  @Matches(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, {
    message: 'gstin is not a valid GST number',
  })
  gstin?: string;
}

export class UpdateStoreDto extends PartialType(CreateStoreDto) {}

const STAFF_ROLES = [Role.MANAGER, Role.CASHIER] as const;

export class AddMemberDto {
  /** Staff member's email. If they have no account yet, one is created. */
  @Transform(lower)
  @IsEmail()
  email: string;

  /** Needed only when creating a new account */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  /** Needed only when creating a new account. At least 8 characters. */
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password?: string;

  @IsIn(STAFF_ROLES)
  role: (typeof STAFF_ROLES)[number];
}

export class UpdateMemberDto {
  @IsIn(STAFF_ROLES)
  role: (typeof STAFF_ROLES)[number];
}
