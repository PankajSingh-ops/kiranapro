import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { PrismaService } from './../src/prisma/prisma.service';

// Suppliers, purchases, udhaar, returns, expenses, cash book, reports. Runs against the database in .env
// and deletes everything it made at the end.
describe('Phase 2 flow (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const run = randomUUID().slice(0, 8);
  const ownerEmail = `p2-owner-${run}@e2e.test`;
  const cashierEmail = `p2-cashier-${run}@e2e.test`;
  const outsiderEmail = `p2-outsider-${run}@e2e.test`;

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
        .send({ name: 'P2 Test', email, password: 'secret123' })
        .expect(201)
        .then((r) => r.body.accessToken as string);
    owner = await reg(ownerEmail);
    outsider = await reg(outsiderEmail);

    const store = await request(app.getHttpServer())
      .post('/api/stores')
      .set('Authorization', `Bearer ${owner}`)
      .send({ name: 'P2 Kirana' })
      .expect(201);
    storeId = store.body.id;

    await request(app.getHttpServer())
      .post(`/api/stores/${storeId}/members`)
      .set('Authorization', `Bearer ${owner}`)
      .send({
        email: cashierEmail,
        name: 'P2 Cashier',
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
    put: (path: string, body: object) =>
      request(app.getHttpServer())
        .put(`/api/stores/${storeId}${path}`)
        .set('Authorization', `Bearer ${token}`)
        .send(body),
    del: (path: string) =>
      request(app.getHttpServer())
        .delete(`/api/stores/${storeId}${path}`)
        .set('Authorization', `Bearer ${token}`),
    patch: (path: string, body: object) =>
      request(app.getHttpServer())
        .patch(`/api/stores/${storeId}${path}`)
        .set('Authorization', `Bearer ${token}`)
        .send(body),
  });

  it('runs purchases → udhaar → returns → expenses → cash book → reports', async () => {
    const o = as(owner);
    const c = as(cashier);
    const today = new Date(Date.now() + 330 * 60_000)
      .toISOString()
      .slice(0, 10);

    const rice = await o
      .post('/products', {
        name: 'Rice 1kg',
        unit: 'PCS',
        costPrice: 80,
        sellPrice: 100,
        gstRate: 5,
      })
      .expect(201);
    const oil = await o
      .post('/products', {
        name: 'Oil 1L',
        unit: 'PCS',
        costPrice: 150,
        sellPrice: 200,
        gstRate: 5,
        openingStock: 10,
      })
      .expect(201);
    const stock = async (id: string) =>
      (await o.get(`/products/${id}`)).body as Record<string, string>;

    // --- Suppliers (owner/manager only)
    const sup = await o
      .post('/suppliers', {
        name: 'Sharma Traders',
        phone: '9811111111',
        openingBalance: 500,
      })
      .expect(201);
    expect(sup.body.balance).toBe('500');
    await o.post('/suppliers', { name: 'Sharma Traders' }).expect(409);
    await c.get('/suppliers').expect(403);

    // --- Purchase on credit, part paid in cash
    // 20 x 85 + 5 x 160 = 2500, + 50 freight = 2550; paid 1000
    const p1 = await o
      .post('/purchases', {
        supplierId: sup.body.id,
        supplierBillNo: 'ST-778',
        items: [
          { productId: rice.body.id, qty: 20, unitCost: 85, sellPrice: 105 },
          { productId: oil.body.id, qty: 5, unitCost: 160 },
        ],
        otherCharges: 50,
        paidAmount: 1000,
        paymentMode: 'CASH',
      })
      .expect(201);
    expect(p1.body.purchaseNo).toBe(1);
    expect(p1.body.total).toBe('2550');
    expect((await o.get(`/suppliers/${sup.body.id}`)).body.balance).toBe(
      '2050',
    );
    const r = await stock(rice.body.id);
    expect([r.stockQty, r.costPrice, r.sellPrice]).toEqual(['20', '85', '105']);
    expect((await stock(oil.body.id)).stockQty).toBe('15');

    // Without a supplier it must be paid in full (default: all of it)
    await o
      .post('/purchases', {
        items: [{ productId: oil.body.id, qty: 2, unitCost: 150 }],
        paidAmount: 100,
        paymentMode: 'CASH',
      })
      .expect(400);
    const p2 = await o
      .post('/purchases', {
        items: [{ productId: oil.body.id, qty: 2, unitCost: 150 }],
        paymentMode: 'CASH',
      })
      .expect(201);
    expect([p2.body.purchaseNo, p2.body.paidAmount]).toEqual([2, '300']);
    await c
      .post('/purchases', {
        items: [{ productId: oil.body.id, qty: 1, unitCost: 1 }],
        paymentMode: 'CASH',
      })
      .expect(403);

    await o
      .post(`/suppliers/${sup.body.id}/payments`, { amount: 1050, mode: 'UPI' })
      .expect(201);
    const sl = await o.get(`/suppliers/${sup.body.id}/ledger`).expect(200);
    expect(sl.body.supplier.balance).toBe('1000');
    expect(sl.body.entries.map((e: { type: string }) => e.type)).toEqual([
      'PAYMENT',
      'PAYMENT',
      'PURCHASE',
      'OPENING',
    ]);

    // --- Customers: cashier can add, but not set a limit
    const ramesh = await c
      .post('/customers', {
        name: 'Ramesh',
        phone: '9876543210',
        creditLimit: 9999,
      })
      .expect(201);
    expect(ramesh.body.creditLimit).toBeNull();
    await c
      .post('/customers', { name: 'Copy', phone: '9876543210' })
      .expect(409);
    await c
      .patch(`/customers/${ramesh.body.id}`, { creditLimit: 500 })
      .expect(403);
    await o
      .patch(`/customers/${ramesh.body.id}`, { creditLimit: 500 })
      .expect(200);
    expect((await c.get('/customers?q=98765').expect(200)).body.total).toBe(1);

    // --- Udhaar bill: 3 x 105 = 315, 100 cash, 215 on khata
    const bill1 = await c
      .post('/sales', {
        items: [{ productId: rice.body.id, qty: 3 }],
        customerId: ramesh.body.id,
        payments: [
          { mode: 'CASH', amount: 100 },
          { mode: 'CREDIT', amount: 215 },
        ],
        amountReceived: 100,
      })
      .expect(201);
    expect([
      bill1.body.total,
      bill1.body.creditAmount,
      bill1.body.paymentMode,
    ]).toEqual(['315', '215', 'CREDIT']);
    expect(bill1.body.customerName).toBe('Ramesh');
    expect(bill1.body.payments).toHaveLength(2);
    expect((await c.get(`/customers/${ramesh.body.id}`)).body.balance).toBe(
      '215',
    );

    // Udhaar needs a customer; payments must match the total; limit holds
    await c
      .post('/sales', {
        items: [{ productId: rice.body.id, qty: 1 }],
        paymentMode: 'CREDIT',
      })
      .expect(400);
    await c
      .post('/sales', {
        items: [{ productId: rice.body.id, qty: 1 }],
        payments: [{ mode: 'CASH', amount: 100 }],
      })
      .expect(400);
    const over = await c
      .post('/sales', {
        items: [{ productId: oil.body.id, qty: 2 }],
        customerId: ramesh.body.id,
        paymentMode: 'CREDIT',
      })
      .expect(400);
    expect(over.body.message).toMatch(/limit/);
    expect((await stock(oil.body.id)).stockQty).toBe('17'); // nothing saved

    await c
      .post(`/customers/${ramesh.body.id}/payments`, {
        amount: 100,
        mode: 'CASH',
      })
      .expect(201);

    // --- Return 1 rice from bill 1 onto the khata
    await c
      .post(`/sales/${bill1.body.id}/returns`, {
        items: [],
        refundMode: 'CREDIT',
      })
      .expect(403);
    const ret1 = await o
      .post(`/sales/${bill1.body.id}/returns`, {
        items: [{ saleItemId: bill1.body.items[0].id, qty: 1 }],
        refundMode: 'CREDIT',
        reason: 'Packet torn',
      })
      .expect(201);
    expect([ret1.body.returnNo, ret1.body.total]).toEqual([1, '105']);
    expect((await o.get(`/customers/${ramesh.body.id}`)).body.balance).toBe(
      '10',
    );
    expect((await stock(rice.body.id)).stockQty).toBe('18');
    await o
      .post(`/sales/${bill1.body.id}/returns`, {
        items: [{ saleItemId: bill1.body.items[0].id, qty: 3 }],
        refundMode: 'CASH',
      })
      .expect(400);
    await o.post(`/sales/${bill1.body.id}/cancel`, { reason: 'x' }).expect(409);
    const detail = await o.get(`/sales/${bill1.body.id}`).expect(200);
    expect(detail.body.returns).toHaveLength(1);
    expect(detail.body.items[0].returnItems).toEqual([{ qty: '1' }]);

    const cl = await c.get(`/customers/${ramesh.body.id}/ledger`).expect(200);
    expect(cl.body.entries.map((e: { type: string }) => e.type)).toEqual([
      'RETURN',
      'PAYMENT',
      'SALE',
    ]);

    // Bill 2 (UPI) cancelled; bill 3 (cash) fully returned, damaged
    const bill2 = await c
      .post('/sales', {
        items: [{ productId: oil.body.id, qty: 1 }],
        paymentMode: 'UPI',
      })
      .expect(201);
    await o
      .post(`/sales/${bill2.body.id}/cancel`, { reason: 'Wrong item' })
      .expect(201);
    const bill3 = await c
      .post('/sales', {
        items: [{ productId: rice.body.id, qty: 2 }],
        paymentMode: 'CASH',
      })
      .expect(201);
    expect(bill3.body.billNo).toBe(3); // the over-limit bill took no number
    const ret2 = await o
      .post(`/sales/${bill3.body.id}/returns`, {
        items: [{ saleItemId: bill3.body.items[0].id, qty: 2, restock: false }],
        refundMode: 'CASH',
      })
      .expect(201);
    expect(ret2.body.total).toBe('210');
    expect((await stock(rice.body.id)).stockQty).toBe('16');
    await o
      .post(`/sales/${bill2.body.id}/returns`, {
        items: [{ saleItemId: bill2.body.items[0].id, qty: 1 }],
        refundMode: 'CASH',
      })
      .expect(409);
    expect((await o.get('/returns').expect(200)).body.amount).toBe('315');

    // --- Expenses
    await c
      .post('/expenses', {
        category: 'Tea & snacks',
        amount: 50,
        paymentMode: 'CASH',
      })
      .expect(201);
    const rent = await o
      .post('/expenses', { category: 'Rent', amount: 1000, paymentMode: 'UPI' })
      .expect(201);
    expect((await c.get('/expenses').expect(200)).body.total).toBe(1);
    const ex = await o.get('/expenses').expect(200);
    expect([ex.body.total, ex.body.amount]).toEqual([2, '1050']);
    await c.del(`/expenses/${rent.body.id}`).expect(403);

    // --- Cash book
    await o
      .post('/cashbook/entries', {
        type: 'OUT',
        amount: 200,
        note: 'Owner took cash home',
      })
      .expect(201);
    await c.get('/cashbook').expect(403);
    const book = await o.get('/cashbook').expect(200);
    // In: bill 1 cash 100, bill 3 210, udhaar 100 = 410
    // Out: return 210, supplier 1000, cash purchase 300, tea 50, owner 200 = 1760
    expect([
      book.body.date,
      book.body.opening,
      book.body.cashIn,
      book.body.cashOut,
      book.body.expected,
    ]).toEqual([today, '0', '410', '1760', '-1350']);
    expect(book.body.lines).toHaveLength(8);
    const closed = await o
      .put('/cashbook/closing', { countedCash: 100 })
      .expect(200);
    expect(closed.body.closing.difference).toBe('1450');

    // --- Reports
    const pl = await o.get('/reports/profit-loss').expect(200);
    // Sales 315 + 210, returns 105 + 210; cost (3+2-1-2) x 85 = 170
    expect([
      pl.body.sales,
      pl.body.returns,
      pl.body.netSales,
      pl.body.costOfGoods,
      pl.body.grossProfit,
    ]).toEqual(['525', '315', '210', '170', '40']);
    expect([pl.body.expenses, pl.body.netProfit]).toEqual(['1050', '-1010']);
    expect(pl.body.purchases).toEqual({ count: 2, amount: '2850' });
    expect(pl.body.byDay).toEqual([
      {
        day: today,
        netSales: '210',
        grossProfit: '40',
        expenses: '1050',
        netProfit: '-1010',
      },
    ]);

    const sum = await o.get('/reports/summary').expect(200);
    expect(sum.body.byPaymentMode).toEqual([
      { paymentMode: 'CASH', bills: 2, total: '310' },
      { paymentMode: 'CREDIT', bills: 1, total: '215' },
    ]);
    expect([
      sum.body.credit,
      sum.body.netSales,
      sum.body.profit.grossProfit,
    ]).toEqual(['215', '210', '40']);

    const ud = await o.get('/reports/udhaar').expect(200);
    expect(ud.body.total).toBe('10');
    expect(ud.body.customers[0].name).toBe('Ramesh');

    const slow = await o.get('/reports/slow-moving').expect(200);
    expect(slow.body.items.map((i: { name: string }) => i.name)).toEqual([
      'Oil 1L',
    ]);

    // --- Cancel purchase 1: stock out, amount off the supplier
    await o
      .post(`/purchases/${p1.body.id}/cancel`, { reason: 'Entered twice' })
      .expect(201);
    await o
      .post(`/purchases/${p1.body.id}/cancel`, { reason: 'again' })
      .expect(409);
    expect((await stock(oil.body.id)).stockQty).toBe('12');
    expect((await stock(rice.body.id)).stockQty).toBe('-4');
    expect((await o.get(`/suppliers/${sup.body.id}`)).body.balance).toBe(
      '-1550',
    );

    // Write off the last ₹10
    await c
      .post(`/customers/${ramesh.body.id}/adjustments`, {
        amount: -10,
        note: 'x',
      })
      .expect(403);
    const wo = await o
      .post(`/customers/${ramesh.body.id}/adjustments`, {
        amount: -10,
        note: 'Written off',
      })
      .expect(201);
    expect(wo.body.customer.balance).toBe('0');

    // Other shops can't see any of it
    await as(outsider).get('/customers').expect(404);
  });
});
