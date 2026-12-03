"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { C, fillDays, Meter, PAY_COLOR, RankedBars, SegmentedBar, TrendChart, Waterfall, dayFull } from "@/components/app/charts";
import { DateRange, presets, type Range } from "@/components/app/date-range";
import { PageHeader } from "@/components/app/page-header";
import { Segmented } from "@/components/ui/segmented";
import { api } from "@/lib/api";
import { dayLabel, inr, inrWhole, num, PAYMENT_LABEL, plural, qty } from "@/lib/format";
import { canManage, pkeys, useActiveStore } from "@/lib/queries";
import type { ProfitLoss, ReportSummary, SlowMovingReport, TopItem, UdhaarReport } from "@/lib/types";
import { cn } from "@/lib/utils";

type Tab = "sales" | "pl" | "udhaar" | "slow";

export default function ReportsPage() {
  const store = useActiveStore();
  const [range, setRange] = useState<Range>(() => presets()[2].range);
  const [tab, setTab] = useState<Tab>("sales");
  const allowed = canManage(store?.role);

  if (!store) return null;
  if (!allowed) {
    return (
      <>
        <PageHeader title="Reports" />
        <p className="p-8 text-sm text-muted">Only owners and managers can see reports.</p>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Reports"
        description="Sales, profit, udhaar and stock. Cancelled bills are left out."
        actions={
          <div className="-mx-1 max-w-full overflow-x-auto px-1">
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
          </div>
        }
      />
      <div className="space-y-6 p-4 sm:p-8">
        {(tab === "sales" || tab === "pl") && <DateRange value={range} onChange={setRange} />}
        {tab === "sales" && <SalesReport storeId={store.id} range={range} />}
        {tab === "pl" && <ProfitLossReport storeId={store.id} range={range} />}
        {tab === "udhaar" && <UdhaarReportView storeId={store.id} />}
        {tab === "slow" && <SlowMoving storeId={store.id} />}
      </div>
    </>
  );
}

// ------------------------------------------------------------------ sales

function SalesReport({ storeId, range }: { storeId: string; range: Range }) {
  const qs = `from=${range.from}&to=${range.to}`;
  const summary = useQuery({
    queryKey: [...pkeys.reports(storeId), "summary", qs],
    queryFn: () => api<ReportSummary>(`/stores/${storeId}/reports/summary?${qs}`),
    placeholderData: keepPreviousData,
  });
  const top = useQuery({
    queryKey: [...pkeys.reports(storeId), "top", qs],
    queryFn: () => api<TopItem[]>(`/stores/${storeId}/reports/top-items?${qs}&limit=10`),
    placeholderData: keepPreviousData,
  });

  const s = summary.data;
  const hasProfit = s && num(s.profit.revenue) > 0;
  const margin = hasProfit ? (num(s.profit.grossProfit) / num(s.profit.revenue)) * 100 : 0;
  const coverage = s && num(s.sales) > 0 ? (num(s.profit.revenue) / num(s.sales)) * 100 : 0;
  const multiDay = range.from !== range.to;
  const days = s ? fillDays(s.byDay.map((d) => ({ day: d.day, total: num(d.total), bills: d.bills })), range.from, range.to, { total: 0, bills: 0 }) : [];
  const best = days.reduce<(typeof days)[number] | null>((b, d) => (!b || d.total > b.total ? d : b), null);
  const stale = summary.isPlaceholderData;

  if (summary.isError) return <p className="text-sm text-danger">{summary.error.message}</p>;

  return (
    <div className={cn("space-y-6 transition-opacity", stale && "opacity-60")}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Sales" value={s ? inrWhole(s.sales) : "…"} sub={s ? plural(s.bills, "bill") : undefined} />
        <Stat
          label="Net sales"
          value={s ? inrWhole(s.netSales) : "…"}
          sub={s ? (s.returns.count ? `after ${inrWhole(s.returns.amount)} returns` : `Average bill ${inr(s.averageBill)}`) : undefined}
        />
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
        >
          {hasProfit && <Meter value={Math.max(margin, 0)} max={50} label="Margin" color={margin < 0 ? C.danger : C.brand} />}
        </Stat>
        <Stat label="GST collected" value={s ? inr(s.gst) : "…"} sub={s ? `on ${inrWhole(s.taxableAmount)} taxable` : undefined} />
      </div>

      {multiDay && (
        <Card
          title="Sales by day"
          aside={
            best && best.total > 0 ? (
              <span>
                Best day <span className="font-medium text-foreground">{dayFull(best.day)}</span> · {inrWhole(best.total)}
              </span>
            ) : undefined
          }
        >
          <div className="p-4 sm:p-5">
            {s ? <TrendChart data={days} series={[{ key: "total", label: "Sales", color: C.brand }]} /> : <div className="h-60" />}
            <TableToggle>
              <table className="w-full text-sm">
                <tbody className="divide-y divide-line">
                  {days.map((d) => (
                    <tr key={d.day}>
                      <td className="tabular py-2 text-muted">{dayFull(d.day)}</td>
                      <td className="tabular py-2 text-right text-muted">{plural(d.bills, "bill")}</td>
                      <td className="tabular py-2 text-right font-medium">{inr(d.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableToggle>
          </div>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_1.3fr]">
        <Card title="How customers paid">
          <div className="space-y-4 p-4 sm:p-5">
            {s && s.byPaymentMode.length === 0 && <Empty />}
            {s && s.byPaymentMode.length > 0 && (
              <>
                <SegmentedBar
                  label="Payments"
                  parts={s.byPaymentMode.map((m) => ({
                    key: m.paymentMode,
                    label: PAYMENT_LABEL[m.paymentMode],
                    value: num(m.total),
                    color: PAY_COLOR[m.paymentMode],
                    dark: m.paymentMode === "CREDIT",
                  }))}
                />
                <p className="text-xs text-subtle">
                  {s.byPaymentMode.map((m) => `${PAYMENT_LABEL[m.paymentMode]}: ${plural(m.bills, "bill")}`).join(" · ")}
                </p>
              </>
            )}
            {s && (num(s.discounts) > 0 || s.cancelledBills > 0 || s.returns.count > 0) && (
              <div className="space-y-1 border-t border-line pt-3 text-sm text-muted">
                {num(s.discounts) > 0 && <p>Bill discounts given: {inr(s.discounts)}</p>}
                {s.returns.count > 0 && (
                  <p>
                    Returns: {plural(s.returns.count, "return")}, {inr(s.returns.amount)}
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
          </div>
        </Card>

        <Card title="Top-selling items">
          <div className="p-4 sm:p-5">
            {top.data?.length === 0 && <Empty />}
            {top.data && top.data.length > 0 && (
              <RankedBars
                items={top.data.map((t) => ({
                  key: t.productId ?? t.name,
                  label: t.name,
                  sub: `${qty(t.qty, t.unit)} · ${plural(t.bills, "bill")}`,
                  value: num(t.sales),
                }))}
              />
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

// ---------------------------------------------------------- profit & loss

function ProfitLossReport({ storeId, range }: { storeId: string; range: Range }) {
  const qs = `from=${range.from}&to=${range.to}`;
  const pl = useQuery({
    queryKey: [...pkeys.reports(storeId), "pl", qs],
    queryFn: () => api<ProfitLoss>(`/stores/${storeId}/reports/profit-loss?${qs}`),
    placeholderData: keepPreviousData,
  });
  const p = pl.data;
  if (pl.isError) return <p className="text-sm text-danger">{pl.error.message}</p>;
  if (!p) return <p className="text-sm text-muted">Loading…</p>;

  const net = num(p.netProfit);
  const netSales = num(p.netSales);
  const margin = num(p.revenueWithCost) > 0 ? (num(p.grossProfit) / num(p.revenueWithCost)) * 100 : null;
  const days = p.byDay.map((d) => ({
    day: d.day,
    netSales: num(d.netSales),
    grossProfit: num(d.grossProfit),
    netProfit: num(d.netProfit),
    expenses: num(d.expenses),
  }));
  const multiDay = days.length > 1;

  return (
    <div className={cn("space-y-6 transition-opacity", pl.isPlaceholderData && "opacity-60")}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Net sales" value={inrWhole(netSales)} sub={`${plural(p.bills, "bill")}${num(p.returns) ? `, after ${inrWhole(p.returns)} returns` : ""}`} />
        <Stat label="Gross profit" value={inrWhole(p.grossProfit)} sub={margin === null ? "Needs cost prices" : `${margin.toFixed(1)}% margin`}>
          {margin !== null && <Meter value={Math.max(margin, 0)} max={50} label="Margin" color={margin < 0 ? C.danger : C.brand} />}
        </Stat>
        <Stat label="Expenses" value={inrWhole(p.expenses)} sub={`${p.expensesByCategory.length} ${p.expensesByCategory.length === 1 ? "kind" : "kinds"}`} />
        <Stat
          label={net < 0 ? "Net loss" : "Net profit"}
          value={inrWhole(Math.abs(net))}
          tone={net < 0 ? "bad" : "good"}
          sub={netSales > 0 ? `${((net / netSales) * 100).toFixed(1)}% of net sales` : undefined}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <Card title="Where the money went">
          <div className="space-y-4 p-4 sm:p-5">
            <Waterfall
              steps={[
                { label: "Net sales", value: netSales, kind: "total" },
                { label: "Cost of items sold", value: num(p.costOfGoods), kind: "less" },
                { label: "Gross profit", value: num(p.grossProfit), kind: "total" },
                { label: "Expenses", value: num(p.expenses), kind: "less" },
                { label: net < 0 ? "Net loss" : "Net profit", value: net, kind: "result" },
              ]}
            />
            <div className="space-y-1 border-t border-line pt-3 text-xs text-subtle">
              <p>
                Sales {inr(p.sales)}
                {num(p.returns) > 0 && <> − returns {inr(p.returns)}</>} = net sales {inr(p.netSales)}. Prices and costs include GST, as you
                pay and charge them (GST inside sales: {inr(p.gstInSales)}).
              </p>
              {num(p.revenueWithoutCost) > 0 && (
                <p className="text-[#7a5b00]">
                  {inr(p.revenueWithoutCost)} of sales were items with no cost price, so their profit isn&apos;t counted. Add cost prices on
                  the Products page, or enter purchases.
                </p>
              )}
            </div>
          </div>
        </Card>

        <div className="space-y-6">
          <Card title="Expenses by kind">
            <div className="p-4 sm:p-5">
              {p.expensesByCategory.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted">No expenses in this period.</p>
              ) : (
                <RankedBars
                  color={C.blue}
                  items={p.expensesByCategory.map((e) => ({ key: e.category, label: e.category, value: num(e.amount) }))}
                />
              )}
            </div>
          </Card>
          <div className="rounded-xl border border-line p-4 text-sm">
            <div className="text-muted">Stock bought in this period</div>
            <div className="mt-1 text-xl font-semibold">{inr(p.purchases.amount)}</div>
            <div className="text-xs text-subtle">
              {plural(p.purchases.count, "purchase")} · not an expense: it becomes cost only when sold
            </div>
          </div>
        </div>
      </div>

      {multiDay && (
        <Card title="Sales and profit by day" aside={<span>Track how the shop is doing day to day</span>}>
          <div className="p-4 sm:p-5">
            <TrendChart
              data={days}
              series={[
                { key: "netSales", label: "Net sales", color: C.brand },
                { key: "grossProfit", label: "Gross profit", color: C.blue },
              ]}
            />
            <TableToggle>
              <table className="w-full min-w-[480px] text-sm">
                <thead>
                  <tr className="text-left text-xs text-subtle">
                    <th className="py-2 font-medium">Day</th>
                    <th className="py-2 text-right font-medium">Net sales</th>
                    <th className="py-2 text-right font-medium">Gross profit</th>
                    <th className="py-2 text-right font-medium">Expenses</th>
                    <th className="py-2 text-right font-medium">Net profit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {days.map((d) => (
                    <tr key={d.day}>
                      <td className="tabular py-2 text-muted">{dayFull(d.day)}</td>
                      <td className="tabular py-2 text-right">{inr(d.netSales)}</td>
                      <td className="tabular py-2 text-right">{inr(d.grossProfit)}</td>
                      <td className="tabular py-2 text-right text-muted">{inr(d.expenses)}</td>
                      <td className={cn("tabular py-2 text-right font-medium", d.netProfit < 0 && "text-danger")}>{inr(d.netProfit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableToggle>
          </div>
        </Card>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ udhaar

const istDay = (iso: string) => dayLabel(new Date(new Date(iso).getTime() + 330 * 60_000).toISOString());

function UdhaarReportView({ storeId }: { storeId: string }) {
  const q = useQuery({
    queryKey: [...pkeys.reports(storeId), "udhaar"],
    queryFn: () => api<UdhaarReport>(`/stores/${storeId}/reports/udhaar`),
  });
  const d = q.data;
  const top = d?.customers.slice(0, 10) ?? [];
  const fewOwe = (d?.customers.length ?? 0) <= 5;
  const topShare =
    d && num(d.total) > 0 ? (top.slice(0, fewOwe ? 1 : 5).reduce((s, c) => s + num(c.balance), 0) / num(d.total)) * 100 : 0;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Udhaar to collect" value={d ? inrWhole(d.total) : "…"} sub={d ? `from ${plural(d.customers.length, "customer")}` : undefined} />
        <Stat
          label={fewOwe ? "Biggest one owes" : "Biggest 5 owe"}
          value={d ? `${topShare.toFixed(0)}%` : "…"}
          sub={fewOwe && top[0] ? `${top[0].name}, of all udhaar` : "of all udhaar"}
        >
          {d && <Meter value={topShare} max={100} label="Share owed by the biggest" color={C.haldi} />}
        </Stat>
        <Stat
          label="Over their limit"
          value={d ? String(d.customers.filter((c) => c.creditLimit !== null && num(c.balance) > num(c.creditLimit)).length) : "…"}
          sub="customers"
        />
        <Stat
          label="Never paid back"
          value={d ? String(d.customers.filter((c) => !c.lastPaymentAt).length) : "…"}
          sub="customers with udhaar"
        />
      </div>

      {top.length > 0 && (
        <Card
          title="Who owes the most"
          aside={
            <Link href="/dashboard/customers" className="text-brand hover:underline">
              Take a payment
            </Link>
          }
        >
          <div className="p-4 sm:p-5">
            <RankedBars
              color={C.haldi}
              items={top.map((c) => ({
                key: c.id,
                label: c.name,
                sub: c.lastPaymentAt ? `Last paid ${istDay(c.lastPaymentAt)}` : "Never paid",
                value: num(c.balance),
              }))}
            />
          </div>
        </Card>
      )}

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
            {q.isPending && <MsgRow cols={5}>Loading…</MsgRow>}
            {d?.customers.length === 0 && <MsgRow cols={5}>Nobody owes you money.</MsgRow>}
            {d?.customers.map((c) => {
              const over = c.creditLimit !== null && num(c.balance) > num(c.creditLimit);
              return (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-medium">{c.name}</td>
                  <td className="tabular px-4 py-3 text-muted">{c.phone ?? "—"}</td>
                  <td className="tabular px-4 py-3 text-muted">{c.lastCreditAt ? istDay(c.lastCreditAt) : "—"}</td>
                  <td className="tabular px-4 py-3 text-muted">{c.lastPaymentAt ? istDay(c.lastPaymentAt) : "Never"}</td>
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
  const valued = d?.items.filter((i) => num(i.stockValue) > 0).slice(0, 10) ?? [];

  return (
    <div className={cn("space-y-6 transition-opacity", q.isPlaceholderData && "opacity-60")}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted">In stock, but not sold in the last</span>
        <div className="max-w-full overflow-x-auto">
          <Segmented
            label="Days"
            value={days}
            onChange={setDays}
            options={["15", "30", "60", "90"].map((v) => ({ value: v, label: `${v} days` }))}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Money tied up" value={d ? inrWhole(d.stockValue) : "…"} sub="at cost price" />
        <Stat label="Items not selling" value={d ? String(d.items.length) : "…"} sub={`no sale in ${days} days`} />
      </div>

      {valued.length > 0 && (
        <Card title="Most money stuck in stock" aside={<span>Think about a discount or a return to the supplier</span>}>
          <div className="p-4 sm:p-5">
            <RankedBars
              color={C.blue}
              items={valued.map((i) => ({
                key: i.id,
                label: i.name,
                sub: `${qty(i.stockQty, i.unit)} · ${i.lastSoldAt ? `last sold ${istDay(i.lastSoldAt)}` : "never sold"}`,
                value: num(i.stockValue),
              }))}
            />
          </div>
        </Card>
      )}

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
            {q.isPending && <MsgRow cols={5}>Loading…</MsgRow>}
            {d?.items.length === 0 && <MsgRow cols={5}>Everything in stock sold in this time. Nice.</MsgRow>}
            {d?.items.map((i) => (
              <tr key={i.id}>
                <td className="px-4 py-3">
                  <span className="font-medium">{i.name}</span>
                  {i.category && <span className="text-xs text-subtle"> · {i.category}</span>}
                </td>
                <td className="tabular px-4 py-3 text-muted">{i.lastSoldAt ? istDay(i.lastSoldAt) : "Never"}</td>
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

// ------------------------------------------------------------------- bits

function Stat({
  label,
  value,
  sub,
  tone,
  children,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "good" | "bad";
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-line p-4",
        tone === "good" && "bg-brand-soft/50",
        tone === "bad" && "bg-danger-soft",
      )}
    >
      <div className="text-sm text-muted">{label}</div>
      <div className={cn("mt-1 text-xl font-semibold tracking-tight sm:text-2xl", tone === "bad" && "text-danger")}>{value}</div>
      {children && <div className="mt-2">{children}</div>}
      {sub && <div className="mt-1 text-xs text-subtle">{sub}</div>}
    </div>
  );
}

function Card({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-line">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-line px-4 py-3 sm:px-5">
        <h2 className="font-semibold tracking-tight">{title}</h2>
        {aside && <div className="text-sm text-muted">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

/** Every chart's numbers, as a table, one click away */
function TableToggle({ children }: { children: React.ReactNode }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-brand hover:underline">Show as table</summary>
      <div className="mt-2 max-h-80 overflow-auto">{children}</div>
    </details>
  );
}

function MsgRow({ cols, children }: { cols: number; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={cols} className="px-4 py-10 text-center text-muted">
        {children}
      </td>
    </tr>
  );
}

function Empty() {
  return <p className="py-4 text-center text-sm text-muted">No sales in this period.</p>;
}
