import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';

// Products → billing → stock → reports. Runs against the database in .env
// and deletes everything it made at the end.
describe('Phase 1 flow (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const run = randomUUID().slice(0, 8);
  const ownerEmail = `p1-owner-${run}@e2e.test`;
  const cashierEmail = `p1-cashier-${run}@e2e.test`;
  const outsiderEmail = `p1-outsider-${run}@e2e.test`;

  let owner: string;
  let cashier: string;
  let outsider: string;
  let storeId: string;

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

    const reg = (email: string) =>
      request(app.getHttpServer())
        .post('/api/auth/register')
        .send({ name: 'P1 Test', email, password: 'secret123' })
        .expect(201)
        .then((r) => r.body.accessToken as string);
    owner = await reg(ownerEmail);
    outsider = await reg(outsiderEmail);

    const store = await request(app.getHttpServer())
      .post('/api/stores')
      .set('Authorization', `Bearer ${owner}`)
      .send({ name: 'P1 Kirana' })
      .expect(201);
    storeId = store.body.id;

    await request(app.getHttpServer())
      .post(`/api/stores/${storeId}/members`)
      .set('Authorization', `Bearer ${owner}`)
      .send({
        email: cashierEmail,
        name: 'P1 Cashier',
        password: 'cashier123',
        role: 'CASHIER',
      })
      .expect(201);
    cashier = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: cashierEmail, password: 'cashier123' })
      .expect(200)
      .then((r) => r.body.accessToken as string);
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

  const as = (token: string) => ({
    get: (path: string) =>
      request(app.getHttpServer())
        .get(`/api/stores/${storeId}${path}`)
        .set('Authorization', `Bearer ${token}`),
    post: (path: string, body?: object) =>
      request(app.getHttpServer())
        .post(`/api/stores/${storeId}${path}`)
        .set('Authorization', `Bearer ${token}`)
        .send(body),
    patch: (path: string, body: object) =>
      request(app.getHttpServer())
        .patch(`/api/stores/${storeId}${path}`)
        .set('Authorization', `Bearer ${token}`)
        .send(body),
  });

  it('runs products → bills → cancel → stock → reports', async () => {
    const o = as(owner);
    const c = as(cashier);

    // --- Products
    const cat = await o.post('/categories', { name: 'Grocery' }).expect(201);
    await o.post('/categories', { name: 'Grocery' }).expect(409);

    const salt = await o
      .post('/products', {
        name: 'Tata Salt 1kg',
        categoryId: cat.body.id,
        barcode: '8901058000016',
        hsn: '2501',
        unit: 'PCS',
        mrp: 30,
        costPrice: '50',
        sellPrice: '59',
        gstRate: 18,
        openingStock: 10,
        lowStockLevel: 3,
      })
      .expect(201);
    expect(salt.body.stockQty).toBe('10');
    expect(salt.body.category.name).toBe('Grocery');

    const sugar = await o
      .post('/products', {
        name: 'Sugar (loose)',
        unit: 'KG',
        costPrice: 40,
        sellPrice: 46,
        gstRate: 5,
        openingStock: 5,
      })
      .expect(201);

    // Barcode must be unique in the shop; GST rate must be a real slab
    await o
      .post('/products', {
        name: 'Copy',
        barcode: '8901058000016',
        sellPrice: 1,
      })
      .expect(409);
    await o
      .post('/products', { name: 'Bad GST', sellPrice: 1, gstRate: 7 })
      .expect(400);

    // Cashiers can look up but not add products
    await c.post('/products', { name: 'Nope', sellPrice: 1 }).expect(403);
    const search = await c.get('/products?q=salt').expect(200);
    expect(search.body.total).toBe(1);
    const scanned = await c.get('/products/barcode/8901058000016').expect(200);
    expect(scanned.body.id).toBe(salt.body.id);
    await c.get('/products/barcode/0000').expect(404);

    // Import: new category is created, repeated barcode is skipped
    const imported = await o
      .post('/products/import', {
        rows: [
          {
            name: 'Parle-G 100g',
            category: 'Biscuits',
            barcode: '8901719110016',
            sellPrice: '10',
            gstRate: '18',
            openingStock: '48',
          },
          { name: 'Dup Salt', barcode: '8901058000016', sellPrice: 20 },
        ],
      })
      .expect(201);
    expect(imported.body.created).toBe(1);
    expect(imported.body.skipped).toEqual([
      expect.objectContaining({ row: 2, reason: 'Barcode already used' }),
    ]);
    const cats = await c.get('/categories').expect(200);
    expect(cats.body.map((x: { name: string }) => x.name)).toEqual([
      'Biscuits',
      'Grocery',
    ]);

    // --- Billing (cashier)
    // 2 x 59 + 0.75 kg x 46 = 118 + 34.50 = 152.50 → rounds to 153
    const bill1 = await c
      .post('/sales', {
        items: [
          { productId: salt.body.id, qty: 2 },
          { productId: sugar.body.id, qty: 0.75 },
        ],
        paymentMode: 'CASH',
        amountReceived: 200,
      })
      .expect(201);
    expect(bill1.body.billNo).toBe(1);
    expect(bill1.body.subtotal).toBe('152.5');
    expect(bill1.body.total).toBe('153');
    expect(bill1.body.roundOff).toBe('0.5');
    expect(bill1.body.items.map((i: { name: string }) => i.name)).toEqual([
      'Tata Salt 1kg',
      'Sugar (loose)',
    ]);
    expect(bill1.body.store.name).toBe('P1 Kirana');

    // Packed items can't be sold in fractions; cash must cover the bill
    await c
      .post('/sales', {
        items: [{ productId: salt.body.id, qty: 1.5 }],
        paymentMode: 'CASH',
      })
      .expect(400);
    await c
      .post('/sales', {
        items: [{ productId: salt.body.id, qty: 1 }],
        paymentMode: 'CASH',
        amountReceived: 10,
      })
      .expect(400);

    const bill2 = await o
      .post('/sales', {
        items: [{ productId: salt.body.id, qty: 3, lineDiscount: 7 }],
        billDiscount: 10,
        paymentMode: 'UPI',
      })
      .expect(201);
    expect(bill2.body.billNo).toBe(2);
    expect(bill2.body.total).toBe('160'); // 177 - 7 - 10

    // Stock went down
    expect((await o.get(`/products/${salt.body.id}`)).body.stockQty).toBe('5');
    expect((await o.get(`/products/${sugar.body.id}`)).body.stockQty).toBe(
      '4.25',
    );

    // --- Cancel (owner/manager only); stock comes back
    await c
      .post(`/sales/${bill2.body.id}/cancel`, { reason: 'Wrong item' })
      .expect(403);
    const cancelled = await o
      .post(`/sales/${bill2.body.id}/cancel`, { reason: 'Wrong item' })
      .expect(201);
    expect(cancelled.body.status).toBe('CANCELLED');
    await o
      .post(`/sales/${bill2.body.id}/cancel`, { reason: 'Again' })
      .expect(409);
    expect((await o.get(`/products/${salt.body.id}`)).body.stockQty).toBe('8');

    // Cashier sees only their own bills; owner sees all
    expect((await c.get('/sales').expect(200)).body.total).toBe(1);
    expect((await o.get('/sales').expect(200)).body.total).toBe(2);
    await c.get(`/sales/${bill2.body.id}`).expect(404);

    // --- Stock adjustment and low-stock list
    const adjusted = await o
      .post(`/products/${salt.body.id}/stock-adjustments`, {
        qtyChange: -6,
        reason: 'DAMAGE',
        note: 'Packets got wet',
      })
      .expect(201);
    expect(adjusted.body.stockQty).toBe('2');
    await c
      .post(`/products/${salt.body.id}/stock-adjustments`, {
        qtyChange: 1,
        reason: 'OTHER',
      })
      .expect(403);
    const low = await o.get('/products?lowStock=true').expect(200);
    expect(low.body.items.map((p: { name: string }) => p.name)).toEqual([
      'Tata Salt 1kg',
    ]);

    const moves = await o
      .get(`/products/${salt.body.id}/stock-movements`)
      .expect(200);
    expect(moves.body.map((m: { type: string }) => m.type)).toEqual([
      'ADJUSTMENT',
      'SALE_CANCELLED',
      'SALE',
      'SALE',
      'OPENING',
    ]);

    // Editing: "" clears an optional field; required fields can't be cleared
    const cleared = await o
      .patch(`/products/${salt.body.id}`, {
        barcode: '',
        mrp: null,
        categoryId: null,
      })
      .expect(200);
    expect(cleared.body.barcode).toBeNull();
    expect(cleared.body.mrp).toBeNull();
    expect(cleared.body.category).toBeNull();
    expect(cleared.body.sellPrice).toBe('59');
    await o.patch(`/products/${salt.body.id}`, { name: null }).expect(400);
    await o.patch(`/products/${salt.body.id}`, { sellPrice: '' }).expect(400);

    // Hidden products can't be billed
    await o
      .patch(`/products/${sugar.body.id}`, { isActive: false })
      .expect(200);
    await c
      .post('/sales', {
        items: [{ productId: sugar.body.id, qty: 1 }],
        paymentMode: 'UPI',
      })
      .expect(400);

    // --- Reports (cancelled bill not counted)
    await c.get('/reports/summary').expect(403);
    const summary = await o.get('/reports/summary').expect(200);
    expect(summary.body.bills).toBe(1);
    expect(summary.body.sales).toBe('153');
    expect(summary.body.cancelledBills).toBe(1);
    expect(summary.body.byPaymentMode).toEqual([
      { paymentMode: 'CASH', bills: 1, total: '153' },
    ]);
    // Profit: 152.50 paid - (2 x 50 + 0.75 x 40 = 130) cost = 22.50
    expect(summary.body.profit.grossProfit).toBe('22.5');
    expect(summary.body.byDay).toHaveLength(1);

    const top = await o.get('/reports/top-items').expect(200);
    expect(top.body[0].name).toBe('Tata Salt 1kg');
    expect(top.body[0].sales).toBe('118');

    await o.get('/reports/summary?from=2026-13-40').expect(400);

    // --- Other shops can't see any of it
    await as(outsider).get('/products').expect(404);
    await as(outsider).get(`/sales/${bill1.body.id}`).expect(404);
  });
});
