import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { postCustomerEntry } from '../common/ledgers';
import { Prisma } from '../generated/prisma/client';
import { CustomerLedgerType } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import type { StoreContext } from '../stores/store-access.guard';
import {
  AdjustBalanceDto,
  CreateCustomerWithOpeningDto,
  ListCustomersQuery,
  ReceivePaymentDto,
  UpdateCustomerDto,
} from './dto/customer.dto';

const isUniqueError = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
const PHONE_TAKEN = 'Another customer already has this mobile number';

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(ctx: StoreContext, q: ListCustomersQuery) {
    const where: Prisma.CustomerWhereInput = { storeId: ctx.storeId };
    if (!q.includeInactive) where.isActive = true;
    if (q.owing) where.balance = { gt: 0 };
    if (q.q) {
      where.OR = [
        { name: { contains: q.q, mode: 'insensitive' } },
        { phone: { startsWith: q.q } },
      ];
    }
    const [items, total, owed] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        orderBy:
          q.sort === 'balance'
            ? [{ balance: 'desc' }, { name: 'asc' }]
            : { name: 'asc' },
        take: q.limit ?? 100,
        skip: q.offset ?? 0,
      }),
      this.prisma.customer.count({ where }),
      // Total udhaar outstanding in the shop, whatever the filter
      this.prisma.customer.aggregate({
        where: { storeId: ctx.storeId, balance: { gt: 0 } },
        _sum: { balance: true },
        _count: true,
      }),
    ]);
    return {
      items,
      total,
      outstanding: {
        amount: owed._sum.balance ?? new Prisma.Decimal(0),
        customers: owed._count,
      },
    };
  }

  async get(ctx: StoreContext, id: string) {
    const c = await this.prisma.customer.findFirst({
      where: { id, storeId: ctx.storeId },
    });
    if (!c) throw new NotFoundException('Customer not found');
    return c;
  }

  async create(
    ctx: StoreContext,
    userId: string,
    dto: CreateCustomerWithOpeningDto,
  ) {
    const { openingBalance, ...data } = dto;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const c = await tx.customer.create({
          data: { ...data, storeId: ctx.storeId },
        });
        if (openingBalance) {
          await postCustomerEntry(tx, {
            storeId: ctx.storeId,
            customerId: c.id,
            type: CustomerLedgerType.OPENING,
            amount: openingBalance,
            userId,
            note: 'Opening balance',
          });
        }
        return tx.customer.findUniqueOrThrow({ where: { id: c.id } });
      });
    } catch (e) {
      if (isUniqueError(e)) throw new ConflictException(PHONE_TAKEN);
      throw e;
    }
  }

  async update(ctx: StoreContext, id: string, dto: UpdateCustomerDto) {
    await this.get(ctx, id);
    if (dto.name === null) delete dto.name;
    try {
      return await this.prisma.customer.update({ where: { id }, data: dto });
    } catch (e) {
      if (isUniqueError(e)) throw new ConflictException(PHONE_TAKEN);
      throw e;
    }
  }

  async ledger(ctx: StoreContext, id: string, limit = 200) {
    const customer = await this.get(ctx, id);
    const entries = await this.prisma.customerLedgerEntry.findMany({
      where: { customerId: id, storeId: ctx.storeId },
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 500),
      include: {
        user: { select: { id: true, name: true } },
        sale: { select: { id: true, billNo: true, total: true } },
        saleReturn: { select: { id: true, returnNo: true } },
      },
    });
    return { customer, entries };
  }

  receivePayment(
    ctx: StoreContext,
    userId: string,
    id: string,
    dto: ReceivePaymentDto,
  ) {
    return this.post(ctx, id, {
      type: CustomerLedgerType.PAYMENT,
      amount: -dto.amount,
      paymentMode: dto.mode,
      note: dto.note,
      userId,
    });
  }

  adjust(ctx: StoreContext, userId: string, id: string, dto: AdjustBalanceDto) {
    return this.post(ctx, id, {
      type: CustomerLedgerType.ADJUSTMENT,
      amount: dto.amount,
      note: dto.note,
      userId,
    });
  }

  private async post(
    ctx: StoreContext,
    id: string,
    e: Omit<Parameters<typeof postCustomerEntry>[1], 'storeId' | 'customerId'>,
  ) {
    await this.get(ctx, id);
    return this.prisma.$transaction(async (tx) => {
      const entry = await postCustomerEntry(tx, {
        ...e,
        storeId: ctx.storeId,
        customerId: id,
      });
      const customer = await tx.customer.findUniqueOrThrow({ where: { id } });
      return { entry, customer };
    });
  }
}
