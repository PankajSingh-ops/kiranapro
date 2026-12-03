import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { dbDate, istRange, todayIST } from '../common/dates';
import { Prisma } from '../generated/prisma/client';
import { Role } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import type { StoreContext } from '../stores/store-access.guard';
import {
  CreateExpenseDto,
  EXPENSE_CATEGORIES,
  ListExpensesQuery,
} from './dto/expense.dto';

@Injectable()
export class ExpensesService {
  constructor(private readonly prisma: PrismaService) {}

  create(ctx: StoreContext, userId: string, dto: CreateExpenseDto) {
    const day = dto.date ?? todayIST();
    if (day > todayIST()) {
      throw new BadRequestException("Date can't be in the future");
    }
    return this.prisma.expense.create({
      data: {
        storeId: ctx.storeId,
        date: dbDate(day),
        category: dto.category,
        amount: dto.amount,
        paymentMode: dto.paymentMode,
        note: dto.note,
        userId,
      },
      include: { user: { select: { id: true, name: true } } },
    });
  }

  /** Cashiers see only what they entered. */
  async list(ctx: StoreContext, userId: string, q: ListExpensesQuery) {
    const range = istRange(q.from, q.to);
    const where: Prisma.ExpenseWhereInput = {
      storeId: ctx.storeId,
      date: { gte: dbDate(range.from), lte: dbDate(range.to) },
    };
    if (q.category) where.category = q.category;
    if (ctx.role === Role.CASHIER) where.userId = userId;

    const [items, total, byCategory] = await this.prisma.$transaction([
      this.prisma.expense.findMany({
        where,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: q.limit ?? 200,
        skip: q.offset ?? 0,
        include: { user: { select: { id: true, name: true } } },
      }),
      this.prisma.expense.count({ where }),
      this.prisma.expense.groupBy({
        by: ['category'],
        where,
        _sum: { amount: true },
        orderBy: { category: 'asc' },
      }),
    ]);
    const cats = byCategory.map((c) => ({
      category: c.category,
      amount: c._sum?.amount ?? new Prisma.Decimal(0),
    }));
    return {
      from: range.from,
      to: range.to,
      items,
      total,
      amount: cats.reduce((s, c) => s.add(c.amount), new Prisma.Decimal(0)),
      byCategory: cats.sort((a, b) => b.amount.comparedTo(a.amount)),
    };
  }

  /** Suggested names plus every name this shop has used */
  async categories(ctx: StoreContext) {
    const used = await this.prisma.expense.findMany({
      where: { storeId: ctx.storeId },
      distinct: ['category'],
      select: { category: true },
    });
    return [
      ...new Set([...EXPENSE_CATEGORIES, ...used.map((u) => u.category)]),
    ];
  }

  async remove(ctx: StoreContext, id: string) {
    const { count } = await this.prisma.expense.deleteMany({
      where: { id, storeId: ctx.storeId },
    });
    if (!count) throw new NotFoundException('Expense not found');
  }
}
