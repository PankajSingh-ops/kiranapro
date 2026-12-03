import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { dayOf, dbDate, istRange, todayIST } from '../common/dates';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { StoreContext } from '../stores/store-access.guard';
import { CloseDayDto, CreateCashEntryDto } from './dto/cashbook.dto';

const D = Prisma.Decimal;
const ZERO = new D(0);

export type CashLine = {
  at: Date;
  kind:
    | 'SALE'
    | 'SALE_CANCELLED'
    | 'UDHAAR_RECEIVED'
    | 'SUPPLIER_PAID'
    | 'PURCHASE'
    | 'RETURN'
    | 'EXPENSE'
    | 'CASH_IN'
    | 'CASH_OUT';
  /** + into the drawer, - out of it */
  amount: Prisma.Decimal;
  label: string;
  refId: string | null;
  entryId: string | null;
};

function addDays(day: string, days: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * The cash drawer, day by day. Cash comes from what's already recorded
 * (cash bills, udhaar collected in cash, cash paid to suppliers, cash
 * refunds, cash expenses) plus cash put in or taken out by hand. The cash
 * counted at closing is the next day's opening.
 */
@Injectable()
export class CashBookService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Every cash movement between two India dates (inclusive). from = null
   * means from the very start.
   */
  private flowsSql(storeId: string, from: string | null, to: string) {
    const end = istRange(to).end;
    const start = from ? istRange(from).start : new Date(0);
    // Expenses have an India date, not a time; compared as text dates so
    // the database's time zone setting can't shift them
    const dFrom = from ?? '1970-01-01';
    const dTo = to;
    return Prisma.sql`
      SELECT s.created_at AS at, 'SALE' AS kind, p.amount AS amount,
             'Bill #' || s.bill_no AS label, s.id AS "refId", NULL::uuid AS "entryId"
      FROM sale_payments p JOIN sales s ON s.id = p.sale_id
      WHERE s.store_id = ${storeId}::uuid AND p.mode = 'CASH'
        AND s.created_at >= ${start} AND s.created_at < ${end}
      UNION ALL
      SELECT s.cancelled_at, 'SALE_CANCELLED', -p.amount,
             'Bill #' || s.bill_no || ' cancelled', s.id, NULL
      FROM sale_payments p JOIN sales s ON s.id = p.sale_id
      WHERE s.store_id = ${storeId}::uuid AND p.mode = 'CASH'
        AND s.status = 'CANCELLED'
        AND s.cancelled_at >= ${start} AND s.cancelled_at < ${end}
      UNION ALL
      SELECT l.created_at, 'UDHAAR_RECEIVED', -l.amount,
             'Udhaar from ' || c.name, c.id, NULL
      FROM customer_ledger l JOIN customers c ON c.id = l.customer_id
      WHERE l.store_id = ${storeId}::uuid AND l.type = 'PAYMENT'
        AND l.payment_mode = 'CASH'
        AND l.created_at >= ${start} AND l.created_at < ${end}
      UNION ALL
      SELECT l.created_at, 'SUPPLIER_PAID', l.amount,
             'Paid to ' || su.name, su.id, NULL
      FROM supplier_ledger l JOIN suppliers su ON su.id = l.supplier_id
      WHERE l.store_id = ${storeId}::uuid AND l.type = 'PAYMENT'
        AND l.payment_mode = 'CASH'
        AND l.created_at >= ${start} AND l.created_at < ${end}
      UNION ALL
      SELECT pu.created_at, 'PURCHASE', -pu.paid_amount,
             'Purchase #' || pu.purchase_no, pu.id, NULL
      FROM purchases pu
      WHERE pu.store_id = ${storeId}::uuid AND pu.supplier_id IS NULL
        AND pu.payment_mode = 'CASH' AND pu.paid_amount > 0
        AND pu.created_at >= ${start} AND pu.created_at < ${end}
      UNION ALL
      SELECT r.created_at, 'RETURN', -r.total,
             'Refund, return #' || r.return_no, r.id, NULL
      FROM sale_returns r
      WHERE r.store_id = ${storeId}::uuid AND r.refund_mode = 'CASH'
        AND r.created_at >= ${start} AND r.created_at < ${end}
      UNION ALL
      SELECT e.created_at, 'EXPENSE', -e.amount,
             e.category || COALESCE(': ' || e.note, ''), e.id, NULL
      FROM expenses e
      WHERE e.store_id = ${storeId}::uuid AND e.payment_mode = 'CASH'
        AND e.date >= ${dFrom}::date AND e.date <= ${dTo}::date
      UNION ALL
      SELECT ce.created_at, CASE ce.type WHEN 'IN' THEN 'CASH_IN' ELSE 'CASH_OUT' END,
             CASE ce.type WHEN 'IN' THEN ce.amount ELSE -ce.amount END,
             ce.note, NULL, ce.id
      FROM cash_entries ce
      WHERE ce.store_id = ${storeId}::uuid
        AND ce.created_at >= ${start} AND ce.created_at < ${end}`;
  }

  private async flowTotal(storeId: string, from: string | null, to: string) {
    if (from && from > to) return ZERO;
    const [row] = await this.prisma.$queryRaw<
      { total: Prisma.Decimal | null }[]
    >`SELECT SUM(amount) AS total FROM (${this.flowsSql(storeId, from, to)}) f`;
    return row?.total ?? ZERO;
  }

  /** Opening cash for a day: last count before it, plus everything since. */
  private async opening(storeId: string, day: string) {
    const last = await this.prisma.cashClosing.findFirst({
      where: { storeId, date: { lt: dbDate(day) } },
      orderBy: { date: 'desc' },
    });
    const yesterday = addDays(day, -1);
    if (!last) {
      return {
        amount: await this.flowTotal(storeId, null, yesterday),
        lastClosing: null,
      };
    }
    const lastDay = dayOf(last.date);
    const since = await this.flowTotal(storeId, addDays(lastDay, 1), yesterday);
    return {
      amount: last.countedCash.add(since),
      lastClosing: { date: lastDay, countedCash: last.countedCash },
    };
  }

  async day(ctx: StoreContext, date?: string) {
    const day = date ?? todayIST();
    if (day > todayIST())
      throw new BadRequestException('That day is still ahead');
    const [opening, lines, closing] = await Promise.all([
      this.opening(ctx.storeId, day),
      this.prisma.$queryRaw<CashLine[]>`
        SELECT * FROM (${this.flowsSql(ctx.storeId, day, day)}) f ORDER BY at`,
      this.prisma.cashClosing.findUnique({
        where: { storeId_date: { storeId: ctx.storeId, date: dbDate(day) } },
        include: { user: { select: { id: true, name: true } } },
      }),
    ]);
    const cashIn = lines
      .filter((l) => l.amount.gt(0))
      .reduce((s, l) => s.add(l.amount), ZERO);
    const cashOut = lines
      .filter((l) => l.amount.lt(0))
      .reduce((s, l) => s.add(l.amount.neg()), ZERO);
    const expected = opening.amount.add(cashIn).sub(cashOut);

    // Totals by kind, for the summary
    const byKind = new Map<string, Prisma.Decimal>();
    for (const l of lines)
      byKind.set(l.kind, l.amount.add(byKind.get(l.kind) ?? 0));

    return {
      date: day,
      opening: opening.amount,
      lastClosing: opening.lastClosing,
      cashIn,
      cashOut,
      expected,
      byKind: [...byKind.entries()].map(([kind, amount]) => ({ kind, amount })),
      lines,
      closing: closing && {
        ...closing,
        date: dayOf(closing.date),
        difference: closing.countedCash.sub(expected),
      },
    };
  }

  async addEntry(ctx: StoreContext, userId: string, dto: CreateCashEntryDto) {
    return this.prisma.cashEntry.create({
      data: { ...dto, storeId: ctx.storeId, userId },
    });
  }

  async removeEntry(ctx: StoreContext, id: string) {
    const { count } = await this.prisma.cashEntry.deleteMany({
      where: { id, storeId: ctx.storeId },
    });
    if (!count) throw new NotFoundException('Entry not found');
  }

  /** Saves (or corrects) the cash counted at closing for a day. */
  async close(ctx: StoreContext, userId: string, dto: CloseDayDto) {
    const day = dto.date ?? todayIST();
    const book = await this.day(ctx, day);
    const data = {
      expectedCash: book.expected,
      countedCash: dto.countedCash,
      note: dto.note ?? null,
      userId,
    };
    await this.prisma.cashClosing.upsert({
      where: { storeId_date: { storeId: ctx.storeId, date: dbDate(day) } },
      create: { ...data, storeId: ctx.storeId, date: dbDate(day) },
      update: data,
    });
    return this.day(ctx, day);
  }
}
