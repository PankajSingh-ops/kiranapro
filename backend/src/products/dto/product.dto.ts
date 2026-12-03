import { OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsBoolean,
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { AdjustmentReason, Unit } from '../../generated/prisma/enums';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
// Trim, and turn "" from an empty form field into null ("none").
// On create null means "not set"; on update it clears the field.
const optional = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const v = value.trim();
  return v === '' ? null : v;
};
// Accept "12.50" or 12.5 from forms and CSV files; "" means none
const num = ({ value }: { value: unknown }) => {
  if (value === '') return null;
  if (typeof value === 'string') return Number(value.replace(/,/g, '').trim());
  return value;
};

/** GST rates allowed on a product */
export const GST_RATES = [0, 0.25, 1.5, 3, 5, 12, 18, 28, 40];

const money = { maxDecimalPlaces: 2 };
const quantity = { maxDecimalPlaces: 3 };

export class CreateProductDto {
  /** @example "Tata Salt 1kg" */
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  /** Barcode printed on the pack. Unique within the shop. */
  @IsOptional()
  @Transform(optional)
  @Matches(/^[0-9A-Za-z\-.]{3,40}$/, {
    message: 'barcode can use letters, numbers, - and . only (3-40 characters)',
  })
  barcode?: string;

  @IsOptional()
  @Transform(optional)
  @Matches(/^\d{4,8}$/, { message: 'hsn must be 4 to 8 digits' })
  hsn?: string;

  /** PCS for packed items, KG or LITRE for loose items */
  @IsOptional()
  @IsEnum(Unit)
  unit?: Unit;

  @IsOptional()
  @Transform(num)
  @IsNumber(money)
  @Min(0)
  @Max(10_000_000)
  mrp?: number;

  @IsOptional()
  @Transform(num)
  @IsNumber(money)
  @Min(0)
  @Max(10_000_000)
  costPrice?: number;

  /** Selling price per unit, GST included */
  @Transform(num)
  @IsNumber(money)
  @Min(0)
  @Max(10_000_000)
  sellPrice: number;

  @IsOptional()
  @Transform(num)
  @IsIn(GST_RATES, {
    message: `gstRate must be one of ${GST_RATES.join(', ')}`,
  })
  gstRate?: number;

  /** Stock you have now. Only used when creating. */
  @IsOptional()
  @Transform(num)
  @IsNumber(quantity)
  @Min(0)
  @Max(10_000_000)
  openingStock?: number;

  /** Warn when stock falls to this level */
  @IsOptional()
  @Transform(num)
  @IsNumber(quantity)
  @Min(0)
  @Max(10_000_000)
  lowStockLevel?: number;
}

export class UpdateProductDto extends PartialType(
  OmitType(CreateProductDto, ['openingStock'] as const),
) {
  /** Hide a product from billing without deleting its history */
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListProductsQuery {
  /** Matches name or barcode */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(80)
  q?: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  /** Only products at or below their low-stock level */
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  lowStock?: boolean;

  /** Include hidden products */
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeInactive?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(500)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  offset?: number;
}

/** Bulk import. Each row is a product, with the category given by name. */
export class ImportProductRow extends OmitType(CreateProductDto, [
  'categoryId',
] as const) {
  @IsOptional()
  @Transform(optional)
  @IsString()
  @MaxLength(60)
  category?: string;
}

export class ImportProductsDto {
  @ValidateNested({ each: true })
  @Type(() => ImportProductRow)
  @ArrayMinSize(1)
  @ArrayMaxSize(2000)
  rows: ImportProductRow[];
}

export class AdjustStockDto {
  /** Positive adds stock, negative removes it. @example -2 */
  @Transform(num)
  @IsNumber(quantity)
  @Min(-10_000_000)
  @Max(10_000_000)
  qtyChange: number;

  @IsEnum(AdjustmentReason)
  reason: AdjustmentReason;

  @IsOptional()
  @Transform(optional)
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class CreateCategoryDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name: string;
}
