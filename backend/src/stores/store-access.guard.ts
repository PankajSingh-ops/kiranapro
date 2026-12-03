import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
  SetMetadata,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { isUUID } from 'class-validator';
import type { AuthUser } from '../auth/decorators/current-user.decorator';
import { Role } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';

export const ROLES_KEY = 'storeRoles';

/** Limit a store route to some roles. Without it, any member may call it. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

export type StoreContext = { storeId: string; role: Role };

type StoreRequest = Request & { user: AuthUser; store?: StoreContext };

/**
 * For routes under /stores/:storeId. Checks that the logged-in user works in
 * that store (and has the role, if @Roles is set). A user who is not a member
 * gets 404, so they can't even learn that the store exists.
 */
@Injectable()
export class StoreAccessGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<StoreRequest>();
    const storeId = req.params.storeId;
    if (typeof storeId !== 'string' || !isUUID(storeId)) {
      throw new NotFoundException('Store not found');
    }

    const membership = await this.prisma.membership.findUnique({
      where: { userId_storeId: { userId: req.user.id, storeId } },
      select: { role: true },
    });
    if (!membership) throw new NotFoundException('Store not found');

    const allowed = this.reflector.getAllAndOverride<Role[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (allowed && !allowed.includes(membership.role)) {
      throw new ForbiddenException('Your role cannot do this');
    }

    req.store = { storeId, role: membership.role };
    return true;
  }
}

/** The store the request is for, plus the caller's role in it. */
export const CurrentStore = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): StoreContext => {
    const req = ctx.switchToHttp().getRequest<StoreRequest>();
    return req.store!;
  },
);
