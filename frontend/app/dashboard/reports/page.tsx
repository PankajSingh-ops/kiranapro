"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { DateRange, presets, type Range } from "@/components/app/date-range";
import { PageHeader } from "@/components/app/page-header";
import { api } from "@/lib/api";
import { Segmented } from "@/components/ui/segmented";
import { dayLabel, inr, inrWhole, num, PAYMENT_LABEL, plural, qty } from "@/lib/format";
import { canManage, pkeys, useActiveStore } from "@/lib/queries";
import type { ProfitLoss, ReportSummary, SlowMovingReport, TopItem, UdhaarReport } from "@/lib/types";
import { cn } from "@/lib/utils";

type Tab = "sales" | "pl" | "udhaar" | "slow";

export default function ReportsPage() {
  const store = useActiveStore();
  const [range, setRange] = useState<Range>(() => presets()[0].range);
  const [tab, setTab] = useState<Tab>("sales");
  const allowed = canManage(store?.role);
  const qs = `from=${range.from}&to=${range.to}`;

  const summary = useQuery({
    queryKey: [...pkeys.reports(store?.id ?? ""), "summary", qs],
    queryFn: () => api<ReportSummary>(`/stores/${store!.id}/reports/summary?${qs}`),
    enabled: !!store && allowed && tab === "sales",
    placeholderData: keepPreviousData,
  });
  const top = useQuery({
    queryKey: [...pkeys.reports(store?.id ?? ""), "top", qs],
    queryFn: () => api<TopItem[]>(`/stores/${store!.id}/reports/top-items?${qs}&limit=15`),
    enabled: !!store && allowed && tab === "sales",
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
      <PageHeader
        title="Reports"
        description="Sales, profit, udhaar and stock. Cancelled bills are left out."
        actions={
          <Segmented
            label="Report"
            value={tab}
            onChange={setTab}
            options={[
              { value: "sales", label: "Sales" },
              { value: "pl", label: "Profit & loss" },
              { value: "udhaar", label: "Udhaar" },
              { value: "slow", label: "Slow-moving" },
            ]}
          />
        }
      />
      <div className="space-y-6 p-6 sm:p-8">
        {(tab === "sales" || tab === "pl") && <DateRange value={range} onChange={setRange} />}
        {tab === "pl" && <ProfitLossReport storeId={store.id} qs={qs} />}
        {tab === "udhaar" && <UdhaarList storeId={store.id} />}
        {tab === "slow" && <SlowMoving storeId={store.id} />}
        {tab === "sales" && (
        <>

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
              {s && (num(s.discounts) > 0 || s.cancelledBills > 0 || s.returns.count > 0) && (
                <div className="space-y-1 border-t border-line px-5 py-3 text-sm text-muted">
                  {num(s.discounts) > 0 && <p>Bill discounts given: {inr(s.discounts)}</p>}
                  {s.returns.count > 0 && (
                    <p>
                      Returns: {plural(s.returns.count, "return")}, {inr(s.returns.amount)} · net sales {inr(s.netSales)}
                    </p>
                  )}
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
        </>
        )}
      </div>
    </>
  );
}

// ------------------------------------------------------------ profit & loss

function ProfitLossReport({ storeId, qs }: { storeId: string; qs: string }) {
  const pl = useQuery({
    queryKey: [...pkeys.reports(storeId), "pl", qs],
    queryFn: () => api<ProfitLoss>(`/stores/${storeId}/reports/profit-loss?${qs}`),
    placeholderData: keepPreviousData,
  });
  const p = pl.data;
  if (pl.isError) return <p className="text-sm text-danger">{pl.error.message}</p>;
  if (!p) return <p className="text-sm text-muted">Loading…</p>;
  const net = num(p.netProfit);

  return (
    <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
      <section className="overflow-hidden rounded-xl border border-line">
        <h2 className="border-b border-line px-5 py-3 font-semibold tracking-tight">Profit and loss</h2>
        <dl className="divide-y divide-line text-sm">
          <PLRow label={`Sales (${plural(p.bills, "bill")})`} value={inr(p.sales)} />
          {num(p.returns) > 0 && <PLRow label="Less returns" value={`-${inr(p.returns)}`} />}
          <PLRow label="Net sales" value={inr(p.netSales)} bold />
          <PLRow label="Less cost of items sold" value={`-${inr(p.costOfGoods)}`} />
          <PLRow label="Gross profit" value={inr(p.grossProfit)} bold />
          <PLRow label="Less expenses" value={`-${inr(p.expenses)}`} />
          <div className={cn("flex justify-between gap-3 px-5 py-4", net < 0 ? "bg-danger-soft" : "bg-brand-soft/60")}>
            <dt className="font-semibold">{net < 0 ? "Net loss" : "Net profit"}</dt>
            <dd className={cn("tabular text-xl font-semibold", net < 0 ? "text-danger" : "text-brand")}>{inr(Math.abs(net))}</dd>
          </div>
        </dl>
        <div className="space-y-1 border-t border-line px-5 py-3 text-xs text-subtle">
          <p>Prices and costs include GST, as you pay and charge them. GST inside sales: {inr(p.gstInSales)}.</p>
          {num(p.revenueWithoutCost) > 0 && (
            <p className="text-[#7a5b00]">
              {inr(p.revenueWithoutCost)} of sales were items with no cost price; their profit isn&apos;t counted. Add cost
              prices on the Products page, or enter purchases.
            </p>
          )}
        </div>
      </section>

      <section className="space-y-6">
        <Card title="Expenses">
          {p.expensesByCategory.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-muted">No expenses in this period.</p>
          ) : (
            <dl className="divide-y divide-line">
              {p.expensesByCategory.map((e) => (
                <div key={e.category} className="flex justify-between gap-3 px-5 py-2.5 text-sm">
                  <dt className="text-muted">{e.category}</dt>
                  <dd className="tabular font-medium">{inr(e.amount)}</dd>
                </div>
              ))}
            </dl>
          )}
        </Card>
        <div className="rounded-xl border border-line p-4 text-sm">
          <div className="text-muted">Stock bought in this period</div>
          <div className="tabular mt-1 text-xl font-semibold">{inr(p.purchases.amount)}</div>
          <div className="text-xs text-subtle">
            {plural(p.purchases.count, "purchase")} · not an expense: it becomes cost only when sold
          </div>
        </div>
      </section>
    </div>
  );
}

function PLRow({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="flex justify-between gap-3 px-5 py-3">
      <dt className={bold ? "font-medium" : "text-muted"}>{label}</dt>
      <dd className={cn("tabular", bold && "font-semibold")}>{value}</dd>
    </div>
  );
}

// ------------------------------------------------------------------ udhaar

function UdhaarList({ storeId }: { storeId: string }) {
  const q = useQuery({
    queryKey: [...pkeys.reports(storeId), "udhaar"],
    queryFn: () => api<UdhaarReport>(`/stores/${storeId}/reports/udhaar`),
  });
  const d = q.data;
  const ago = (iso: string | null) => (iso ? dayLabel(new Date(new Date(iso).getTime() + 330 * 60_000).toISOString()) : "—");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-x-3 rounded-xl border border-line bg-haldi-soft/40 px-5 py-4">
        <span className="text-sm text-muted">Outstanding udhaar</span>
        <span className="tabular text-2xl font-semibold tracking-tight">{d ? inrWhole(d.total) : "…"}</span>
        {d && <span className="text-sm text-muted">from {plural(d.customers.length, "customer")}</span>}
        <Link href="/dashboard/customers" className="ml-auto text-sm text-brand hover:underline">
          Take a payment
        </Link>
      </div>
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[620px] text-sm">
          <thead>
            <tr className="border-b border-line bg-background text-left text-xs text-subtle">
              <th className="px-4 py-2.5 font-medium">Customer</th>
              <th className="px-4 py-2.5 font-medium">Mobile</th>
              <th className="px-4 py-2.5 font-medium">Last udhaar</th>
              <th className="px-4 py-2.5 font-medium">Last paid</th>
              <th className="px-4 py-2.5 text-right font-medium">Owes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {q.isPending && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted">Loading…</td>
              </tr>
            )}
            {d?.customers.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted">Nobody owes you money.</td>
              </tr>
            )}
            {d?.customers.map((c) => {
              const over = c.creditLimit !== null && num(c.balance) > num(c.creditLimit);
              return (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-medium">{c.name}</td>
                  <td className="tabular px-4 py-3 text-muted">{c.phone ?? "—"}</td>
                  <td className="tabular px-4 py-3 text-muted">{ago(c.lastCreditAt)}</td>
                  <td className="tabular px-4 py-3 text-muted">{c.lastPaymentAt ? ago(c.lastPaymentAt) : "Never"}</td>
                  <td className="tabular px-4 py-3 text-right font-medium text-[#7a5b00]">
                    {inr(c.balance)}
                    {over && <div className="text-xs font-normal text-danger">over limit {inr(c.creditLimit)}</div>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- slow moving

function SlowMoving({ storeId }: { storeId: string }) {
  const [days, setDays] = useState("30");
  const q = useQuery({
    queryKey: [...pkeys.reports(storeId), "slow", days],
    queryFn: () => api<SlowMovingReport>(`/stores/${storeId}/reports/slow-moving?days=${days}`),
    placeholderData: keepPreviousData,
  });
  const d = q.data;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted">In stock, but not sold in the last</span>
        <Segmented
          label="Days"
          value={days}
          onChange={setDays}
          options={["15", "30", "60", "90"].map((v) => ({ value: v, label: `${v} days` }))}
        />
        {d && (
          <span className="ml-auto text-sm text-muted">
            {plural(d.items.length, "item")} · <span className="tabular font-medium text-foreground">{inr(d.stockValue)}</span> tied up
          </span>
        )}
      </div>
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[620px] text-sm">
          <thead>
            <tr className="border-b border-line bg-background text-left text-xs text-subtle">
              <th className="px-4 py-2.5 font-medium">Item</th>
              <th className="px-4 py-2.5 font-medium">Last sold</th>
              <th className="px-4 py-2.5 text-right font-medium">In stock</th>
              <th className="px-4 py-2.5 text-right font-medium">Cost</th>
              <th className="px-4 py-2.5 text-right font-medium">Stock value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {q.isPending && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted">Loading…</td>
              </tr>
            )}
            {d?.items.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-muted">Everything in stock sold in this time. Nice.</td>
              </tr>
            )}
            {d?.items.map((i) => (
              <tr key={i.id}>
                <td className="px-4 py-3">
                  <span className="font-medium">{i.name}</span>
                  {i.category && <span className="text-xs text-subtle"> · {i.category}</span>}
                </td>
                <td className="tabular px-4 py-3 text-muted">
                  {i.lastSoldAt ? dayLabel(new Date(new Date(i.lastSoldAt).getTime() + 330 * 60_000).toISOString()) : "Never"}
                </td>
                <td className="tabular px-4 py-3 text-right">{qty(i.stockQty, i.unit)}</td>
                <td className="tabular px-4 py-3 text-right text-muted">{i.costPrice ? inr(i.costPrice) : "—"}</td>
                <td className="tabular px-4 py-3 text-right font-medium">{i.stockValue ? inr(i.stockValue) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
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
