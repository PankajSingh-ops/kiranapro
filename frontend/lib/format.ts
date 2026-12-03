import type { AdjustmentReason, Payment, PaymentMode, Unit } from "./types";

/** API decimals arrive as strings; null means "not set". */
export const num = (v: string | number | null | undefined) => (v == null || v === "" ? 0 : Number(v));

const rupee = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const rupeeWhole = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/** ₹1,234.50 */
export const inr = (v: string | number | null | undefined) => {
  const n = num(v);
  return `${n < 0 ? "-" : ""}₹${rupee.format(Math.abs(n))}`;
};
/** ₹1,235 (for headline numbers) */
export const inrWhole = (v: string | number | null | undefined) => {
  const n = num(v);
  return `${n < 0 ? "-" : ""}₹${rupeeWhole.format(Math.abs(n))}`;
};

export const UNIT_LABEL: Record<Unit, string> = { PCS: "pc", KG: "kg", LITRE: "L" };
export const UNIT_NAME: Record<Unit, string> = {
  PCS: "Pieces (packed)",
  KG: "Kilogram (loose)",
  LITRE: "Litre (loose)",
};
export const isLoose = (u: Unit) => u !== "PCS";

/** 2 → "2 pc", 0.75 → "0.75 kg", 1.25 → "1.25 L" */
export function qty(v: string | number, unit: Unit) {
  return `${Number(num(v).toFixed(3))} ${UNIT_LABEL[unit]}`;
}

export const PAYMENT_LABEL: Record<PaymentMode, string> = {
  CASH: "Cash",
  UPI: "UPI",
  CARD: "Card",
  CREDIT: "Udhaar",
};

/** "Cash ₹100 + Udhaar ₹215", or just "UPI" for a bill paid one way */
export function paidBy(payments: Payment[] | undefined, fallback: PaymentMode) {
  if (!payments || payments.length <= 1) return PAYMENT_LABEL[payments?.[0]?.mode ?? fallback];
  return paidFirst(payments).map((p) => `${PAYMENT_LABEL[p.mode]} ${inrWhole(p.amount)}`).join(" + ");
}

/** Money paid first, udhaar last */
export const paidFirst = (payments: Payment[]) =>
  [...payments].sort((a, b) => Number(a.mode === "CREDIT") - Number(b.mode === "CREDIT") || num(b.amount) - num(a.amount));

/** Keeps digits and one dot, at most 2 decimals; returns null to reject the keystroke */
export function moneyText(v: string) {
  const t = v.replace(/[^\d.]/g, "");
  return /^\d*(\.\d{0,2})?$/.test(t) ? t : null;
}

const dayFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** "2026-12-03" → "3 Dec 2026" */
export const dayLabel = (day: string) => dayFmt.format(new Date(`${day.slice(0, 10)}T00:00:00Z`));

export const REASON_LABEL: Record<AdjustmentReason, string> = {
  STOCK_RECEIVED: "Stock received",
  COUNT_CORRECTION: "Count correction",
  DAMAGE: "Damaged",
  WASTAGE: "Wastage",
  EXPIRED: "Expired",
  THEFT: "Theft / missing",
  OTHER: "Other",
};

export const GST_RATES = [0, 0.25, 1.5, 3, 5, 12, 18, 28, 40];

/** Today in India as YYYY-MM-DD */
export function todayIST(now = new Date()) {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/** Shift a YYYY-MM-DD date by some days */
export function addDays(day: string, days: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const istTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});
const istDateTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
export const when = (iso: string) => istTime.format(new Date(iso));
export const receiptTime = (iso: string) => istDateTime.format(new Date(iso));

/** plural(1, "bill") → "1 bill", plural(3, "bill") → "3 bills" */
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
