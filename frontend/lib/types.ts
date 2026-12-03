// Shapes returned by the KiranaPro API for Phase 1.
// Money and quantities come back as strings ("59.5", "0.75"): Postgres
// decimals, kept exact. Use num() from lib/format to show them.

export type Unit = "PCS" | "KG" | "LITRE";
export type PaymentMode = "CASH" | "UPI" | "CARD";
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
  type: "OPENING" | "SALE" | "SALE_CANCELLED" | "ADJUSTMENT";
  reason: AdjustmentReason | null;
  note: string | null;
  qtyChange: string;
  balanceAfter: string;
  createdAt: string;
  user: { id: string; name: string } | null;
  sale: { id: string; billNo: number } | null;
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
};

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
  _count: { items: number };
};

export type Sale = Omit<SaleSummary, "_count"> & {
  subtotal: string;
  billDiscount: string;
  taxableAmount: string;
  cgst: string;
  sgst: string;
  roundOff: string;
  amountReceived: string | null;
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
