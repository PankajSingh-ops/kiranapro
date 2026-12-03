import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsBoolean,
  ArrayMinSize,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaymentMode, SaleStatus } from '../../generated/prisma/enums';

const optional = ({ value }: { value: unknown }) => {
  if (value === null) return undefined;
  if (typeof value !== 'string') return value;
  const v = value.trim();
  return v === '' ? undefined : v;
};

export class SaleItemInput {
  @IsUUID()
  productId: string;

  /** Pieces, or kg / litres for loose items. @example 0.5 */
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(100_000)
  qty: number;

  /** Rupees off this line */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  lineDiscount?: number;
}

export class PaymentInput {
  @IsEnum(PaymentMode)
  mode: PaymentMode;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(10_000_000)
  amount: number;
}

export class CreateSaleDto {
  @ValidateNested({ each: true })
  @Type(() => SaleItemInput)
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  items: SaleItemInput[];

  /** Rupees off the whole bill */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  billDiscount?: number;

  /** Paid in full this way. Give this or payments. */
  @IsOptional()
  @IsEnum(PaymentMode)
  paymentMode?: PaymentMode;

  /**
   * Split payment, e.g. part cash and the rest on udhaar (CREDIT). The
   * amounts must add up to the bill total.
   */
  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => PaymentInput)
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  payments?: PaymentInput[];

  /** A saved customer. Needed for udhaar. */
  @IsOptional()
  @IsUUID()
  customerId?: string;

  /** Cash handed over, to work out change */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(10_000_000)
  amountReceived?: number;

  @IsOptional()
  @Transform(optional)
  @IsString()
  @MaxLength(80)
  customerName?: string;

  @IsOptional()
  @Transform(optional)
  @Matches(/^[6-9]\d{9}$/, {
    message: 'customerPhone must be a 10-digit mobile number',
  })
  customerPhone?: string;
}

export class CancelSaleDto {
  @Transform(optional)
  @IsString()
  @MaxLength(200)
  reason: string;
}

export class ListSalesQuery {
  /** First day, YYYY-MM-DD (India time). Default today. */
  @IsOptional()
  @IsString()
  from?: string;

  /** Last day, inclusive. Default same as from. */
  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @IsEnum(SaleStatus)
  status?: SaleStatus;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  billNo?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class ReturnItemInput {
  @IsUUID()
  saleItemId: string;

  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(100_000)
  qty: number;

  /** false if the item is damaged and won't go back on the shelf */
  @IsOptional()
  @IsBoolean()
  restock?: boolean;
}

export class CreateReturnDto {
  @ValidateNested({ each: true })
  @Type(() => ReturnItemInput)
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  items: ReturnItemInput[];

  /** How the money goes back. CREDIT takes it off the customer's udhaar. */
  @IsEnum(PaymentMode)
  refundMode: PaymentMode;

  @IsOptional()
  @Transform(optional)
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class ListReturnsQuery {
  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}
