// Shapes returned by the KiranaPro API for Phase 1.
// Money and quantities come back as strings ("59.5", "0.75"): Postgres
// decimals, kept exact. Use num() from lib/format to show them.

export type Unit = "PCS" | "KG" | "LITRE";
export type PaymentMode = "CASH" | "UPI" | "CARD" | "CREDIT";
/** Ways money actually changes hands (not udhaar) */
export type PayMode = "CASH" | "UPI" | "CARD";
export type SaleStatus = "COMPLETED" | "CANCELLED";
export type AdjustmentReason =
  | "STOCK_RECEIVED"
  | "COUNT_CORRECTION"
  | "DAMAGE"
  | "WASTAGE"
  | "EXPIRED"
  | "THEFT"
  | "OTHER";

export type Category = {
  id: string;
  name: string;
  _count?: { products: number };
};

export type Product = {
  id: string;
  name: string;
  barcode: string | null;
  hsn: string | null;
  imageUrl: string | null;
  unit: Unit;
  mrp: string | null;
  costPrice: string | null;
  sellPrice: string;
  gstRate: string;
  stockQty: string;
  lowStockLevel: string | null;
  isActive: boolean;
  categoryId: string | null;
  category: { id: string; name: string } | null;
};

export type Page<T> = { items: T[]; total: number };

export type StockMovement = {
  id: string;
  type: "OPENING" | "SALE" | "SALE_CANCELLED" | "ADJUSTMENT" | "PURCHASE" | "PURCHASE_CANCELLED" | "SALE_RETURN";
  reason: AdjustmentReason | null;
  note: string | null;
  qtyChange: string;
  balanceAfter: string;
  createdAt: string;
  user: { id: string; name: string } | null;
  sale: { id: string; billNo: number } | null;
  purchase: { id: string; purchaseNo: number } | null;
  saleReturn: { id: string; returnNo: number } | null;
};

export type SaleItem = {
  id: string;
  productId: string | null;
  name: string;
  hsn: string | null;
  unit: Unit;
  qty: string;
  mrp: string | null;
  unitPrice: string;
  lineDiscount: string;
  gstRate: string;
  billDiscountShare: string;
  taxableAmount: string;
  taxAmount: string;
  lineTotal: string;
  returnItems: { qty: string }[];
};

export type Payment = { mode: PaymentMode; amount: string };

export type SaleSummary = {
  id: string;
  billNo: number;
  customerName: string | null;
  customerPhone: string | null;
  total: string;
  paymentMode: PaymentMode;
  status: SaleStatus;
  createdAt: string;
  cashier: { id: string; name: string } | null;
  payments: Payment[];
  _count: { items: number; returns: number };
};

export type Sale = Omit<SaleSummary, "_count"> & {
  subtotal: string;
  billDiscount: string;
  taxableAmount: string;
  cgst: string;
  sgst: string;
  roundOff: string;
  amountReceived: string | null;
  creditAmount: string;
  customer: { id: string; name: string; phone: string | null; balance: string } | null;
  returns: { id: string; returnNo: number; total: string; refundMode: PaymentMode; createdAt: string }[];
  cancelledAt: string | null;
  cancelReason: string | null;
  cancelledBy: { id: string; name: string } | null;
  items: SaleItem[];
  store: {
    name: string;
    phone: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
    pincode: string | null;
    gstin: string | null;
  };
};

export type ReportSummary = {
  from: string;
  to: string;
  bills: number;
  sales: string;
  averageBill: string;
  taxableAmount: string;
  gst: string;
  discounts: string;
  cancelledBills: number;
  profit: { revenue: string; cost: string; grossProfit: string };
  byPaymentMode: { paymentMode: PaymentMode; bills: number; total: string }[];
  credit: string;
  returns: { count: number; amount: string };
  netSales: string;
  byDay: { day: string; bills: number; total: string }[];
};

export type TopItem = {
  productId: string | null;
  name: string;
  unit: Unit;
  qty: string;
  sales: string;
  bills: number;
};

// ---------------------------------------------------------------- Phase 2

export type Customer = {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  note: string | null;
  creditLimit: string | null;
  /** What they owe the shop; below zero = advance */
  balance: string;
  isActive: boolean;
  createdAt: string;
};

export type CustomerPage = Page<Customer> & { outstanding: { amount: string; customers: number } };

