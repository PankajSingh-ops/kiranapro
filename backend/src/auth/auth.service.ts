import {
  ConflictException,
  Injectable,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto, RegisterDto } from './dto/auth.dto';

export const REFRESH_TOKEN_DAYS = 30;
// If a just-rotated refresh token is presented again within this window,
// treat it as two tabs refreshing at once, not as a stolen token.
const REUSE_GRACE_MS = 10_000;

const publicUser = {
  id: true,
  name: true,
  email: true,
  phone: true,
  createdAt: true,
} as const;

export type IssuedTokens = {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
};

@Injectable()
export class AuthService implements OnModuleInit {
  // Used so a login for an unknown email takes as long as a wrong password,
  // which stops attackers from discovering which emails are registered.
  private dummyHash = '';

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async onModuleInit() {
    this.dummyHash = await argon2.hash(randomBytes(16).toString('hex'));
  }

  async register(dto: RegisterDto) {
    await this.assertEmailAndPhoneFree(dto.email, dto.phone);
    const user = await this.prisma.user.create({
      data: {
        name: dto.name,
        email: dto.email,
        phone: dto.phone,
        passwordHash: await argon2.hash(dto.password),
      },
      select: publicUser,
    });
    return { user, tokens: await this.issueTokens(user.id) };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    const ok = await argon2.verify(
      user?.passwordHash ?? this.dummyHash,
      dto.password,
    );
    if (!user || !ok) {
      throw new UnauthorizedException('Wrong email or password');
    }
    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        createdAt: user.createdAt,
      },
      tokens: await this.issueTokens(user.id),
    };
  }

  /** Swap a valid refresh token for a new pair (the old one stops working). */
  async refresh(rawToken: string | undefined): Promise<IssuedTokens> {
    if (!rawToken) throw new UnauthorizedException('Not logged in');

    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(rawToken) },
    });
    if (!stored) throw new UnauthorizedException('Not logged in');

    if (stored.revokedAt) {
      const sinceRevoked = Date.now() - stored.revokedAt.getTime();
      if (sinceRevoked > REUSE_GRACE_MS) {
        // An old token is being reused: it may have been stolen.
        // Log this user out everywhere to be safe.
        await this.revokeAll(stored.userId);
      }
      throw new UnauthorizedException('Session ended, please log in again');
    }
    if (stored.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('Session expired, please log in again');
    }

    const { count } = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) {
      throw new UnauthorizedException('Session ended, please log in again');
    }
    return this.issueTokens(stored.userId);
  }

  async logout(rawToken: string | undefined) {
    if (!rawToken) return;
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        ...publicUser,
        memberships: {
          select: {
            role: true,
            store: { select: { id: true, name: true, city: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!user) throw new UnauthorizedException('Account not found');
    const { memberships, ...rest } = user;
    return {
      ...rest,
      stores: memberships.map((m) => ({ ...m.store, role: m.role })),
    };
  }

  async assertEmailAndPhoneFree(email: string, phone?: string) {
    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ email }, ...(phone ? [{ phone }] : [])] },
      select: { email: true },
    });
    if (existing) {
      throw new ConflictException(
        existing.email === email
          ? 'An account with this email already exists'
          : 'An account with this phone number already exists',
      );
    }
  }

  private async issueTokens(userId: string): Promise<IssuedTokens> {
    const accessToken = await this.jwt.signAsync({
      sub: userId,
      typ: 'access',
    });
    const refreshToken = randomBytes(48).toString('base64url');
    const refreshExpiresAt = new Date(
      Date.now() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000,
    );
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: hashToken(refreshToken),
        expiresAt: refreshExpiresAt,
      },
    });
    return { accessToken, refreshToken, refreshExpiresAt };
  }

  private async revokeAll(userId: string) {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}

// Refresh tokens are long random strings, so a fast hash is enough
// (no need for argon2 here) and lets us look them up directly.
function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}
