import { PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  NotEquals,
  ValidateIf,
} from 'class-validator';
import { PaymentMode } from '../../generated/prisma/enums';
import {
  MOBILE,
  PageQuery,
  toBool,
  trimNullable,
  trimOptional,
} from '../../common/dto';

const money = { maxDecimalPlaces: 2 };

export class CreateCustomerDto {
  @Transform(trimOptional)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name: string;

  @IsOptional()
  @Transform(trimNullable)
  @ValidateIf((_o, v) => v !== null)
  @Matches(MOBILE, { message: 'phone must be a 10-digit mobile number' })
  phone?: string | null;

  @IsOptional()
  @Transform(trimNullable)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(200)
  address?: string | null;

  @IsOptional()
  @Transform(trimNullable)
  @ValidateIf((_o, v) => v !== null)
  @IsString()
  @MaxLength(200)
  note?: string | null;

  /** Most udhaar allowed, in rupees. null = no limit. */
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsNumber(money)
  @Min(0)
  @Max(10_000_000)
  creditLimit?: number | null;
}

export class CreateCustomerWithOpeningDto extends CreateCustomerDto {
  /** Udhaar already owed from the old notebook. Below zero = advance. */
  @IsOptional()
  @IsNumber(money)
  @Min(-10_000_000)
  @Max(10_000_000)
  openingBalance?: number;
}

export class UpdateCustomerDto extends PartialType(CreateCustomerDto) {
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListCustomersQuery extends PageQuery {
  /** Name or phone */
  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(80)
  q?: string;

  /** Only customers who owe money */
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  owing?: boolean;

  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  includeInactive?: boolean;

  @IsOptional()
  @IsIn(['name', 'balance'])
  sort?: 'name' | 'balance';
}

/** Money received against udhaar */
export class ReceivePaymentDto {
  @IsNumber(money)
  @Min(0.01)
  @Max(10_000_000)
  amount: number;

  @IsIn([PaymentMode.CASH, PaymentMode.UPI, PaymentMode.CARD])
  mode: PaymentMode;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(200)
  note?: string;
}

/** Correct a balance by hand (write off, old mistake). Needs a reason. */
export class AdjustBalanceDto {
  /** > 0 adds to what they owe, < 0 takes off */
  @IsNumber(money)
  @NotEquals(0)
  @Min(-10_000_000)
  @Max(10_000_000)
  amount: number;

  @Transform(trimOptional)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  note: string;
}
