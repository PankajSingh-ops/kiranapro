"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { num } from "./format";
import type { PickedCustomer } from "@/components/app/customer-picker";
import type { PaymentMode, Product, Unit } from "./types";

export type CartLine = {
  /** One line per product */
  productId: string;
  name: string;
  unit: Unit;
  sellPrice: string;
  gstRate: string;
  mrp: string | null;
  stockQty: string;
  qty: number;
  lineDiscount: number;
};

type CartState = {
  /** The cart belongs to one shop; switching shops starts a fresh bill */
  storeId: string | null;
  lines: CartLine[];
  billDiscount: number;
  paymentMode: PaymentMode;
  /** Saved customer on this bill; needed for udhaar */
  customer: PickedCustomer | null;
  /** Udhaar bills: paid now, the rest goes on the khata */
  paidNow: number;
  paidNowMode: "CASH" | "UPI";
  add: (storeId: string, p: Product, qty?: number) => void;
  setQty: (productId: string, qty: number) => void;
  setLineDiscount: (productId: string, amount: number) => void;
  remove: (productId: string) => void;
  set: (patch: Partial<Pick<CartState, "billDiscount" | "paymentMode" | "customer" | "paidNow" | "paidNowMode">>) => void;
  clear: () => void;
  ensureStore: (storeId: string) => void;
};

const EMPTY = {
  lines: [] as CartLine[],
  billDiscount: 0,
  paymentMode: "CASH" as PaymentMode,
  customer: null as PickedCustomer | null,
  paidNow: 0,
  paidNowMode: "CASH" as "CASH" | "UPI",
};

/**
 * The bill being made on this counter. Saved in the browser, so a page
 * refresh or accidental tab close doesn't lose a half-made bill.
 */
export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
      storeId: null,
      ...EMPTY,
      ensureStore: (storeId) => {
        if (get().storeId !== storeId) set({ storeId, ...EMPTY });
      },
      add: (storeId, p, qty) => {
        get().ensureStore(storeId);
        const step = qty ?? 1;
        const lines = get().lines;
        const existing = lines.find((l) => l.productId === p.id);
        if (existing) {
          set({
            lines: lines.map((l) =>
              l.productId === p.id ? { ...l, qty: roundQty(l.qty + step, l.unit) } : l,
            ),
          });
        } else {
          set({
            lines: [
              ...lines,
              {
                productId: p.id,
                name: p.name,
                unit: p.unit,
                sellPrice: p.sellPrice,
                gstRate: p.gstRate,
                mrp: p.mrp,
                stockQty: p.stockQty,
                qty: roundQty(step, p.unit),
                lineDiscount: 0,
              },
            ],
          });
        }
      },
      setQty: (productId, qty) =>
        set({
          lines: get().lines.map((l) => (l.productId === productId ? { ...l, qty: roundQty(qty, l.unit) } : l)),
        }),
      setLineDiscount: (productId, amount) =>
        set({
          lines: get().lines.map((l) =>
            l.productId === productId ? { ...l, lineDiscount: Math.max(0, round2(amount)) } : l,
          ),
        }),
      remove: (productId) => set({ lines: get().lines.filter((l) => l.productId !== productId) }),
      set: (patch) => set(patch),
      clear: () => set({ ...EMPTY }),
    }),
    { name: "kp-cart" },
  ),
);

const round2 = (n: number) => Math.round(n * 100) / 100;
export const roundQty = (n: number, unit: Unit) =>
  unit === "PCS" ? Math.max(0, Math.round(n)) : Math.max(0, Math.round(n * 1000) / 1000);

// ----------------------------------------------------------------------------
// Bill preview. Same rules as the server (backend/src/sales/bill-math.ts), in
// whole paise so the numbers match. The server's figures are final.
// ----------------------------------------------------------------------------

const halfUp = (n: number) => Math.sign(n) * Math.round(Math.abs(n) + 1e-9);

export type BillPreview = {
  lines: { productId: string; gross: number; net: number; total: number; error?: string }[];
  subtotal: number;
  billDiscount: number;
  gst: number;
  roundOff: number;
  total: number;
  error?: string;
};

export function previewBill(lines: CartLine[], billDiscount: number): BillPreview {
  const parts = lines.map((l) => {
    const gross = halfUp((Math.round(l.qty * 1000) * Math.round(num(l.sellPrice) * 100)) / 1000);
    const disc = Math.round(l.lineDiscount * 100);
    return {
      productId: l.productId,
      gross,
      net: gross - disc,
      rate: num(l.gstRate),
      error: l.qty <= 0 ? "Quantity must be more than 0" : disc > gross ? "Discount is more than the price" : undefined,
    };
  });
  const subtotal = parts.reduce((s, p) => s + p.net, 0);
  const disc = Math.round(billDiscount * 100);

  let shares = parts.map((p) => (subtotal > 0 ? halfUp((disc * p.net) / subtotal) : 0));
  const leftover = disc - shares.reduce((s, v) => s + v, 0);
  if (leftover && parts.length) {
    let biggest = 0;
    parts.forEach((p, i) => {
      if (p.net > parts[biggest].net) biggest = i;
    });
    shares = shares.map((s, i) => (i === biggest ? s + leftover : s));
  }

  let gst = 0;
  const out = parts.map((p, i) => {
    const total = p.net - shares[i];
    gst += total - halfUp(total / (1 + p.rate / 100));
    return { productId: p.productId, gross: p.gross / 100, net: p.net / 100, total: total / 100, error: p.error };
  });
  const grand = subtotal - disc;
  const total = halfUp(grand / 100) * 100;

  return {
    lines: out,
    subtotal: subtotal / 100,
    billDiscount: disc / 100,
    gst: gst / 100,
    roundOff: (total - grand) / 100,
    total: total / 100,
    error:
      out.find((l) => l.error)?.error ??
      (disc > subtotal ? "Bill discount is more than the bill" : undefined),
  };
}