export type CustomerLedgerEntry = {
  id: string;
  type: "OPENING" | "SALE" | "SALE_CANCELLED" | "PAYMENT" | "RETURN" | "ADJUSTMENT";
  amount: string;
  balanceAfter: string;
  paymentMode: PaymentMode | null;
  note: string | null;
  createdAt: string;
  user: { id: string; name: string } | null;
  sale: { id: string; billNo: number; total: string } | null;
  saleReturn: { id: string; returnNo: number } | null;
};

export type Supplier = {
  id: string;
  name: string;
  phone: string | null;
  gstin: string | null;
  address: string | null;
  note: string | null;
  /** What the shop owes them; below zero = paid in advance */
  balance: string;
  isActive: boolean;
};

export type SupplierPage = Page<Supplier> & { outstanding: { amount: string; suppliers: number } };

export type SupplierLedgerEntry = {
  id: string;
  type: "OPENING" | "PURCHASE" | "PURCHASE_CANCELLED" | "PAYMENT" | "ADJUSTMENT";
  amount: string;
  balanceAfter: string;
  paymentMode: PaymentMode | null;
  note: string | null;
  createdAt: string;
  user: { id: string; name: string } | null;
  purchase: { id: string; purchaseNo: number; supplierBillNo: string | null } | null;
};

export type PurchaseSummary = {
  id: string;
  purchaseNo: number;
  supplierBillNo: string | null;
  billDate: string;
  total: string;
  paidAmount: string;
  status: "COMPLETED" | "CANCELLED";
  supplier: { id: string; name: string } | null;
  _count: { items: number };
};

export type Purchase = Omit<PurchaseSummary, "_count" | "supplier"> & {
  itemsTotal: string;
  discount: string;
  otherCharges: string;
  paymentMode: PaymentMode | null;
  note: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
  supplier: { id: string; name: string; phone: string | null; balance: string } | null;
  user: { id: string; name: string } | null;
  items: {
    id: string;
    productId: string | null;
    name: string;
    unit: Unit;
    qty: string;
    unitCost: string;
    gstRate: string;
    lineTotal: string;
  }[];
};

export type SaleReturnSummary = {
  id: string;
  returnNo: number;
  total: string;
  refundMode: PaymentMode;
  reason: string | null;
  createdAt: string;
  sale: { id: string; billNo: number };
  customer: { id: string; name: string } | null;
  user: { id: string; name: string } | null;
  _count: { items: number };
};

export type Expense = {
  id: string;
  date: string;
  category: string;
  amount: string;
  paymentMode: PayMode;
  note: string | null;
  createdAt: string;
  user: { id: string; name: string } | null;
};

export type ExpensePage = Page<Expense> & {
  from: string;
  to: string;
  amount: string;
  byCategory: { category: string; amount: string }[];
};

export type CashKind =
  | "SALE"
  | "SALE_CANCELLED"
  | "UDHAAR_RECEIVED"
  | "SUPPLIER_PAID"
  | "PURCHASE"
  | "RETURN"
  | "EXPENSE"
  | "CASH_IN"
  | "CASH_OUT";

export type CashBook = {
  date: string;
  opening: string;
  lastClosing: { date: string; countedCash: string } | null;
  cashIn: string;
  cashOut: string;
  expected: string;
  byKind: { kind: CashKind; amount: string }[];
  lines: { at: string; kind: CashKind; amount: string; label: string; refId: string | null; entryId: string | null }[];
  closing: {
    id: string;
    date: string;
    expectedCash: string;
    countedCash: string;
    difference: string;
    note: string | null;
    updatedAt: string;
    user: { id: string; name: string } | null;
  } | null;
};

export type ProfitLoss = {
  from: string;
  to: string;
  bills: number;
  sales: string;
  returns: string;
  netSales: string;
  revenueWithCost: string;
  revenueWithoutCost: string;
  costOfGoods: string;
  grossProfit: string;
  expenses: string;
  expensesByCategory: { category: string; amount: string }[];
  netProfit: string;
  gstInSales: string;
  purchases: { count: number; amount: string };
  byDay: { day: string; netSales: string; grossProfit: string; expenses: string; netProfit: string }[];
};

export type UdhaarReport = {
  total: string;
  customers: {
    id: string;
    name: string;
    phone: string | null;
    balance: string;
    creditLimit: string | null;
    lastPaymentAt: string | null;
    lastCreditAt: string | null;
  }[];
};

export type SlowMovingReport = {
  days: number;
  stockValue: string;
  items: {
    id: string;
    name: string;
    unit: Unit;
    category: string | null;
    stockQty: string;
    costPrice: string | null;
    stockValue: string | null;
    lastSoldAt: string | null;
  }[];
};
