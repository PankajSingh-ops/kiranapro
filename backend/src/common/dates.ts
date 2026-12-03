import { BadRequestException } from '@nestjs/common';

/** Shops are in India: a "day" runs midnight to midnight IST (UTC+5:30, no DST). */
export const IST_OFFSET = '+05:30';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Today's date in India as YYYY-MM-DD */
export function todayIST(now = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/**
 * Turns an inclusive IST date range (YYYY-MM-DD) into a UTC [start, end)
 * pair for queries. Both default to today.
 */
export function istRange(from?: string, to?: string) {
  const f = from ?? todayIST();
  const t = to ?? f;
  if (!DAY.test(f) || !DAY.test(t)) {
    throw new BadRequestException('Dates must look like 2026-12-03');
  }
  const start = new Date(`${f}T00:00:00${IST_OFFSET}`);
  const end = new Date(`${t}T00:00:00${IST_OFFSET}`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new BadRequestException('Not a real date');
  }
  end.setUTCDate(end.getUTCDate() + 1);
  if (end <= start) throw new BadRequestException('"to" is before "from"');
  if (end.getTime() - start.getTime() > 366 * 86_400_000) {
    throw new BadRequestException('Pick a range of one year or less');
  }
  return { start, end, from: f, to: t };
}

/** A YYYY-MM-DD India date as the Date Prisma stores in a @db.Date column. */
export function dbDate(day: string) {
  if (!DAY.test(day) || Number.isNaN(new Date(`${day}T00:00:00Z`).getTime())) {
    throw new BadRequestException('Dates must look like 2026-12-03');
  }
  return new Date(`${day}T00:00:00Z`);
}

/** A @db.Date value back to YYYY-MM-DD */
export const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/** The India date of a moment, YYYY-MM-DD */
export const istDayOf = (d: Date) => todayIST(d);
