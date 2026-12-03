import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

/** Trims strings and turns "" or null into undefined, for optional text fields. */
export const trimOptional = ({ value }: { value: unknown }) => {
  if (value === null) return undefined;
  if (typeof value !== 'string') return value;
  const v = value.trim();
  return v === '' ? undefined : v;
};

/** Like trimOptional, but keeps null so PATCH can clear a field. */
export const trimNullable = ({ value }: { value: unknown }) => {
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const v = value.trim();
  return v === '' ? null : v;
};

/** "true" / true → true, for query strings */
export const toBool = ({ value }: { value: unknown }) =>
  value === 'true' || value === true;

export const MOBILE = /^[6-9]\d{9}$/;
export const DAY = /^\d{4}-\d{2}-\d{2}$/;

export class PageQuery {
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
