import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { istRange } from '../common/dates';
import { moveStock, postCustomerEntry } from '../common/ledgers';
import { Prisma } from '../generated/prisma/client';
import {
  CustomerLedgerType,
  PaymentMode,
  SaleStatus,
  StockMovementType,
} from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import type { StoreContext } from '../stores/store-access.guard';
import { money } from './bill-math';
import { CreateReturnDto, ListReturnsQuery } from './dto/sale.dto';

const D = Prisma.Decimal;
const ZERO = new D(0);

const returnDetail = {
  items: true,
  sale: { select: { id: true, billNo: true, createdAt: true } },
  customer: { select: { id: true, name: true, phone: true, balance: true } },
  user: { select: { id: true, name: true } },
  store: {
    select: {
      name: true,
      phone: true,
      address: true,
      city: true,
      state: true,
      pincode: true,
      gstin: true,
    },
  },
} satisfies Prisma.SaleReturnInclude;

@Injectable()
export class ReturnsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Takes items back from a bill. The refund is each line's share of what
   * the customer actually paid (after discounts), so a ₹10 discount isn't
   * refunded twice. Returning everything left on a line refunds exactly
   * what remains of it, so rounding never drifts.
   *
   * For an exchange: make a return, then a new bill.
   */
  async create(
    ctx: StoreContext,
    userId: string,
    saleId: string,
    dto: CreateReturnDto,
  ) {
    const ids = dto.items.map((i) => i.saleItemId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Each item can be listed only once');
    }

    return this.prisma.$transaction(async (tx) => {
      // Lock the bill so two returns (or a return and a cancel) can't run
      // at the same time and take back more than was sold
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM sales
        WHERE id = ${saleId}::uuid AND store_id = ${ctx.storeId}::uuid
        FOR UPDATE`;
      if (!locked.length) throw new NotFoundException('Bill not found');

      const sale = await tx.sale.findUniqueOrThrow({
        where: { id: saleId },
        include: {
          items: { include: { returnItems: true } },
        },
      });
      if (sale.status !== SaleStatus.COMPLETED) {
        throw new ConflictException('This bill was cancelled');
      }
      if (dto.refundMode === PaymentMode.CREDIT && !sale.customerId) {
        throw new BadRequestException(
          'This bill has no customer, so the refund cannot go to udhaar',
        );
      }

      const byId = new Map(sale.items.map((i) => [i.id, i]));
      const lines = dto.items.map((input) => {
        const item = byId.get(input.saleItemId);
        if (!item) throw new BadRequestException('Item is not on this bill');
        if (item.unit === 'PCS' && !Number.isInteger(input.qty)) {
          throw new BadRequestException(
            `${item.name} is returned in whole pieces`,
          );
        }
        const done = item.returnItems.reduce(
          (a, r) => ({
            qty: a.qty.add(r.qty),
            amount: a.amount.add(r.amount),
            taxable: a.taxable.add(r.taxableAmount),
          }),
          { qty: ZERO, amount: ZERO, taxable: ZERO },
        );
        const left = item.qty.sub(done.qty);
        const qty = new D(input.qty);
        if (qty.gt(left)) {
          throw new BadRequestException(
            `${item.name}: only ${left.toString()} left to return`,
          );
        }
        let amount: Prisma.Decimal;
        let taxable: Prisma.Decimal;
        if (qty.eq(left)) {
          amount = item.lineTotal.sub(done.amount);
          taxable = item.taxableAmount.sub(done.taxable);
        } else {
          const share = qty.div(item.qty);
          amount = money(item.lineTotal.mul(share));
          taxable = money(item.taxableAmount.mul(share));
        }
        return {
          item,
          qty,
          amount,
          taxable,
          restock: input.restock ?? true,
        };
      });

      const grand = lines.reduce((s, l) => s.add(l.amount), ZERO);
      const taxable = lines.reduce((s, l) => s.add(l.taxable), ZERO);
      const total = grand.toDecimalPlaces(0, D.ROUND_HALF_UP);
      if (total.lte(0) && grand.lte(0)) {
        throw new BadRequestException('Nothing to refund on these items');
      }

      const { nextReturnNo } = await tx.store.update({
        where: { id: ctx.storeId },
        data: { nextReturnNo: { increment: 1 } },
        select: { nextReturnNo: true },
      });

      const ret = await tx.saleReturn.create({
        data: {
          storeId: ctx.storeId,
          returnNo: nextReturnNo - 1,
          saleId,
          customerId: sale.customerId,
          taxableAmount: taxable,
          taxAmount: grand.sub(taxable),
          roundOff: total.sub(grand),
          total,
          refundMode: dto.refundMode,
          reason: dto.reason,
          userId,
          items: {
            create: lines.map((l) => ({
              saleItemId: l.item.id,
              productId: l.item.productId,
              name: l.item.name,
              unit: l.item.unit,
              qty: l.qty,
              costPrice: l.item.costPrice,
              taxableAmount: l.taxable,
              taxAmount: l.amount.sub(l.taxable),
              amount: l.amount,
              restock: l.restock,
            })),
          },
        },
        select: { id: true },
      });

      if (dto.refundMode === PaymentMode.CREDIT && total.gt(0)) {
        await postCustomerEntry(tx, {
          storeId: ctx.storeId,
          customerId: sale.customerId!,
          type: CustomerLedgerType.RETURN,
          amount: total.neg(),
          userId,
          saleId,
          saleReturnId: ret.id,
        });
      }

      const restock = lines
        .filter((l) => l.restock && l.item.productId)
        .sort((a, b) => a.item.productId!.localeCompare(b.item.productId!));
      for (const l of restock) {
        await moveStock(tx, {
          storeId: ctx.storeId,
          productId: l.item.productId!,
          type: StockMovementType.SALE_RETURN,
          qtyChange: l.qty,
          userId,
          saleId,
          saleReturnId: ret.id,
        });
      }

      return tx.saleReturn.findUniqueOrThrow({
        where: { id: ret.id },
        include: returnDetail,
      });
    });
  }

  async list(ctx: StoreContext, q: ListReturnsQuery) {
    const { start, end } = istRange(q.from, q.to);
    const where: Prisma.SaleReturnWhereInput = {
      storeId: ctx.storeId,
      createdAt: { gte: start, lt: end },
    };
    const [items, total, sum] = await this.prisma.$transaction([
      this.prisma.saleReturn.findMany({
        where,
        orderBy: { returnNo: 'desc' },
        take: q.limit ?? 100,
        skip: q.offset ?? 0,
        include: {
          sale: { select: { id: true, billNo: true } },
          customer: { select: { id: true, name: true } },
          user: { select: { id: true, name: true } },
          _count: { select: { items: true } },
        },
      }),
      this.prisma.saleReturn.count({ where }),
      this.prisma.saleReturn.aggregate({ where, _sum: { total: true } }),
    ]);
    return { items, total, amount: sum._sum.total ?? ZERO };
  }

  async get(ctx: StoreContext, id: string) {
    const r = await this.prisma.saleReturn.findFirst({
      where: { id, storeId: ctx.storeId },
      include: returnDetail,
    });
    if (!r) throw new NotFoundException('Return not found');
    return r;
  }
}
