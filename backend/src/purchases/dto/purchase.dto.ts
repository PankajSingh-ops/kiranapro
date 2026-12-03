import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsBoolean,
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
import { DAY, PageQuery, trimOptional } from '../../common/dto';
import { PaymentMode } from '../../generated/prisma/enums';

const money = { maxDecimalPlaces: 2 };

export class PurchaseItemInput {
  @IsUUID()
  productId: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(1_000_000)
  qty: number;

  /** What the shop paid per unit, GST included */
  @IsNumber(money)
  @Min(0)
  @Max(10_000_000)
  unitCost: number;

  /** New selling price, if it changed with this stock */
  @IsOptional()
  @IsNumber(money)
  @Min(0)
  @Max(10_000_000)
  sellPrice?: number;

  /** New MRP, if it changed */
  @IsOptional()
  @IsNumber(money)
  @Min(0)
  @Max(10_000_000)
  mrp?: number;
}

export class CreatePurchaseDto {
  /** Leave out for a cash purchase from the market, paid in full */
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(40)
  supplierBillNo?: string;

  /** Date on the supplier's bill, YYYY-MM-DD. Default today. */
  @IsOptional()
  @Matches(DAY, { message: 'billDate must look like 2026-12-03' })
  billDate?: string;

  @ValidateNested({ each: true })
  @Type(() => PurchaseItemInput)
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  items: PurchaseItemInput[];

  /** Rupees off the whole bill */
  @IsOptional()
  @IsNumber(money)
  @Min(0)
  discount?: number;

  /** Freight, loading, etc. */
  @IsOptional()
  @IsNumber(money)
  @Min(0)
  @Max(10_000_000)
  otherCharges?: number;

  /** Paid now. Default: all of it without a supplier, nothing with one. */
  @IsOptional()
  @IsNumber(money)
  @Min(0)
  paidAmount?: number;

  @IsOptional()
  @IsIn([PaymentMode.CASH, PaymentMode.UPI, PaymentMode.CARD])
  paymentMode?: PaymentMode;

  /** Save each item's unit cost as the product's cost price. Default yes. */
  @IsOptional()
  @IsBoolean()
  updateCostPrice?: boolean;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class CancelPurchaseDto {
  @Transform(trimOptional)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  reason: string;
}

export class ListPurchasesQuery extends PageQuery {
  /** Bill dates, YYYY-MM-DD. Default: the last 30 days. */
  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @IsUUID()
  supplierId?: string;
}
