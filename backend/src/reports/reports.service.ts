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

    const [totals, byMode, cancelled, cost, days] = await Promise.all([
      this.prisma.sale.aggregate({
        where,
        _count: true,
        _sum: {
          total: true,
          taxableAmount: true,
          cgst: true,
          sgst: true,
          billDiscount: true,
        },
      }),
      this.prisma.sale.groupBy({
        by: ['paymentMode'],
        where,
        _count: true,
        _sum: { total: true },
      }),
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
    ]);

    const sales = dec(totals._sum.total);
    const bills = totals._count;
    const revenueWithCost = dec(cost[0]?.revenue);
    // Profit = what customers paid minus what the shop paid for those
    // items, both including GST, as a shop owner counts it.
    const costAmount = dec(cost[0]?.cost).toDecimalPlaces(2);

    return {
      from: range.from,
      to: range.to,
      bills,
      sales,
      averageBill: bills ? sales.div(bills).toDecimalPlaces(2) : new D(0),
      taxableAmount: dec(totals._sum.taxableAmount),
      gst: dec(totals._sum.cgst).add(dec(totals._sum.sgst)),
      discounts: dec(totals._sum.billDiscount),
      cancelledBills: cancelled,
      profit: {
        /** Sales of items that have a cost price */
        revenue: revenueWithCost.toDecimalPlaces(2),
        cost: costAmount,
        grossProfit: revenueWithCost.sub(costAmount).toDecimalPlaces(2),
      },
      byPaymentMode: byMode.map((m) => ({
        paymentMode: m.paymentMode,
        bills: m._count,
        total: dec(m._sum.total),
      })),
      byDay: days,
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
