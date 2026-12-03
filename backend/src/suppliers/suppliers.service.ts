import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { postSupplierEntry } from '../common/ledgers';
import { Prisma } from '../generated/prisma/client';
import { SupplierLedgerType } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import type { StoreContext } from '../stores/store-access.guard';
import {
  CreateSupplierWithOpeningDto,
  ListSuppliersQuery,
  PaySupplierDto,
  UpdateSupplierDto,
} from './dto/supplier.dto';

const isUniqueError = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
const NAME_TAKEN = 'A supplier with this name already exists';

@Injectable()
export class SuppliersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(ctx: StoreContext, q: ListSuppliersQuery) {
    const where: Prisma.SupplierWhereInput = { storeId: ctx.storeId };
    if (!q.includeInactive) where.isActive = true;
    if (q.owing) where.balance = { gt: 0 };
    if (q.q) {
      where.OR = [
        { name: { contains: q.q, mode: 'insensitive' } },
        { phone: { startsWith: q.q } },
      ];
    }
    const [items, total, owed] = await this.prisma.$transaction([
      this.prisma.supplier.findMany({
        where,
        orderBy: { name: 'asc' },
        take: q.limit ?? 200,
        skip: q.offset ?? 0,
      }),
      this.prisma.supplier.count({ where }),
      this.prisma.supplier.aggregate({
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
        suppliers: owed._count,
      },
    };
  }

  async get(ctx: StoreContext, id: string) {
    const s = await this.prisma.supplier.findFirst({
      where: { id, storeId: ctx.storeId },
    });
    if (!s) throw new NotFoundException('Supplier not found');
    return s;
  }

  async create(
    ctx: StoreContext,
    userId: string,
    dto: CreateSupplierWithOpeningDto,
  ) {
    const { openingBalance, ...data } = dto;
    try {
      return await this.prisma.$transaction(async (tx) => {
        const s = await tx.supplier.create({
          data: { ...data, storeId: ctx.storeId },
        });
        if (openingBalance) {
          await postSupplierEntry(tx, {
            storeId: ctx.storeId,
            supplierId: s.id,
            type: SupplierLedgerType.OPENING,
            amount: openingBalance,
            userId,
            note: 'Opening balance',
          });
        }
        return tx.supplier.findUniqueOrThrow({ where: { id: s.id } });
      });
    } catch (e) {
      if (isUniqueError(e)) throw new ConflictException(NAME_TAKEN);
      throw e;
    }
  }

  async update(ctx: StoreContext, id: string, dto: UpdateSupplierDto) {
    await this.get(ctx, id);
    if (dto.name === null) delete dto.name;
    try {
      return await this.prisma.supplier.update({ where: { id }, data: dto });
    } catch (e) {
      if (isUniqueError(e)) throw new ConflictException(NAME_TAKEN);
      throw e;
    }
  }

  async ledger(ctx: StoreContext, id: string) {
    const supplier = await this.get(ctx, id);
    const entries = await this.prisma.supplierLedgerEntry.findMany({
      where: { supplierId: id, storeId: ctx.storeId },
      orderBy: { createdAt: 'desc' },
      take: 300,
      include: {
        user: { select: { id: true, name: true } },
        purchase: {
          select: { id: true, purchaseNo: true, supplierBillNo: true },
        },
      },
    });
    return { supplier, entries };
  }

  async pay(
    ctx: StoreContext,
    userId: string,
    id: string,
    dto: PaySupplierDto,
  ) {
    await this.get(ctx, id);
    return this.prisma.$transaction(async (tx) => {
      const entry = await postSupplierEntry(tx, {
        storeId: ctx.storeId,
        supplierId: id,
        type: SupplierLedgerType.PAYMENT,
        amount: -dto.amount,
        paymentMode: dto.mode,
        note: dto.note,
        userId,
      });
      const supplier = await tx.supplier.findUniqueOrThrow({ where: { id } });
      return { entry, supplier };
    });
  }
}
