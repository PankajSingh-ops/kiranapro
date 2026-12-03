import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { Role } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import {
  AddMemberDto,
  CreateStoreDto,
  UpdateMemberDto,
  UpdateStoreDto,
} from './dto/store.dto';
import type { StoreContext } from './store-access.guard';

const memberSelect = {
  id: true,
  role: true,
  createdAt: true,
  user: { select: { id: true, name: true, email: true, phone: true } },
} as const;

@Injectable()
export class StoresService {
  constructor(private readonly prisma: PrismaService) {}

  /** Creates a store and makes the creator its owner. */
  async create(userId: string, dto: CreateStoreDto) {
    const store = await this.prisma.store.create({
      data: {
        ...dto,
        memberships: { create: { userId, role: Role.OWNER } },
      },
    });
    return { ...store, role: Role.OWNER };
  }

  async listForUser(userId: string) {
    const memberships = await this.prisma.membership.findMany({
      where: { userId },
      include: { store: true },
      orderBy: { createdAt: 'asc' },
    });
    return memberships.map((m) => ({ ...m.store, role: m.role }));
  }

  async get(ctx: StoreContext) {
    const store = await this.prisma.store.findUniqueOrThrow({
      where: { id: ctx.storeId },
    });
    return { ...store, role: ctx.role };
  }

  async update(ctx: StoreContext, dto: UpdateStoreDto) {
    const store = await this.prisma.store.update({
      where: { id: ctx.storeId },
      data: dto,
    });
    return { ...store, role: ctx.role };
  }

  listMembers(ctx: StoreContext) {
    return this.prisma.membership.findMany({
      where: { storeId: ctx.storeId },
      select: memberSelect,
      orderBy: { createdAt: 'asc' },
    });
  }

  /**
   * Adds a staff member. Owners can add managers and cashiers;
   * managers can add cashiers only.
   */
  async addMember(ctx: StoreContext, dto: AddMemberDto) {
    if (ctx.role === Role.MANAGER && dto.role !== Role.CASHIER) {
      throw new ForbiddenException('Managers can only add cashiers');
    }

    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true },
    });

    if (existing) {
      const already = await this.prisma.membership.findUnique({
        where: {
          userId_storeId: { userId: existing.id, storeId: ctx.storeId },
        },
      });
      if (already) {
        throw new ConflictException('This person already works in this store');
      }
      return this.prisma.membership.create({
        data: { userId: existing.id, storeId: ctx.storeId, role: dto.role },
        select: memberSelect,
      });
    }

    if (!dto.name || !dto.password) {
      throw new BadRequestException(
        'No account exists for this email. Give a name and password to create one.',
      );
    }
    return this.prisma.membership.create({
      data: {
        role: dto.role,
        store: { connect: { id: ctx.storeId } },
        user: {
          create: {
            name: dto.name,
            email: dto.email,
            passwordHash: await argon2.hash(dto.password),
          },
        },
      },
      select: memberSelect,
    });
  }

  async updateMember(
    ctx: StoreContext,
    membershipId: string,
    dto: UpdateMemberDto,
  ) {
    const member = await this.findStaffMember(ctx, membershipId);
    return this.prisma.membership.update({
      where: { id: member.id },
      data: { role: dto.role },
      select: memberSelect,
    });
  }

  async removeMember(ctx: StoreContext, membershipId: string) {
    const member = await this.findStaffMember(ctx, membershipId);
    await this.prisma.membership.delete({ where: { id: member.id } });
  }

  /** Finds a member of this store who is not the owner. */
  private async findStaffMember(ctx: StoreContext, membershipId: string) {
    const member = await this.prisma.membership.findFirst({
      where: { id: membershipId, storeId: ctx.storeId },
    });
    if (!member) throw new NotFoundException('Staff member not found');
    if (member.role === Role.OWNER) {
      throw new ForbiddenException('The owner cannot be changed or removed');
    }
    return member;
  }
}
