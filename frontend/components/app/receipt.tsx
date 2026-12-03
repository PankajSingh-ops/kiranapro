"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { inr, num, paidFirst, PAYMENT_LABEL, qty, receiptTime } from "@/lib/format";
import type { Sale } from "@/lib/types";

export type PaperWidth = 58 | 80;

/** Paper width is a setting of this counter's printer, so it's kept per browser. */
export const usePrinter = create<{ paper: PaperWidth; setPaper: (p: PaperWidth) => void }>()(
  persist((set) => ({ paper: 80, setPaper: (paper) => set({ paper }) }), { name: "kp-printer" }),
);

const usePrintJob = create<{ sale: Sale | null; set: (s: Sale | null) => void }>()((set) => ({
  sale: null,
  set: (sale) => set({ sale }),
}));

/** Prints a bill on the thermal printer (through the browser's print dialog). */
export function printReceipt(sale: Sale) {
  usePrintJob.getState().set(sale);
}

/**
 * Mount once. When printReceipt() is called it renders the receipt off-screen,
 * opens the print dialog, and cleans up afterwards. Everything else on the
 * page is hidden while printing (see .kp-print rules in globals.css).
 */
export function PrintHost() {
  const sale = usePrintJob((s) => s.sale);
  const paper = usePrinter((s) => s.paper);

  useEffect(() => {
    if (!sale) return;
    const done = () => usePrintJob.getState().set(null);
    window.addEventListener("afterprint", done, { once: true });
    // Let the receipt render before the dialog opens
    const t = window.setTimeout(() => window.print(), 50);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("afterprint", done);
    };
  }, [sale]);

  if (!sale) return null;
  return createPortal(
    <div className="kp-print">
      <style>{`@page { size: ${paper}mm auto; margin: 0; }`}</style>
      <Receipt sale={sale} paper={paper} />
    </div>,
    document.body,
  );
}

