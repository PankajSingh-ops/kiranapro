import { BillError, computeBill } from './bill-math';

const s = (v: { toFixed: (n: number) => string }) => v.toFixed(2);

describe('computeBill', () => {
  it('takes GST out of a GST-inclusive price', () => {
    // 2 x ₹59 at 18% → ₹118, of which taxable 100 and GST 18
    const bill = computeBill([{ qty: 2, unitPrice: 59, gstRate: 18 }]);
    expect(s(bill.subtotal)).toBe('118.00');
    expect(s(bill.taxableAmount)).toBe('100.00');
    expect(s(bill.cgst)).toBe('9.00');
    expect(s(bill.sgst)).toBe('9.00');
    expect(s(bill.total)).toBe('118.00');
    expect(s(bill.roundOff)).toBe('0.00');
  });

  it('prices loose items by weight and rounds the total to the rupee', () => {
    // 0.750 kg sugar at ₹46/kg (5%) = 34.50 → total 35, round off +0.50
    const bill = computeBill([{ qty: '0.750', unitPrice: 46, gstRate: 5 }]);
    expect(s(bill.subtotal)).toBe('34.50');
    expect(s(bill.total)).toBe('35.00');
    expect(s(bill.roundOff)).toBe('0.50');
    expect(s(bill.taxableAmount)).toBe('32.86');
    expect(s(bill.cgst.add(bill.sgst))).toBe('1.64');
  });

  it('shares a bill discount across lines so the shares add up exactly', () => {
    const bill = computeBill(
      [
        { qty: 1, unitPrice: 100, gstRate: 0 },
        { qty: 1, unitPrice: 100, gstRate: 0 },
        { qty: 1, unitPrice: 100, gstRate: 0 },
      ],
      10,
    );
    const shares = bill.lines.map((l) => l.billDiscountShare);
    expect(s(shares.reduce((a, b) => a.add(b)))).toBe('10.00');
    expect(s(bill.total)).toBe('290.00');
  });

  it('applies line discounts before GST', () => {
    const bill = computeBill([
      { qty: 1, unitPrice: 118, lineDiscount: 18, gstRate: 18 },
    ]);
    expect(s(bill.subtotal)).toBe('100.00');
    expect(s(bill.taxableAmount)).toBe('84.75');
    expect(s(bill.cgst.add(bill.sgst))).toBe('15.25');
  });

  it('keeps taxable + GST equal to the bill amount across mixed rates', () => {
    const bill = computeBill(
      [
        { qty: 3, unitPrice: '12.50', gstRate: 5 },
        { qty: '1.235', unitPrice: 88, gstRate: 0 },
        { qty: 1, unitPrice: 245, gstRate: 18 },
      ],
      '7.35',
    );
    const grand = bill.subtotal.sub(bill.billDiscount);
    expect(s(bill.taxableAmount.add(bill.cgst).add(bill.sgst))).toBe(s(grand));
    expect(s(bill.total.sub(bill.roundOff))).toBe(s(grand));
  });

  it('refuses bad input', () => {
    expect(() => computeBill([])).toThrow(BillError);
    expect(() => computeBill([{ qty: 0, unitPrice: 10, gstRate: 0 }])).toThrow(
      BillError,
    );
    expect(() =>
      computeBill([{ qty: 1, unitPrice: 10, lineDiscount: 11, gstRate: 0 }]),
    ).toThrow(BillError);
    expect(() =>
      computeBill([{ qty: 1, unitPrice: 10, gstRate: 0 }], 11),
    ).toThrow(BillError);
  });
});
