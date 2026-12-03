import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { istRange } from '../common/dates';
import { postCustomerEntry } from '../common/ledgers';
import { Prisma } from '../generated/prisma/client';
import {
  CustomerLedgerType,
  PaymentMode,
  Role,
  SaleStatus,
  StockMovementType,
} from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import type { StoreContext } from '../stores/store-access.guard';
import { BillError, computeBill, money } from './bill-math';
import { CancelSaleDto, CreateSaleDto, ListSalesQuery } from './dto/sale.dto';

const D = Prisma.Decimal;

export const saleDetail = {
  items: {
    orderBy: { position: 'asc' },
    include: { returnItems: { select: { qty: true } } },
  },
  payments: { orderBy: { amount: 'desc' } },
  customer: { select: { id: true, name: true, phone: true, balance: true } },
  returns: {
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      returnNo: true,
      total: true,
      refundMode: true,
      createdAt: true,
    },
  },
  cashier: { select: { id: true, name: true } },
  cancelledBy: { select: { id: true, name: true } },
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
} satisfies Prisma.SaleInclude;

@Injectable()
export class SalesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Saves a bill. In one database transaction it takes the next bill number,
   * saves the bill and its lines, and takes the items out of stock. If any
   * step fails, nothing is saved.
   *
   * Prices and GST come from the product list, never from the request.
   * Stock may go below zero: a shop must be able to sell what is on the
   * shelf even if the stock count is wrong. The Products page shows it.
   */
  async create(ctx: StoreContext, userId: string, dto: CreateSaleDto) {
    const ids = [...new Set(dto.items.map((i) => i.productId))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: ids }, storeId: ctx.storeId, isActive: true },
    });
    const byId = new Map(products.map((p) => [p.id, p]));
    const missing = ids.filter((id) => !byId.has(id));
    if (missing.length) {
      throw new BadRequestException(
        'Some items are no longer available. Remove them and try again.',
      );
    }

    const lines = dto.items.map((i) => {
      const p = byId.get(i.productId)!;
      if (p.unit === 'PCS' && !Number.isInteger(i.qty)) {
        throw new BadRequestException(`${p.name} is sold in whole pieces`);
      }
      return { input: i, product: p };
    });

    let bill: ReturnType<typeof computeBill>;
    try {
      bill = computeBill(
        lines.map(({ input, product }) => ({
          qty: input.qty,
          unitPrice: product.sellPrice,
          lineDiscount: input.lineDiscount,
          gstRate: product.gstRate,
        })),
        dto.billDiscount,
      );
    } catch (e) {
      if (e instanceof BillError) throw new BadRequestException(e.message);
      throw e;
    }

    const payments = this.payments(dto, bill.total);
    const credit = payments.get(PaymentMode.CREDIT) ?? new D(0);
    const cash = payments.get(PaymentMode.CASH);
    if (
      cash &&
      dto.amountReceived !== undefined &&
      cash.gt(dto.amountReceived)
    ) {
      throw new BadRequestException('Cash received is less than the cash due');
    }
    // The biggest payment names the bill's mode in lists and reports
    const mainMode = [...payments.entries()].sort((a, b) =>
      b[1].comparedTo(a[1]),
    )[0][0];

    const customer = dto.customerId
      ? await this.prisma.customer.findFirst({
          where: { id: dto.customerId, storeId: ctx.storeId, isActive: true },
        })
      : null;
    if (dto.customerId && !customer) {
      throw new BadRequestException('Customer not found');
    }
    if (credit.gt(0) && !customer) {
      throw new BadRequestException('Pick a customer to put this on udhaar');
    }

    return this.prisma.$transaction(async (tx) => {
      // Locks this store's row until the transaction ends, so bill numbers
      // never repeat or skip even with several counters billing at once.
      const { nextBillNo } = await tx.store.update({
        where: { id: ctx.storeId },
        data: { nextBillNo: { increment: 1 } },
        select: { nextBillNo: true },
      });

      const sale = await tx.sale.create({
        data: {
          storeId: ctx.storeId,
          billNo: nextBillNo - 1,
          cashierId: userId,
          customerId: customer?.id,
          customerName: dto.customerName ?? customer?.name,
          customerPhone: dto.customerPhone ?? customer?.phone ?? undefined,
          subtotal: bill.subtotal,
          billDiscount: bill.billDiscount,
          taxableAmount: bill.taxableAmount,
          cgst: bill.cgst,
          sgst: bill.sgst,
          roundOff: bill.roundOff,
          total: bill.total,
          paymentMode: mainMode,
          creditAmount: credit,
          amountReceived: cash ? dto.amountReceived : undefined,
          payments: {
            create: [...payments.entries()].map(([mode, amount]) => ({
              mode,
              amount,
            })),
          },
          items: {
            create: lines.map(({ input, product }, i) => ({
              position: i,
              productId: product.id,
              name: product.name,
              hsn: product.hsn,
              unit: product.unit,
              qty: input.qty,
              mrp: product.mrp,
              costPrice: product.costPrice,
              unitPrice: product.sellPrice,
              gstRate: product.gstRate,
              lineDiscount: bill.lines[i].lineDiscount,
              billDiscountShare: bill.lines[i].billDiscountShare,
              taxableAmount: bill.lines[i].taxableAmount,
              taxAmount: bill.lines[i].taxAmount,
              lineTotal: bill.lines[i].lineTotal,
            })),
          },
        },
        select: { id: true },
      });

      if (customer && credit.gt(0)) {
        const entry = await postCustomerEntry(tx, {
          storeId: ctx.storeId,
          customerId: customer.id,
          type: CustomerLedgerType.SALE,
          amount: credit,
          userId,
          saleId: sale.id,
        });
        // Checked after the balance moves, inside the transaction, so two
        // counters can't both slip under the limit at once
        if (
          customer.creditLimit !== null &&
          entry.balanceAfter.gt(customer.creditLimit)
        ) {
          throw new BadRequestException(
            `${customer.name} would owe ₹${entry.balanceAfter.toFixed(2)}, over the udhaar limit of ₹${customer.creditLimit.toFixed(2)}`,
          );
        }
      }

      // Same order everywhere (by product id), so concurrent bills and
      // cancellations can't deadlock on each other's rows
      const byProduct = [...lines].sort((x, y) =>
        x.product.id.localeCompare(y.product.id),
      );
      for (const { input, product } of byProduct) {
        const updated = await tx.product.update({
          where: { id: product.id },
          data: { stockQty: { decrement: input.qty } },
          select: { stockQty: true },
        });
        await tx.stockMovement.create({
          data: {
            storeId: ctx.storeId,
            productId: product.id,
            userId,
            saleId: sale.id,
            type: StockMovementType.SALE,
            qtyChange: -input.qty,
            balanceAfter: updated.stockQty,
          },
        });
      }

      return tx.sale.findUniqueOrThrow({
        where: { id: sale.id },
        include: saleDetail,
      });
    });
  }

  /**
   * Turns the request into one amount per payment mode and checks they add
   * up to the bill total exactly.
   */
  private payments(dto: CreateSaleDto, total: Prisma.Decimal) {
    if (!dto.payments && !dto.paymentMode) {
      throw new BadRequestException('Say how the bill was paid');
    }
    const out = new Map<PaymentMode, Prisma.Decimal>();
    if (!dto.payments) {
      out.set(dto.paymentMode!, total);
      return out;
    }
    for (const p of dto.payments) {
      out.set(p.mode, money(p.amount).add(out.get(p.mode) ?? 0));
    }
    const sum = [...out.values()].reduce((s, v) => s.add(v), new D(0));
    if (!sum.eq(total)) {
      throw new BadRequestException(
        `Payments add up to ₹${sum.toFixed(2)} but the bill total is ₹${total.toFixed(2)}`,
      );
    }
    return out;
  }

  /** Cashiers see only their own bills. */
  async list(ctx: StoreContext, userId: string, query: ListSalesQuery) {
    const where: Prisma.SaleWhereInput = { storeId: ctx.storeId };
    if (query.billNo) {
      where.billNo = query.billNo;
    } else {
      const { start, end } = istRange(query.from, query.to);
      where.createdAt = { gte: start, lt: end };
    }
    if (query.status) where.status = query.status;
    if (query.customerId) where.customerId = query.customerId;
    if (ctx.role === Role.CASHIER) where.cashierId = userId;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.sale.findMany({
        where,
        orderBy: { billNo: 'desc' },
        take: query.limit ?? 100,
        skip: query.offset ?? 0,
        include: {
          cashier: { select: { id: true, name: true } },
          payments: { select: { mode: true, amount: true } },
          _count: { select: { items: true, returns: true } },
        },
      }),
      this.prisma.sale.count({ where }),
    ]);
    return { items, total };
  }

  async get(ctx: StoreContext, userId: string, id: string) {
    const sale = await this.prisma.sale.findFirst({
      where: {
        id,
        storeId: ctx.storeId,
        ...(ctx.role === Role.CASHIER ? { cashierId: userId } : {}),
      },
      include: saleDetail,
    });
    if (!sale) throw new NotFoundException('Bill not found');
    return sale;
  }

  /** Cancels a bill and puts its items back in stock. Owner or manager only. */
  async cancel(
    ctx: StoreContext,
    userId: string,
    id: string,
    dto: CancelSaleDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      // Only flips a COMPLETED bill, so two people can't cancel it twice
      const { count } = await tx.sale.updateMany({
        where: { id, storeId: ctx.storeId, status: SaleStatus.COMPLETED },
        data: {
          status: SaleStatus.CANCELLED,
          cancelledAt: new Date(),
          cancelledById: userId,
          cancelReason: dto.reason,
        },
      });
      if (!count) {
        const exists = await tx.sale.findFirst({
          where: { id, storeId: ctx.storeId },
          select: { id: true },
        });
        if (!exists) throw new NotFoundException('Bill not found');
        throw new ConflictException('This bill is already cancelled');
      }

      const sale = await tx.sale.findUniqueOrThrow({
        where: { id },
        select: {
          customerId: true,
          creditAmount: true,
          _count: { select: { returns: true } },
        },
      });
      if (sale._count.returns) {
        throw new ConflictException(
          'Items from this bill were returned, so it can no longer be cancelled',
        );
      }
      if (sale.customerId && sale.creditAmount.gt(0)) {
        await postCustomerEntry(tx, {
          storeId: ctx.storeId,
          customerId: sale.customerId,
          type: CustomerLedgerType.SALE_CANCELLED,
          amount: sale.creditAmount.neg(),
          userId,
          saleId: id,
          note: dto.reason,
        });
      }

      const items = await tx.saleItem.findMany({
        where: { saleId: id, productId: { not: null } },
        orderBy: { productId: 'asc' },
      });
      for (const item of items) {
        const updated = await tx.product.update({
          where: { id: item.productId! },
          data: { stockQty: { increment: item.qty } },
          select: { stockQty: true },
        });
        await tx.stockMovement.create({
          data: {
            storeId: ctx.storeId,
            productId: item.productId!,
            userId,
            saleId: id,
            type: StockMovementType.SALE_CANCELLED,
            qtyChange: item.qty,
            balanceAfter: updated.stockQty,
          },
        });
      }

      return tx.sale.findUniqueOrThrow({ where: { id }, include: saleDetail });
    });
  }
}
