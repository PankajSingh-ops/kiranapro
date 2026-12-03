import { Injectable } from '@nestjs/common';
import { istRange } from '../common/dates';
import { Prisma } from '../generated/prisma/client';
import { SaleStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import type { StoreContext } from '../stores/store-access.guard';

const D = Prisma.Decimal;
const dec = (v: Prisma.Decimal | null | undefined) => v ?? new D(0);

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Sales summary for a date range (India time): totals, GST, payment
   * modes, bills per day, and profit where cost prices are known.
   */
  async summary(ctx: StoreContext, from?: string, to?: string) {
    const range = istRange(from, to);
    const where: Prisma.SaleWhereInput = {
      storeId: ctx.storeId,
      status: SaleStatus.COMPLETED,
      createdAt: { gte: range.start, lt: range.end },
    };

    const [totals, byMode, cancelled, cost, days, returns] = await Promise.all([
      this.prisma.sale.aggregate({
        where,
        _count: true,
        _sum: {
          total: true,
          taxableAmount: true,
          cgst: true,
          sgst: true,
          billDiscount: true,
          creditAmount: true,
        },
      }),
      // Split bills count under each mode they used
      this.prisma.$queryRaw<
        { paymentMode: string; bills: number; total: Prisma.Decimal }[]
      >`
        SELECT p.mode::text AS "paymentMode", COUNT(DISTINCT s.id)::int AS bills,
               SUM(p.amount) AS total
        FROM sale_payments p JOIN sales s ON s.id = p.sale_id
        WHERE s.store_id = ${ctx.storeId}::uuid AND s.status = 'COMPLETED'
          AND s.created_at >= ${range.start} AND s.created_at < ${range.end}
        GROUP BY 1 ORDER BY 3 DESC`,
      this.prisma.sale.count({
        where: { ...where, status: SaleStatus.CANCELLED },
      }),
      // Profit: only lines whose product had a cost price
      this.prisma.$queryRaw<
        { revenue: Prisma.Decimal | null; cost: Prisma.Decimal | null }[]
      >`
        SELECT SUM(i.line_total) AS revenue, SUM(i.qty * i.cost_price) AS cost
        FROM sale_items i JOIN sales s ON s.id = i.sale_id
        WHERE s.store_id = ${ctx.storeId}::uuid AND s.status = 'COMPLETED'
          AND s.created_at >= ${range.start} AND s.created_at < ${range.end}
          AND i.cost_price IS NOT NULL`,
      this.prisma.$queryRaw<
        { day: string; bills: number; total: Prisma.Decimal }[]
      >`
        SELECT to_char(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
               COUNT(*)::int AS bills, SUM(total) AS total
        FROM sales
        WHERE store_id = ${ctx.storeId}::uuid AND status = 'COMPLETED'
          AND created_at >= ${range.start} AND created_at < ${range.end}
        GROUP BY 1 ORDER BY 1`,
      this.returnTotals(ctx.storeId, range.start, range.end),
    ]);

    const sales = dec(totals._sum.total);
    const bills = totals._count;
    // Returned items come off both what was sold and what it cost
    const revenueWithCost = dec(cost[0]?.revenue).sub(returns.revenueWithCost);
    // Profit = what customers paid minus what the shop paid for those
    // items, both including GST, as a shop owner counts it.
    const costAmount = dec(cost[0]?.cost).sub(returns.cost).toDecimalPlaces(2);

    return {
      from: range.from,
      to: range.to,
      bills,
      sales,
      averageBill: bills ? sales.div(bills).toDecimalPlaces(2) : new D(0),
      taxableAmount: dec(totals._sum.taxableAmount),
      gst: dec(totals._sum.cgst).add(dec(totals._sum.sgst)),
      discounts: dec(totals._sum.billDiscount),
      /** Given on udhaar in these bills */
      credit: dec(totals._sum.creditAmount),
      returns: { count: returns.count, amount: returns.amount },
      netSales: sales.sub(returns.amount),
      cancelledBills: cancelled,
      profit: {
        /** Sales of items that have a cost price */
        revenue: revenueWithCost.toDecimalPlaces(2),
        cost: costAmount,
        grossProfit: revenueWithCost.sub(costAmount).toDecimalPlaces(2),
      },
      byPaymentMode: byMode,
      byDay: days,
    };
  }

  /** Returns made in a time range, and their part with known cost. */
  private async returnTotals(storeId: string, start: Date, end: Date) {
    const [row] = await this.prisma.$queryRaw<
      {
        count: number;
        amount: Prisma.Decimal | null;
        revenueWithCost: Prisma.Decimal | null;
        cost: Prisma.Decimal | null;
      }[]
    >`
      SELECT COUNT(DISTINCT r.id)::int AS count,
             (SELECT SUM(total) FROM sale_returns
               WHERE store_id = ${storeId}::uuid
                 AND created_at >= ${start} AND created_at < ${end}) AS amount,
             SUM(i.amount) FILTER (WHERE i.cost_price IS NOT NULL) AS "revenueWithCost",
             SUM(i.qty * i.cost_price) AS cost
      FROM sale_returns r JOIN sale_return_items i ON i.return_id = r.id
      WHERE r.store_id = ${storeId}::uuid
        AND r.created_at >= ${start} AND r.created_at < ${end}`;
    return {
      count: row?.count ?? 0,
      amount: dec(row?.amount),
      revenueWithCost: dec(row?.revenueWithCost),
      cost: dec(row?.cost),
    };
  }

  /**
   * Profit and loss for a date range:
   *   net sales (bills - returns), cost of what was sold, gross profit,
   *   expenses by category, net profit.
   * Profit only counts items that had a cost price; the rest is shown
   * separately so the owner knows profit may be understated.
   */
  async profitLoss(ctx: StoreContext, from?: string, to?: string) {
    const range = istRange(from, to);
    const [lines, returns, bills, expenses, purchases, byDay] =
      await Promise.all([
        this.prisma.$queryRaw<
          {
            revenue: Prisma.Decimal | null;
            revenueWithCost: Prisma.Decimal | null;
            cost: Prisma.Decimal | null;
            gst: Prisma.Decimal | null;
          }[]
        >`
        SELECT SUM(i.line_total) AS revenue,
               SUM(i.line_total) FILTER (WHERE i.cost_price IS NOT NULL) AS "revenueWithCost",
               SUM(i.qty * i.cost_price) AS cost,
               SUM(i.tax_amount) AS gst
        FROM sale_items i JOIN sales s ON s.id = i.sale_id
        WHERE s.store_id = ${ctx.storeId}::uuid AND s.status = 'COMPLETED'
          AND s.created_at >= ${range.start} AND s.created_at < ${range.end}`,
        this.returnTotals(ctx.storeId, range.start, range.end),
        this.prisma.sale.aggregate({
          where: {
            storeId: ctx.storeId,
            status: SaleStatus.COMPLETED,
            createdAt: { gte: range.start, lt: range.end },
          },
          _sum: { total: true },
          _count: true,
        }),
        this.prisma.expense.groupBy({
          by: ['category'],
          where: {
            storeId: ctx.storeId,
            date: {
              gte: new Date(`${range.from}T00:00:00Z`),
              lte: new Date(`${range.to}T00:00:00Z`),
            },
          },
          _sum: { amount: true },
        }),
        this.prisma.purchase.aggregate({
          where: {
            storeId: ctx.storeId,
            status: 'COMPLETED',
            billDate: {
              gte: new Date(`${range.from}T00:00:00Z`),
              lte: new Date(`${range.to}T00:00:00Z`),
            },
          },
          _sum: { total: true },
          _count: true,
        }),
        this.profitByDay(ctx.storeId, range),
      ]);

    const l = lines[0];
    const sales = dec(bills._sum.total);
    const netSales = sales.sub(returns.amount);
    const revenueWithCost = dec(l?.revenueWithCost).sub(
      returns.revenueWithCost,
    );
    const cost = dec(l?.cost).sub(returns.cost).toDecimalPlaces(2);
    const grossProfit = revenueWithCost.sub(cost).toDecimalPlaces(2);
    const byCategory = expenses
      .map((e) => ({ category: e.category, amount: dec(e._sum.amount) }))
      .sort((a, b) => b.amount.comparedTo(a.amount));
    const expenseTotal = byCategory.reduce((s, e) => s.add(e.amount), new D(0));

    return {
      from: range.from,
      to: range.to,
      bills: bills._count,
      sales,
      returns: returns.amount,
      netSales,
      /** Sales of items with a cost price (after returns) */
      revenueWithCost: revenueWithCost.toDecimalPlaces(2),
      /** Sales of items without a cost price: left out of profit */
      revenueWithoutCost: dec(l?.revenue)
        .sub(dec(l?.revenueWithCost))
        .toDecimalPlaces(2),
      costOfGoods: cost,
      grossProfit,
      expenses: expenseTotal,
      expensesByCategory: byCategory,
      netProfit: grossProfit.sub(expenseTotal),
      /** GST inside the sales (before returns), for reference */
      gstInSales: dec(l?.gst),
      purchases: { count: purchases._count, amount: dec(purchases._sum.total) },
      byDay,
    };
  }

  /**
   * Net sales, gross profit, expenses and net profit for every day in the
   * range (India dates), zero-filled, for the trend chart. Same rules as
   * profitLoss: returns count on the day they were made.
   */
  private async profitByDay(
    storeId: string,
    range: { start: Date; end: Date; from: string; to: string },
  ) {
    const rows = await this.prisma.$queryRaw<
      {
        day: string;
        netSales: Prisma.Decimal;
        grossProfit: Prisma.Decimal;
        expenses: Prisma.Decimal;
      }[]
    >`
      WITH days AS (
        SELECT to_char(d, 'YYYY-MM-DD') AS day
        FROM generate_series(${range.from}::date, ${range.to}::date, interval '1 day') d
      ),
      sold AS (
        SELECT to_char(s.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
               SUM(i.line_total) AS revenue,
               SUM(i.line_total) FILTER (WHERE i.cost_price IS NOT NULL)
                 - SUM(i.qty * i.cost_price) AS profit
        FROM sale_items i JOIN sales s ON s.id = i.sale_id
        WHERE s.store_id = ${storeId}::uuid AND s.status = 'COMPLETED'
          AND s.created_at >= ${range.start} AND s.created_at < ${range.end}
        GROUP BY 1
      ),
      bills AS (
        SELECT to_char(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
               SUM(total) AS total
        FROM sales
        WHERE store_id = ${storeId}::uuid AND status = 'COMPLETED'
          AND created_at >= ${range.start} AND created_at < ${range.end}
        GROUP BY 1
      ),
      back AS (
        SELECT to_char(r.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
               SUM(i.amount) FILTER (WHERE i.cost_price IS NOT NULL)
                 - COALESCE(SUM(i.qty * i.cost_price), 0) AS profit
        FROM sale_returns r JOIN sale_return_items i ON i.return_id = r.id
        WHERE r.store_id = ${storeId}::uuid
          AND r.created_at >= ${range.start} AND r.created_at < ${range.end}
        GROUP BY 1
      ),
      refunds AS (
        SELECT to_char(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
               SUM(total) AS total
        FROM sale_returns
        WHERE store_id = ${storeId}::uuid
          AND created_at >= ${range.start} AND created_at < ${range.end}
        GROUP BY 1
      ),
      spent AS (
        SELECT to_char(date, 'YYYY-MM-DD') AS day, SUM(amount) AS total
        FROM expenses
        WHERE store_id = ${storeId}::uuid
          AND date >= ${range.from}::date AND date <= ${range.to}::date
        GROUP BY 1
      )
      SELECT days.day,
             COALESCE(bills.total, 0) - COALESCE(refunds.total, 0) AS "netSales",
             ROUND(COALESCE(sold.profit, 0) - COALESCE(back.profit, 0), 2) AS "grossProfit",
             COALESCE(spent.total, 0) AS expenses
      FROM days
      LEFT JOIN sold ON sold.day = days.day
      LEFT JOIN bills ON bills.day = days.day
      LEFT JOIN back ON back.day = days.day
      LEFT JOIN refunds ON refunds.day = days.day
      LEFT JOIN spent ON spent.day = days.day
      ORDER BY days.day`;
    return rows.map((r) => ({
      ...r,
      netProfit: r.grossProfit.sub(r.expenses),
    }));
  }

  /** Everyone who owes the shop money, biggest first. */
  async udhaar(ctx: StoreContext) {
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        name: string;
        phone: string | null;
        balance: Prisma.Decimal;
        creditLimit: Prisma.Decimal | null;
        lastPaymentAt: Date | null;
        lastCreditAt: Date | null;
      }[]
    >`
      SELECT c.id, c.name, c.phone, c.balance, c.credit_limit AS "creditLimit",
             MAX(l.created_at) FILTER (WHERE l.type = 'PAYMENT') AS "lastPaymentAt",
             MAX(l.created_at) FILTER (WHERE l.type IN ('SALE', 'OPENING')) AS "lastCreditAt"
      FROM customers c
      LEFT JOIN customer_ledger l ON l.customer_id = c.id
      WHERE c.store_id = ${ctx.storeId}::uuid AND c.balance > 0
      GROUP BY c.id
      ORDER BY c.balance DESC, c.name`;
    return {
      total: rows.reduce((s, r) => s.add(r.balance), new D(0)),
      customers: rows,
    };
  }

  /**
   * Items in stock that haven't sold in the last `days` days, with the
   * money tied up in them (stock x cost price).
   */
  async slowMoving(ctx: StoreContext, days = 30) {
    const since = new Date(Date.now() - days * 86_400_000);
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        name: string;
        unit: string;
        category: string | null;
        stockQty: Prisma.Decimal;
        costPrice: Prisma.Decimal | null;
        stockValue: Prisma.Decimal | null;
        lastSoldAt: Date | null;
        soldQty: Prisma.Decimal | null;
      }[]
    >`
      SELECT p.id, p.name, p.unit::text AS unit, c.name AS category,
             p.stock_qty AS "stockQty", p.cost_price AS "costPrice",
             ROUND(p.stock_qty * p.cost_price, 2) AS "stockValue",
             last.at AS "lastSoldAt", last.qty AS "soldQty"
      FROM products p
      LEFT JOIN categories c ON c.id = p.category_id
      LEFT JOIN LATERAL (
        SELECT MAX(s.created_at) AS at,
               SUM(i.qty) FILTER (WHERE s.created_at >= ${since}) AS qty
        FROM sale_items i JOIN sales s ON s.id = i.sale_id
        WHERE i.product_id = p.id AND s.status = 'COMPLETED'
      ) last ON true
      WHERE p.store_id = ${ctx.storeId}::uuid AND p.is_active
        AND p.stock_qty > 0
        AND (last.at IS NULL OR last.at < ${since})
      ORDER BY "stockValue" DESC NULLS LAST, p.name
      LIMIT 500`;
    return {
      days,
      items: rows,
      stockValue: rows.reduce((s, r) => s.add(r.stockValue ?? 0), new D(0)),
    };
  }

  /** Best sellers by sales value in a date range. */
  async topItems(ctx: StoreContext, from?: string, to?: string, limit = 10) {
    const range = istRange(from, to);
    return this.prisma.$queryRaw<
      {
        productId: string | null;
        name: string;
        unit: string;
        qty: Prisma.Decimal;
        sales: Prisma.Decimal;
        bills: number;
      }[]
    >`
      SELECT i.product_id AS "productId",
             (array_agg(i.name ORDER BY s.created_at DESC))[1] AS name,
             (array_agg(i.unit::text))[1] AS unit,
             SUM(i.qty) AS qty,
             SUM(i.line_total) AS sales,
             COUNT(DISTINCT s.id)::int AS bills
      FROM sale_items i JOIN sales s ON s.id = i.sale_id
      WHERE s.store_id = ${ctx.storeId}::uuid AND s.status = 'COMPLETED'
        AND s.created_at >= ${range.start} AND s.created_at < ${range.end}
      GROUP BY i.product_id, CASE WHEN i.product_id IS NULL THEN i.name END
      ORDER BY sales DESC
      LIMIT ${Math.min(Math.max(limit, 1), 100)}`;
  }
}
