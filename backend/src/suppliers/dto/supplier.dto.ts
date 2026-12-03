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
  ValidateIf,
} from 'class-validator';
import {
  PageQuery,
  toBool,
  trimNullable,
  trimOptional,
} from '../../common/dto';
import { PaymentMode } from '../../generated/prisma/enums';

const money = { maxDecimalPlaces: 2 };

export class CreateSupplierDto {
  @Transform(trimOptional)
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name: string;

  @IsOptional()
  @Transform(trimNullable)
  @ValidateIf((_o, v) => v !== null)
  @Matches(/^\d{10,12}$/, { message: 'phone must be 10 to 12 digits' })
  phone?: string | null;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() || null : value,
  )
  @ValidateIf((_o, v) => v !== null)
  @Matches(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, {
    message: 'gstin must be a 15-character GSTIN',
  })
  gstin?: string | null;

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
}

export class CreateSupplierWithOpeningDto extends CreateSupplierDto {
  /** What the shop already owes them. Below zero = advance paid. */
  @IsOptional()
  @IsNumber(money)
  @Min(-10_000_000)
  @Max(10_000_000)
  openingBalance?: number;
}

export class UpdateSupplierDto extends PartialType(CreateSupplierDto) {
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListSuppliersQuery extends PageQuery {
  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(80)
  q?: string;

  /** Only suppliers the shop owes money */
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  owing?: boolean;

  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  includeInactive?: boolean;
}

export class PaySupplierDto {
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
