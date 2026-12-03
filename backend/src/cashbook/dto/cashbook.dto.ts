import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { DAY, trimOptional } from '../../common/dto';
import { CashEntryType } from '../../generated/prisma/enums';

export class CashBookQuery {
  /** YYYY-MM-DD, India date. Default today. */
  @IsOptional()
  @Matches(DAY, { message: 'date must look like 2026-12-03' })
  date?: string;
}

export class CreateCashEntryDto {
  @IsEnum(CashEntryType)
  type: CashEntryType;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(10_000_000)
  amount: number;

  /** e.g. "Owner took cash home", "Change added from bank" */
  @Transform(trimOptional)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  note: string;
}

export class CloseDayDto {
  /** YYYY-MM-DD. Default today. */
  @IsOptional()
  @Matches(DAY, { message: 'date must look like 2026-12-03' })
  date?: string;

  /** Cash counted in the drawer */
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100_000_000)
  countedCash: number;

  @IsOptional()
  @Transform(trimOptional)
  @IsString()
  @MaxLength(200)
  note?: string;
}
