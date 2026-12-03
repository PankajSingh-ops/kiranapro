import { Prisma } from '../generated/prisma/client';

const D = Prisma.Decimal;
type Dec = Prisma.Decimal;
type DecValue = ConstructorParameters<typeof Prisma.Decimal>[0];
const ZERO = new D(0);

/** Rounds to paise (2 decimals), half away from zero. */
export const money = (v: DecValue) =>
  new D(v).toDecimalPlaces(2, D.ROUND_HALF_UP);

export type LineInput = {
  qty: DecValue;
  /** Price per unit, GST included (as on the MRP label) */
  unitPrice: DecValue;
  /** Rupees off this line */
  lineDiscount?: DecValue;
  /** GST %, e.g. 5 or 18 */
  gstRate: DecValue;
};

export type LineResult = {
  gross: Dec;
  lineDiscount: Dec;
  billDiscountShare: Dec;
  lineTotal: Dec;
  taxableAmount: Dec;
  taxAmount: Dec;
};

export type BillResult = {
  lines: LineResult[];
  subtotal: Dec;
  billDiscount: Dec;
  taxableAmount: Dec;
  cgst: Dec;
  sgst: Dec;
  roundOff: Dec;
  total: Dec;
};

export class BillError extends Error {}

/**
 * Works out a bill. Prices include GST, so GST is taken out of each line:
 *   taxable = line total / (1 + rate / 100),  GST = line total - taxable.
 * A bill-level discount is shared across lines in proportion to their
 * value, so each line's GST is on what the customer actually paid.
 * GST is split equally into CGST and SGST (sale inside the state).
 * The total is rounded to the nearest rupee.
 */
export function computeBill(
  inputs: LineInput[],
  billDiscountInput: DecValue = 0,
): BillResult {
  if (inputs.length === 0)
    throw new BillError('A bill needs at least one item');

  const partial = inputs.map((l, i) => {
    const qty = new D(l.qty);
    if (qty.lte(0))
      throw new BillError(`Item ${i + 1}: quantity must be more than 0`);
    const gross = money(qty.mul(l.unitPrice));
    const lineDiscount = money(l.lineDiscount ?? 0);
    if (lineDiscount.lt(0))
      throw new BillError(`Item ${i + 1}: discount can't be negative`);
    if (lineDiscount.gt(gross)) {
      throw new BillError(
        `Item ${i + 1}: discount is more than the item's price`,
      );
    }
    return {
      gross,
      lineDiscount,
      net: gross.sub(lineDiscount),
      rate: new D(l.gstRate),
    };
  });

  const subtotal = partial.reduce((s, l) => s.add(l.net), ZERO);
  const billDiscount = money(billDiscountInput);
  if (billDiscount.lt(0))
    throw new BillError("Bill discount can't be negative");
  if (billDiscount.gt(subtotal))
    throw new BillError('Bill discount is more than the bill');

  // Share the bill discount by line value; the biggest line takes the
  // leftover paisa so the shares add up exactly.
  const shares = partial.map((l) =>
    subtotal.isZero() ? ZERO : money(billDiscount.mul(l.net).div(subtotal)),
  );
  const leftover = billDiscount.sub(shares.reduce((s, v) => s.add(v), ZERO));
  if (!leftover.isZero()) {
    let biggest = 0;
    partial.forEach((l, i) => {
      if (l.net.gt(partial[biggest].net)) biggest = i;
    });
    shares[biggest] = shares[biggest].add(leftover);
  }

  const lines = partial.map((l, i) => {
    const lineTotal = l.net.sub(shares[i]);
    const taxableAmount = money(lineTotal.div(l.rate.div(100).add(1)));
    return {
      gross: l.gross,
      lineDiscount: l.lineDiscount,
      billDiscountShare: shares[i],
      lineTotal,
      taxableAmount,
      taxAmount: lineTotal.sub(taxableAmount),
    };
  });

  const grand = lines.reduce((s, l) => s.add(l.lineTotal), ZERO);
  const tax = lines.reduce((s, l) => s.add(l.taxAmount), ZERO);
  const cgst = money(tax.div(2));
  const total = grand.toDecimalPlaces(0, D.ROUND_HALF_UP);

  return {
    lines,
    subtotal,
    billDiscount,
    taxableAmount: lines.reduce((s, l) => s.add(l.taxableAmount), ZERO),
    cgst,
    sgst: tax.sub(cgst),
    roundOff: total.sub(grand),
    total,
  };
}
