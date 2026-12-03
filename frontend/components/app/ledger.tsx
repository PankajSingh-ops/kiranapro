import { inr, num, when } from "@/lib/format";
import { cn } from "@/lib/utils";

export type LedgerRow = {
  id: string;
  at: string;
  title: React.ReactNode;
  sub?: React.ReactNode;
  /** > 0 adds to the balance (they owe more / we owe more) */
  amount: string;
  balanceAfter: string;
};

/** A khata: every entry with the running balance, newest first. */
export function LedgerTable({
  rows,
  loading,
  error,
  addLabel,
  lessLabel,
}: {
  rows?: LedgerRow[];
  loading?: boolean;
  error?: string;
  /** Column heading for amounts that raise the balance, e.g. "Udhaar" */
  addLabel: string;
  /** ...and for amounts that lower it, e.g. "Paid" */
  lessLabel: string;
}) {
  const message = loading ? "Loading…" : error ? error : rows?.length === 0 ? "Nothing here yet." : null;
  return (
    <div className="max-h-[50dvh] overflow-y-auto rounded-lg border border-line">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-background">
          <tr className="text-left text-xs text-subtle">
            <th className="px-3 py-2 font-medium">When</th>
            <th className="px-3 py-2 font-medium">What</th>
            <th className="px-3 py-2 text-right font-medium">{addLabel}</th>
            <th className="px-3 py-2 text-right font-medium">{lessLabel}</th>
            <th className="px-3 py-2 text-right font-medium">Balance</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {message && (
            <tr>
              <td colSpan={5} className={cn("px-3 py-8 text-center", error ? "text-danger" : "text-muted")}>
                {message}
              </td>
            </tr>
          )}
          {rows?.map((r) => {
            const a = num(r.amount);
            return (
              <tr key={r.id}>
                <td className="tabular px-3 py-2 align-top whitespace-nowrap text-muted">{when(r.at)}</td>
                <td className="px-3 py-2 align-top">
                  {r.title}
                  {r.sub && <div className="text-xs text-subtle">{r.sub}</div>}
                </td>
                <td className="tabular px-3 py-2 text-right align-top font-medium text-[#7a5b00]">{a > 0 ? inr(a) : ""}</td>
                <td className="tabular px-3 py-2 text-right align-top font-medium text-brand">{a < 0 ? inr(-a) : ""}</td>
                <td className="tabular px-3 py-2 text-right align-top">{inr(r.balanceAfter)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** ₹1,200 owed, or "Advance ₹300", or "Settled" */
export function Balance({ value, className }: { value: string; className?: string }) {
  const n = num(value);
  if (Math.abs(n) < 0.005) return <span className={cn("text-subtle", className)}>Settled</span>;
  if (n < 0) return <span className={cn("tabular text-brand", className)}>Advance {inr(-n)}</span>;
  return <span className={cn("tabular font-medium text-[#7a5b00]", className)}>{inr(n)}</span>;
}
