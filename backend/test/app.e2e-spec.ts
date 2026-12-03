import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';

// Runs against the database in .env. Every account it makes uses a
// unique "@e2e.test" email and is deleted at the end.
describe('Phase 0 flow (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const run = randomUUID().slice(0, 8);
  const ownerEmail = `owner-${run}@e2e.test`;
  const cashierEmail = `cashier-${run}@e2e.test`;
  const outsiderEmail = `outsider-${run}@e2e.test`;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.store.deleteMany({
      where: { memberships: { some: { user: { email: ownerEmail } } } },
    });
    await prisma.user.deleteMany({
      where: { email: { in: [ownerEmail, cashierEmail, outsiderEmail] } },
    });
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('reports health', async () => {
    await http()
      .get('/api/health')
      .expect(200, { status: 'ok', database: 'up' });
  });

  it('runs register → store → staff → refresh → logout', async () => {
    // Register an owner
    const reg = await http()
      .post('/api/auth/register')
      .send({ name: 'Test Owner', email: ownerEmail, password: 'secret123' })
      .expect(201);
    const token = reg.body.accessToken as string;
    const cookie = reg.headers['set-cookie'] as unknown as string[];
    expect(cookie.join(';')).toContain('kp_refresh=');
    expect(cookie.join(';')).toContain('HttpOnly');
    expect(reg.body.user.passwordHash).toBeUndefined();

    // Same email again is refused
    await http()
      .post('/api/auth/register')
      .send({ name: 'Again', email: ownerEmail, password: 'secret123' })
      .expect(409);

    // Wrong password is refused
    await http()
      .post('/api/auth/login')
      .send({ email: ownerEmail, password: 'wrong-pass' })
      .expect(401);

    // Without a token, store routes are refused
    await http().get('/api/stores').expect(401);

    // Create a store; owner role comes back
    const store = await http()
      .post('/api/stores')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Test Kirana', gstin: '09abcde1234f1z5', pincode: '' })
      .expect(201);
    expect(store.body.role).toBe('OWNER');
    expect(store.body.gstin).toBe('09ABCDE1234F1Z5');
    const storeId = store.body.id as string;

    // Bad GSTIN is rejected by validation
    await http()
      .patch(`/api/stores/${storeId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ gstin: 'NOTAGSTIN' })
      .expect(400);

    // Add a cashier with a new account
    const added = await http()
      .post(`/api/stores/${storeId}/members`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        email: cashierEmail,
        name: 'Test Cashier',
        password: 'cashier123',
        role: 'CASHIER',
      })
      .expect(201);
    expect(added.body.role).toBe('CASHIER');

    // Cashier can see the store but not staff or settings
    const cashier = await http()
      .post('/api/auth/login')
      .send({ email: cashierEmail, password: 'cashier123' })
      .expect(200);
    const cashierToken = cashier.body.accessToken as string;
    await http()
      .get(`/api/stores/${storeId}`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(200);
    await http()
      .get(`/api/stores/${storeId}/members`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .expect(403);
    await http()
      .patch(`/api/stores/${storeId}`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ name: 'Hijacked' })
      .expect(403);

    // Someone outside the store gets 404, not 403
    const outsider = await http()
      .post('/api/auth/register')
      .send({ name: 'Outsider', email: outsiderEmail, password: 'secret123' })
      .expect(201);
    await http()
      .get(`/api/stores/${storeId}`)
      .set('Authorization', `Bearer ${outsider.body.accessToken}`)
      .expect(404);

    // The owner can't be removed
    const members = await http()
      .get(`/api/stores/${storeId}/members`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(members.body).toHaveLength(2);
    const ownerMember = members.body.find(
      (m: { role: string }) => m.role === 'OWNER',
    );
    await http()
      .delete(`/api/stores/${storeId}/members/${ownerMember.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    // Refresh gives a new token; the old refresh cookie then stops working
    const refreshed = await http()
      .post('/api/auth/refresh')
      .set('Cookie', cookie)
      .expect(200);
    expect(refreshed.body.accessToken).toBeDefined();
    const newCookie = refreshed.headers['set-cookie'] as unknown as string[];

    // /me lists the store
    const me = await http()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${refreshed.body.accessToken}`)
      .expect(200);
    expect(me.body.stores).toEqual([
      expect.objectContaining({ id: storeId, role: 'OWNER' }),
    ]);

    // Logout ends the session
    await http().post('/api/auth/logout').set('Cookie', newCookie).expect(204);
    await http().post('/api/auth/refresh').set('Cookie', newCookie).expect(401);
  });
});
