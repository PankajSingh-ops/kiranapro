import { Prisma } from '../generated/prisma/client';
import type {
  CustomerLedgerType,
  PaymentMode,
  StockMovementType,
  SupplierLedgerType,
} from '../generated/prisma/enums';

type Tx = Prisma.TransactionClient;
type Amount = Prisma.Decimal | number | string;

/**
 * Adds a line to a customer's udhaar khata and moves their balance.
 * amount > 0 = they owe more. Must run inside a transaction; the balance
 * update locks the customer row, so two counters can't race on it.
 */
export async function postCustomerEntry(
  tx: Tx,
  e: {
    storeId: string;
    customerId: string;
    type: CustomerLedgerType;
    amount: Amount;
    userId?: string;
    paymentMode?: PaymentMode;
    saleId?: string;
    saleReturnId?: string;
    note?: string;
  },
) {
  const { balance } = await tx.customer.update({
    where: { id: e.customerId },
    data: { balance: { increment: e.amount } },
    select: { balance: true },
  });
  return tx.customerLedgerEntry.create({
    data: { ...e, amount: e.amount, balanceAfter: balance },
  });
}

/** Same for a supplier. amount > 0 = the shop owes them more. */
export async function postSupplierEntry(
  tx: Tx,
  e: {
    storeId: string;
    supplierId: string;
    type: SupplierLedgerType;
    amount: Amount;
    userId?: string;
    paymentMode?: PaymentMode;
    purchaseId?: string;
    note?: string;
  },
) {
  const { balance } = await tx.supplier.update({
    where: { id: e.supplierId },
    data: { balance: { increment: e.amount } },
    select: { balance: true },
  });
  return tx.supplierLedgerEntry.create({
    data: { ...e, amount: e.amount, balanceAfter: balance },
  });
}

/**
 * Changes a product's stock and records why. Callers should move products
 * in product-id order so concurrent transactions can't deadlock.
 */
export async function moveStock(
  tx: Tx,
  m: {
    storeId: string;
    productId: string;
    type: StockMovementType;
    qtyChange: Amount;
    userId?: string;
    saleId?: string;
    purchaseId?: string;
    saleReturnId?: string;
    note?: string;
  },
) {
  const { stockQty } = await tx.product.update({
    where: { id: m.productId },
    data: { stockQty: { increment: m.qtyChange } },
    select: { stockQty: true },
  });
  await tx.stockMovement.create({
    data: { ...m, balanceAfter: stockQty },
  });
  return stockQty;
}
