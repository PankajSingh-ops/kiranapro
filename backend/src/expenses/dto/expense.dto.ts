import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { DAY, PageQuery, trimOptional } from '../../common/dto';
import { PaymentMode } from '../../generated/prisma/enums';

/** Suggested in the app; any other name is allowed too. */
export const EXPENSE_CATEGORIES = [
  'Rent',
  'Electricity',
  'Salary',
  'Transport',
  'Tea & snacks',
  'Repairs',
  'Packing material',
  'Phone & internet',
  'Other',
];

export class CreateExpenseDto {
  /** YYYY-MM-DD, India date. Default today. */
  @IsOptional()
  @Matches(DAY, { message: 'date must look like 2026-12-03' })
  date?: string;

  @Transform(trimOptional)
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  category: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(10_000_000)
  amount: number;

  @IsIn([PaymentMode.CASH, PaymentMode.UPI, PaymentMode.CARD])
  paymentMode: PaymentMode;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(200)
  note?: string;
}

export class ListExpensesQuery extends PageQuery {
  @IsOptional()
  @IsString()
  from?: string;

  @IsOptional()
  @IsString()
  to?: string;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  category?: string;
}
