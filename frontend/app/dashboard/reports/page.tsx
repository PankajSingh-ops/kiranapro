"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { DateRange, presets, type Range } from "@/components/app/date-range";
import { PageHeader } from "@/components/app/page-header";
import { api } from "@/lib/api";
import { inr, inrWhole, num, PAYMENT_LABEL, plural, qty } from "@/lib/format";
import { canManage, pkeys, useActiveStore } from "@/lib/queries";
import type { ReportSummary, TopItem } from "@/lib/types";

export default function ReportsPage() {
  const store = useActiveStore();
  const [range, setRange] = useState<Range>(() => presets()[0].range);
  const allowed = canManage(store?.role);
  const qs = `from=${range.from}&to=${range.to}`;

  const summary = useQuery({
    queryKey: [...pkeys.reports(store?.id ?? ""), "summary", qs],
    queryFn: () => api<ReportSummary>(`/stores/${store!.id}/reports/summary?${qs}`),
    enabled: !!store && allowed,
    placeholderData: keepPreviousData,
  });
  const top = useQuery({
    queryKey: [...pkeys.reports(store?.id ?? ""), "top", qs],
    queryFn: () => api<TopItem[]>(`/stores/${store!.id}/reports/top-items?${qs}&limit=15`),
    enabled: !!store && allowed,
    placeholderData: keepPreviousData,
  });

  if (!store) return null;
  if (!allowed) {
    return (
      <>
        <PageHeader title="Reports" />
        <p className="p-8 text-sm text-muted">Only owners and managers can see reports.</p>
      </>
    );
  }

  const s = summary.data;
  const hasProfit = s && num(s.profit.revenue) > 0;
  const margin = hasProfit ? (num(s.profit.grossProfit) / num(s.profit.revenue)) * 100 : 0;
  const coverage = s && num(s.sales) > 0 ? (num(s.profit.revenue) / num(s.sales)) * 100 : 0;

  return (
    <>
      <PageHeader title="Reports" description="Sales, GST and best sellers. Cancelled bills are left out." />
      <div className="space-y-6 p-6 sm:p-8">
        <DateRange value={range} onChange={setRange} />

        {summary.isError && <p className="text-sm text-danger">{summary.error.message}</p>}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Sales" value={s ? inrWhole(s.sales) : "…"} sub={s ? plural(s.bills, "bill") : undefined} />
          <Stat label="Average bill" value={s ? inr(s.averageBill) : "…"} />
          <Stat
            label="Gross profit"
            value={s ? (hasProfit ? inrWhole(s.profit.grossProfit) : "—") : "…"}
            sub={
              s
                ? hasProfit
                  ? `${margin.toFixed(1)}% margin${coverage < 99.5 ? ` · on ${coverage.toFixed(0)}% of sales` : ""}`
                  : "Add cost prices to products"
                : undefined
            }
          />
          <Stat label="GST collected" value={s ? inr(s.gst) : "…"} sub={s ? `on ${inrWhole(s.taxableAmount)} taxable` : undefined} />
        </div>

        <div className="grid gap-6 xl:grid-cols-[1fr_1.4fr]">
          <section className="space-y-6">
            <Card title="How customers paid">
              {s && s.byPaymentMode.length === 0 && <Empty />}
              <dl className="divide-y divide-line">
                {s?.byPaymentMode.map((m) => (
                  <div key={m.paymentMode} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                    <dt>
                      {PAYMENT_LABEL[m.paymentMode]} <span className="text-subtle">· {plural(m.bills, "bill")}</span>
                    </dt>
                    <dd className="tabular font-medium">{inr(m.total)}</dd>
                  </div>
                ))}
              </dl>
              {s && (num(s.discounts) > 0 || s.cancelledBills > 0) && (
                <div className="space-y-1 border-t border-line px-5 py-3 text-sm text-muted">
                  {num(s.discounts) > 0 && <p>Bill discounts given: {inr(s.discounts)}</p>}
                  {s.cancelledBills > 0 && (
                    <p>
                      {s.cancelledBills} cancelled {s.cancelledBills === 1 ? "bill" : "bills"} ·{" "}
                      <Link href="/dashboard/bills" className="text-brand hover:underline">
                        see bills
                      </Link>
                    </p>
                  )}
                </div>
              )}
            </Card>

            {s && s.byDay.length > 1 && (
              <Card title="Day by day">
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-line">
                    {s.byDay.map((d) => (
                      <tr key={d.day}>
                        <td className="tabular px-5 py-2.5 text-muted">
                          {new Date(`${d.day}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}
                        </td>
                        <td className="tabular px-5 py-2.5 text-right text-muted">{plural(d.bills, "bill")}</td>
                        <td className="tabular px-5 py-2.5 text-right font-medium">{inr(d.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            )}
          </section>

          <Card title="Top-selling items">
            {top.data?.length === 0 && <Empty />}
            {top.data && top.data.length > 0 && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs text-subtle">
                    <th className="w-10 px-5 py-2 font-medium">#</th>
                    <th className="py-2 font-medium">Item</th>
                    <th className="px-3 py-2 text-right font-medium">Sold</th>
                    <th className="px-3 py-2 text-right font-medium">Bills</th>
                    <th className="px-5 py-2 text-right font-medium">Sales</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {top.data.map((t, i) => (
                    <tr key={t.productId ?? t.name}>
                      <td className="tabular px-5 py-2.5 text-subtle">{i + 1}</td>
                      <td className="py-2.5 font-medium">{t.name}</td>
                      <td className="tabular px-3 py-2.5 text-right text-muted">{qty(t.qty, t.unit)}</td>
                      <td className="tabular px-3 py-2.5 text-right text-muted">{t.bills}</td>
                      <td className="tabular px-5 py-2.5 text-right font-medium">{inr(t.sales)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-line p-4">
      <div className="text-sm text-muted">{label}</div>
      <div className="tabular mt-1 text-2xl font-semibold tracking-tight">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-subtle">{sub}</div>}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border border-line">
      <h2 className="border-b border-line px-5 py-3 font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

function Empty() {
  return <p className="px-5 py-8 text-center text-sm text-muted">No sales in this period.</p>;
}