/** The bill as printed. Also used for the on-screen preview. */
export function Receipt({ sale, paper }: { sale: Sale; paper: PaperWidth }) {
  const s = sale.store;
  const gstRegistered = !!s.gstin;
  const place = [s.address, s.city, s.state, s.pincode].filter(Boolean).join(", ");
  const savings = sale.items.reduce((sum, i) => {
    const mrp = num(i.mrp);
    return mrp > num(i.unitPrice) ? sum + (mrp - num(i.unitPrice)) * num(i.qty) : sum;
  }, 0) + num(sale.billDiscount) + sale.items.reduce((sum, i) => sum + num(i.lineDiscount), 0);
  const change = sale.amountReceived ? num(sale.amountReceived) - num(sale.total) : 0;

  // GST summary grouped by rate, as needed on a tax invoice
  const byRate = new Map<string, { taxable: number; tax: number }>();
  for (const i of sale.items) {
    const r = byRate.get(i.gstRate) ?? { taxable: 0, tax: 0 };
    r.taxable += num(i.taxableAmount);
    r.tax += num(i.taxAmount);
    byRate.set(i.gstRate, r);
  }

  return (
    <div
      className="receipt"
      style={{ width: paper === 58 ? "48mm" : "72mm", fontSize: paper === 58 ? "10px" : "12px" }}
    >
      <div className="text-center">
        <div style={{ fontSize: "1.35em", fontWeight: 700 }}>{s.name}</div>
        {place && <div>{place}</div>}
        {s.phone && <div>Ph: {s.phone}</div>}
        {s.gstin && <div>GSTIN: {s.gstin}</div>}
        <div style={{ marginTop: 4, fontWeight: 700 }}>{gstRegistered ? "TAX INVOICE" : "BILL"}</div>
      </div>

      <hr />
      <div className="row">
        <span>Bill No: {sale.billNo}</span>
        <span>{receiptTime(sale.createdAt)}</span>
      </div>
      {sale.cashier && <div>Cashier: {sale.cashier.name}</div>}
      {(sale.customerName || sale.customerPhone) && (
        <div>
          Customer: {[sale.customerName, sale.customerPhone].filter(Boolean).join(" · ")}
        </div>
      )}
      {sale.status === "CANCELLED" && <div style={{ fontWeight: 700, textAlign: "center" }}>*** CANCELLED ***</div>}
      <hr />

      <div className="row" style={{ fontWeight: 700 }}>
        <span>Item</span>
        <span>Amount</span>
      </div>
      {sale.items.map((i) => (
        <div key={i.id} style={{ marginTop: 3 }}>
          <div>{i.name}</div>
          <div className="row">
            <span>
              {qty(i.qty, i.unit)} x {inr(i.unitPrice)}
              {num(i.mrp) > num(i.unitPrice) && <span> (MRP {inr(i.mrp)})</span>}
            </span>
            <span>{inr(num(i.qty) * num(i.unitPrice))}</span>
          </div>
          {num(i.lineDiscount) > 0 && (
            <div className="row">
              <span>  Discount</span>
              <span>-{inr(i.lineDiscount)}</span>
            </div>
          )}
        </div>
      ))}
      <hr />

      <div className="row">
        <span>Items: {sale.items.length}</span>
        <span>Subtotal {inr(sale.subtotal)}</span>
      </div>
      {num(sale.billDiscount) > 0 && (
        <div className="row">
          <span>Bill discount</span>
          <span>-{inr(sale.billDiscount)}</span>
        </div>
      )}
      {num(sale.roundOff) !== 0 && (
        <div className="row">
          <span>Round off</span>
          <span>{num(sale.roundOff) > 0 ? "+" : ""}{inr(sale.roundOff)}</span>
        </div>
      )}
      <div className="row" style={{ fontSize: "1.4em", fontWeight: 700, marginTop: 2 }}>
        <span>TOTAL</span>
        <span>{inr(sale.total)}</span>
      </div>
      {(sale.payments?.length ?? 0) > 1 ? (
        paidFirst(sale.payments).map((p) => (
          <div className="row" key={p.mode}>
            <span>{p.mode === "CREDIT" ? "On udhaar" : `Paid by ${PAYMENT_LABEL[p.mode]}`}</span>
            <span>{inr(p.amount)}</span>
          </div>
        ))
      ) : (
        <div className="row">
          <span>{sale.paymentMode === "CREDIT" ? "On udhaar" : `Paid by ${PAYMENT_LABEL[sale.paymentMode]}`}</span>
          {sale.amountReceived && <span>Received {inr(sale.amountReceived)}</span>}
        </div>
      )}
      {num(sale.creditAmount) > 0 && sale.customer && (
        <div className="row" style={{ fontWeight: 700 }}>
          <span>Udhaar balance</span>
          <span>{inr(sale.customer.balance)}</span>
        </div>
      )}
      {change > 0 && (
        <div className="row">
          <span>Change</span>
          <span>{inr(change)}</span>
        </div>
      )}

      {gstRegistered && (
        <>
          <hr />
          <div className="row" style={{ fontWeight: 700 }}>
            <span>GST%</span>
            <span>Taxable</span>
            <span>CGST</span>
            <span>SGST</span>
          </div>
          {[...byRate.entries()].map(([rate, r]) => (
            <div className="row" key={rate}>
              <span>{num(rate)}%</span>
              <span>{r.taxable.toFixed(2)}</span>
              <span>{(r.tax / 2).toFixed(2)}</span>
              <span>{(r.tax / 2).toFixed(2)}</span>
            </div>
          ))}
          <div className="row">
            <span>Prices include GST</span>
            <span>GST {inr(num(sale.cgst) + num(sale.sgst))}</span>
          </div>
        </>
      )}

      {savings >= 0.5 && (
        <div className="text-center" style={{ marginTop: 6, fontWeight: 700 }}>
          You saved {inr(savings)}!
        </div>
      )}
      <hr />
      <div className="text-center">Thank you! Visit again.</div>
    </div>
  );
}
