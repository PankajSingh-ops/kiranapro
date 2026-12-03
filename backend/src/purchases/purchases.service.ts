import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { dbDate, todayIST } from '../common/dates';
import { moveStock, postSupplierEntry } from '../common/ledgers';
import { Prisma } from '../generated/prisma/client';
import {
  PurchaseStatus,
  StockMovementType,
  SupplierLedgerType,
} from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { money } from '../sales/bill-math';
import type { StoreContext } from '../stores/store-access.guard';
import {
  CancelPurchaseDto,
  CreatePurchaseDto,
  ListPurchasesQuery,
} from './dto/purchase.dto';

const D = Prisma.Decimal;
const ZERO = new D(0);

const purchaseDetail = {
  items: { orderBy: { position: 'asc' } },
  supplier: { select: { id: true, name: true, phone: true, balance: true } },
  user: { select: { id: true, name: true } },
} satisfies Prisma.PurchaseInclude;

@Injectable()
export class PurchasesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Saves a supplier's bill: adds the items to stock, updates cost prices
   * (and selling price / MRP where given), and puts the amount on the
   * supplier's account, minus anything paid now. All or nothing.
   */
  async create(ctx: StoreContext, userId: string, dto: CreatePurchaseDto) {
    const billDay = dto.billDate ?? todayIST();
    if (billDay > todayIST()) {
      throw new BadRequestException("Bill date can't be in the future");
    }

    const supplier = dto.supplierId
      ? await this.prisma.supplier.findFirst({
          where: { id: dto.supplierId, storeId: ctx.storeId },
        })
      : null;
    if (dto.supplierId && !supplier) {
      throw new BadRequestException('Supplier not found');
    }

    const ids = [...new Set(dto.items.map((i) => i.productId))];
    if (ids.length !== dto.items.length) {
      throw new BadRequestException('Each product can be listed only once');
    }
    const products = await this.prisma.product.findMany({
      where: { id: { in: ids }, storeId: ctx.storeId },
    });
    const byId = new Map(products.map((p) => [p.id, p]));
    if (products.length !== ids.length) {
      throw new BadRequestException('Some products were not found');
    }

    const lines = dto.items.map((i) => {
      const p = byId.get(i.productId)!;
      if (p.unit === 'PCS' && !Number.isInteger(i.qty)) {
        throw new BadRequestException(`${p.name} is counted in whole pieces`);
      }
      return {
        input: i,
        product: p,
        lineTotal: money(new D(i.qty).mul(i.unitCost)),
      };
    });

    const itemsTotal = lines.reduce((s, l) => s.add(l.lineTotal), ZERO);
    const discount = money(dto.discount ?? 0);
    const otherCharges = money(dto.otherCharges ?? 0);
    const total = itemsTotal.sub(discount).add(otherCharges);
    if (total.lt(0)) {
      throw new BadRequestException('Discount is more than the bill');
    }
    const paid = money(dto.paidAmount ?? (supplier ? 0 : total));
    if (paid.gt(total)) {
      throw new BadRequestException(
        'Paid is more than the bill. Record an advance from the supplier page.',
      );
    }
    if (!supplier && !paid.eq(total)) {
      throw new BadRequestException(
        'Pick a supplier to buy on credit; without one the bill must be paid in full',
      );
    }
    if (paid.gt(0) && !dto.paymentMode) {
      throw new BadRequestException('Say how the payment was made');
    }

    return this.prisma.$transaction(async (tx) => {
      const { nextPurchaseNo } = await tx.store.update({
        where: { id: ctx.storeId },
        data: { nextPurchaseNo: { increment: 1 } },
        select: { nextPurchaseNo: true },
      });

      const purchase = await tx.purchase.create({
        data: {
          storeId: ctx.storeId,
          purchaseNo: nextPurchaseNo - 1,
          supplierId: supplier?.id,
          supplierBillNo: dto.supplierBillNo,
          billDate: dbDate(billDay),
          itemsTotal,
          discount,
          otherCharges,
          total,
          paidAmount: paid,
          paymentMode: paid.gt(0) ? dto.paymentMode : undefined,
          note: dto.note,
          userId,
          items: {
            create: lines.map(({ input, product, lineTotal }, i) => ({
              position: i,
              productId: product.id,
              name: product.name,
              unit: product.unit,
              qty: input.qty,
              unitCost: input.unitCost,
              gstRate: product.gstRate,
              lineTotal,
            })),
          },
        },
        select: { id: true },
      });

      const sorted = [...lines].sort((a, b) =>
        a.product.id.localeCompare(b.product.id),
      );
      for (const { input, product } of sorted) {
        await moveStock(tx, {
          storeId: ctx.storeId,
          productId: product.id,
          type: StockMovementType.PURCHASE,
          qtyChange: input.qty,
          userId,
          purchaseId: purchase.id,
        });
        const prices: Prisma.ProductUpdateInput = {};
        if (dto.updateCostPrice !== false) prices.costPrice = input.unitCost;
        if (input.sellPrice !== undefined) prices.sellPrice = input.sellPrice;
        if (input.mrp !== undefined) prices.mrp = input.mrp;
        if (Object.keys(prices).length) {
          await tx.product.update({ where: { id: product.id }, data: prices });
        }
      }

      if (supplier) {
        await postSupplierEntry(tx, {
          storeId: ctx.storeId,
          supplierId: supplier.id,
          type: SupplierLedgerType.PURCHASE,
          amount: total,
          userId,
          purchaseId: purchase.id,
        });
        if (paid.gt(0)) {
          await postSupplierEntry(tx, {
            storeId: ctx.storeId,
            supplierId: supplier.id,
            type: SupplierLedgerType.PAYMENT,
            amount: paid.neg(),
            paymentMode: dto.paymentMode,
            userId,
            purchaseId: purchase.id,
          });
        }
      }

      return tx.purchase.findUniqueOrThrow({
        where: { id: purchase.id },
        include: purchaseDetail,
      });
    });
  }

  async list(ctx: StoreContext, q: ListPurchasesQuery) {
    const to = q.to ?? todayIST();
    const from = q.from ?? addDays(to, -29);
    const where: Prisma.PurchaseWhereInput = {
      storeId: ctx.storeId,
      billDate: { gte: dbDate(from), lte: dbDate(to) },
    };
    if (q.supplierId) where.supplierId = q.supplierId;

    const [items, total, sum] = await this.prisma.$transaction([
      this.prisma.purchase.findMany({
        where,
        orderBy: [{ billDate: 'desc' }, { purchaseNo: 'desc' }],
        take: q.limit ?? 100,
        skip: q.offset ?? 0,
        include: {
          supplier: { select: { id: true, name: true } },
          _count: { select: { items: true } },
        },
      }),
      this.prisma.purchase.count({ where }),
      this.prisma.purchase.aggregate({
        where: { ...where, status: PurchaseStatus.COMPLETED },
        _sum: { total: true },
      }),
    ]);
    return { items, total, amount: sum._sum.total ?? ZERO, from, to };
  }

  async get(ctx: StoreContext, id: string) {
    const p = await this.prisma.purchase.findFirst({
      where: { id, storeId: ctx.storeId },
      include: purchaseDetail,
    });
    if (!p) throw new NotFoundException('Purchase not found');
    return p;
  }

  /**
   * Cancels a purchase entered by mistake: takes the items back out of
   * stock and the amount off the supplier's account. Payments already made
   * stay on the account (as an advance) until settled.
   */
  async cancel(
    ctx: StoreContext,
    userId: string,
    id: string,
    dto: CancelPurchaseDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.purchase.updateMany({
        where: { id, storeId: ctx.storeId, status: PurchaseStatus.COMPLETED },
        data: {
          status: PurchaseStatus.CANCELLED,
          cancelledAt: new Date(),
          cancelReason: dto.reason,
        },
      });
      if (!count) {
        const exists = await tx.purchase.findFirst({
          where: { id, storeId: ctx.storeId },
          select: { id: true },
        });
        if (!exists) throw new NotFoundException('Purchase not found');
        throw new ConflictException('This purchase is already cancelled');
      }

      const p = await tx.purchase.findUniqueOrThrow({
        where: { id },
        include: { items: { orderBy: { productId: 'asc' } } },
      });
      for (const item of p.items) {
        if (!item.productId) continue;
        await moveStock(tx, {
          storeId: ctx.storeId,
          productId: item.productId,
          type: StockMovementType.PURCHASE_CANCELLED,
          qtyChange: item.qty.neg(),
          userId,
          purchaseId: id,
          note: dto.reason,
        });
      }
      if (p.supplierId) {
        await postSupplierEntry(tx, {
          storeId: ctx.storeId,
          supplierId: p.supplierId,
          type: SupplierLedgerType.PURCHASE_CANCELLED,
          amount: p.total.neg(),
          userId,
          purchaseId: id,
          note: dto.reason,
        });
      }
      return tx.purchase.findUniqueOrThrow({
        where: { id },
        include: purchaseDetail,
      });
    });
  }
}

function addDays(day: string, days: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
