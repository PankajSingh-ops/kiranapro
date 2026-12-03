"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Check, ReceiptText } from "lucide-react";
import { C, Delta, fillDays, Meter, PAY_COLOR, SegmentedBar, TrendChart } from "@/components/app/charts";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { addDays, inr, inrWhole, num, paidBy, PAYMENT_LABEL, plural, qty, todayIST } from "@/lib/format";
import { canManage, keys, pkeys, useActiveStore, useMe, type Member } from "@/lib/queries";
import type { CustomerPage, Page, Product, ReportSummary, SaleSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function DashboardHome() {
  const { data: me } = useMe();
  const store = useActiveStore();
  const manager = canManage(store?.role);
  const storeId = store?.id ?? "";

  const members = useQuery({
    queryKey: keys.members(storeId),
    queryFn: () => api<Member[]>(`/stores/${storeId}/members`),
    enabled: !!store && manager,
  });
  const anyProduct = useQuery({
    queryKey: [...pkeys.products(storeId), "any"],
    queryFn: () => api<Page<Product>>(`/stores/${storeId}/products?limit=1&includeInactive=true`),
    enabled: !!store,
  });
  const lowStock = useQuery({
    queryKey: [...pkeys.products(storeId), "low"],
    queryFn: () => api<Page<Product>>(`/stores/${storeId}/products?lowStock=true&limit=8`),
    enabled: !!store && manager,
  });
  const today = useQuery({
    queryKey: [...pkeys.reports(storeId), "summary", "today"],
    queryFn: () => api<ReportSummary>(`/stores/${storeId}/reports/summary`),
    enabled: !!store && manager,
  });
  const day = todayIST();
  const weekFrom = addDays(day, -6);
  const week = useQuery({
    queryKey: [...pkeys.reports(storeId), "summary", "week", weekFrom],
    queryFn: () => api<ReportSummary>(`/stores/${storeId}/reports/summary?from=${weekFrom}&to=${day}`),
    enabled: !!store && manager,
  });
  const udhaar = useQuery({
    queryKey: [...pkeys.customers(storeId), "outstanding"],
    queryFn: () => api<CustomerPage>(`/stores/${storeId}/customers?limit=1&owing=true`),
    enabled: !!store,
  });
  // Cashiers: their own bills today
  const myBills = useQuery({
    queryKey: [...pkeys.sales(storeId), "today-home"],
    queryFn: () => api<Page<SaleSummary>>(`/stores/${storeId}/sales?limit=5`),
    enabled: !!store && !manager,
  });

  if (!me || !store) return null;
  const firstName = me.name.split(" ")[0];
  const hasStaff = (members.data?.length ?? 0) > 1;
  const hasProducts = (anyProduct.data?.total ?? 0) > 0;
  const hasSales = (today.data?.bills ?? 0) > 0 || (myBills.data?.total ?? 0) > 0;

  const steps = [
    { title: "Create your shop", done: true },
    {
      title: "Add your products",
      body: "Add them one by one, scan barcodes, or import a CSV file from Excel.",
      done: hasProducts,
      href: manager ? "/dashboard/products" : undefined,
    },
    {
      title: "Add your staff",
      body: "Give cashiers their own login so every bill shows who made it.",
      done: hasStaff,
      href: manager ? "/dashboard/staff" : undefined,
    },
    {
      title: "Make your first bill",
      body: "Plug in a USB barcode scanner and a 58 mm or 80 mm thermal printer, then bill a test item.",
      done: hasSales,
      href: "/dashboard/billing",
    },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const s = today.data;

  return (
    <>
      <PageHeader
        title={`Namaste, ${firstName}`}
        description={store.name}
        actions={
          <Button asChild>
            <Link href="/dashboard/billing">
              <ReceiptText /> New bill
            </Link>
          </Button>
        }
      />

      <div className="space-y-6 p-6 sm:p-8">
        {manager && <ManagerOverview today={s} week={week.data} weekFrom={weekFrom} day={day} udhaar={udhaar.data} />}

        <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
          {doneCount < steps.length ? (
            <Checklist steps={steps} doneCount={doneCount} />
          ) : manager ? (
            <LowStock items={lowStock.data?.items} total={lowStock.data?.total ?? 0} />
          ) : (
            <MyBills items={myBills.data?.items} />
          )}

          {doneCount < steps.length && manager ? (
            <LowStock items={lowStock.data?.items} total={lowStock.data?.total ?? 0} />
          ) : doneCount === steps.length && manager ? (
            <QuickLinks />
          ) : !manager && doneCount < steps.length ? (
            <MyBills items={myBills.data?.items} />
          ) : null}
        </div>
      </div>
    </>
  );
}

function ManagerOverview({
  today,
  week,
  weekFrom,
  day,
  udhaar,
}: {
  today?: ReportSummary;
  week?: ReportSummary;
  weekFrom: string;
  day: string;
  udhaar?: CustomerPage;
}) {
  const days = week
    ? fillDays(
        week.byDay.map((d) => ({ day: d.day, total: num(d.total), bills: d.bills })),
        weekFrom,
        day,
        { total: 0, bills: 0 },
      )
    : [];
  const yesterday = days.at(-2)?.total ?? 0;
  const weekTotal = days.reduce((sum, d) => sum + d.total, 0);
  const profit = today ? num(today.profit.grossProfit) : 0;
  const revenue = today ? num(today.profit.revenue) : 0;
  const margin = revenue > 0 ? (profit / revenue) * 100 : null;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Today's sales" value={today ? inrWhole(today.sales) : "…"}>
          {today && week && <Delta now={num(today.sales)} before={yesterday} label="vs yesterday" />}
        </Stat>
        <Stat label="Bills today" value={today ? String(today.bills) : "…"}>
          {today && today.bills > 0 && <span className="text-xs text-subtle">Average {inr(today.averageBill)}</span>}
        </Stat>
        <Stat label="Gross profit today" value={today ? (margin === null ? "—" : inrWhole(profit)) : "…"}>
          {margin !== null ? (
            <div className="space-y-1">
              <Meter value={Math.max(margin, 0)} max={50} label="Margin" color={margin < 0 ? C.danger : C.brand} />
              <span className="text-xs text-subtle">{margin.toFixed(1)}% margin</span>
            </div>
          ) : (
            today && <span className="text-xs text-subtle">Needs cost prices</span>
          )}
        </Stat>
        <Link href="/dashboard/customers" className="rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-brand">
          <Stat label="Udhaar to collect" value={udhaar ? inrWhole(udhaar.outstanding.amount) : "…"}>
            {udhaar && <span className="text-xs text-subtle">from {plural(udhaar.outstanding.customers, "customer")}</span>}
          </Stat>
        </Link>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <section className="min-w-0 rounded-xl border border-line p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold tracking-tight">Sales, last 7 days</h2>
            <span className="text-sm text-muted">
              Total <span className="tabular font-medium text-foreground">{inrWhole(weekTotal)}</span>
            </span>
          </div>
          {week ? (
            <TrendChart data={days} series={[{ key: "total", label: "Sales", color: C.brand }]} highlight={day} height={220} />
          ) : (
            <div className="h-[220px]" />
          )}
        </section>

        <section className="min-w-0 rounded-xl border border-line p-4 sm:p-5">
          <h2 className="mb-1 font-semibold tracking-tight">How customers paid today</h2>
          <p className="mb-4 text-sm text-muted">Udhaar is the part put on the khata.</p>
          {today && today.byPaymentMode.length > 0 ? (
            <SegmentedBar
              label="Today's payments"
              parts={today.byPaymentMode.map((m) => ({
                key: m.paymentMode,
                label: PAYMENT_LABEL[m.paymentMode],
                value: num(m.total),
                color: PAY_COLOR[m.paymentMode],
                dark: m.paymentMode === "CREDIT",
              }))}
            />
          ) : (
            <p className="py-6 text-center text-sm text-muted">{today ? "No sales yet today." : "…"}</p>
          )}
        </section>
      </div>
    </>
  );
}

function Stat({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="h-full rounded-xl border border-line p-4">
      <div className="text-sm text-muted">{label}</div>
      <div className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">{value}</div>
      {children && <div className="mt-1.5">{children}</div>}
    </div>
  );
}

type Step = { title: string; body?: string; done: boolean; href?: string };

function Checklist({ steps, doneCount }: { steps: Step[]; doneCount: number }) {
  return (
    <section className="rounded-xl border border-line">
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <div>
          <h2 className="font-semibold tracking-tight">Get your shop ready</h2>
          <p className="mt-0.5 text-sm text-muted">
            {doneCount} of {steps.length} done
          </p>
        </div>
        <div className="h-1.5 w-28 overflow-hidden rounded-full bg-line" aria-hidden>
          <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${(doneCount / steps.length) * 100}%` }} />
        </div>
      </div>
      <ol className="divide-y divide-line">
        {steps.map((s) => {
          const content = (
            <>
              <span
                className={cn(
                  "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border",
                  s.done ? "border-brand bg-brand text-white" : "border-line-strong",
                )}
              >
                {s.done && <Check className="size-3" strokeWidth={3} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block text-sm font-medium", s.done && "text-muted line-through")}>{s.title}</span>
                {s.body && !s.done && <span className="mt-0.5 block text-sm text-muted">{s.body}</span>}
              </span>
              {s.href && !s.done && <ArrowRight className="mt-0.5 size-4 text-subtle" />}
            </>
          );
          return (
            <li key={s.title}>
              {s.href && !s.done ? (
                <Link href={s.href} className="flex gap-3 px-5 py-4 hover:bg-background">
                  {content}
                </Link>
              ) : (
                <div className="flex gap-3 px-5 py-4">{content}</div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function LowStock({ items, total }: { items?: Product[]; total: number }) {
  return (
    <section className="overflow-hidden rounded-xl border border-line">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 className="flex items-center gap-2 font-semibold tracking-tight">
          <AlertTriangle className="size-4 text-haldi" /> Low stock
        </h2>
        {total > 0 && (
          <Link href="/dashboard/products" className="text-sm text-brand hover:underline">
            {total > (items?.length ?? 0) ? `All ${total}` : "Products"}
          </Link>
        )}
      </div>
      {items?.length === 0 && (
        <p className="px-5 py-8 text-center text-sm text-muted">
          Nothing is running low. Set a &ldquo;low-stock alert&rdquo; on products to be warned here.
        </p>
      )}
      <ul className="divide-y divide-line">
        {items?.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
            <span className="min-w-0 truncate">{p.name}</span>
            <span className="tabular shrink-0 font-medium text-[#7a5b00]">{qty(p.stockQty, p.unit)} left</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function MyBills({ items }: { items?: SaleSummary[] }) {
  return (
    <section className="overflow-hidden rounded-xl border border-line">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 className="font-semibold tracking-tight">Your bills today</h2>
        <Link href="/dashboard/bills" className="text-sm text-brand hover:underline">
          All bills
        </Link>
      </div>
      {items?.length === 0 && <p className="px-5 py-8 text-center text-sm text-muted">No bills yet today.</p>}
      <ul className="divide-y divide-line">
        {items?.map((b) => (
          <li key={b.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
            <span>
              #{b.billNo} <span className="text-subtle">· {paidBy(b.payments, b.paymentMode)}</span>
            </span>
            <span className={cn("tabular font-medium", b.status === "CANCELLED" && "text-subtle line-through")}>{inr(b.total)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function QuickLinks() {
  const links = [
    { href: "/dashboard/cashbook", title: "Cash book", body: "Count the drawer at closing" },
    { href: "/dashboard/customers", title: "Customers & udhaar", body: "Who owes what, take payments" },
    { href: "/dashboard/purchases/new", title: "New purchase", body: "Enter a supplier's bill; stock goes up" },
    { href: "/dashboard/reports", title: "Reports", body: "Sales, profit & loss, udhaar, slow-moving items" },
  ];
  return (
    <section className="overflow-hidden rounded-xl border border-line">
      <ul className="divide-y divide-line">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="flex items-center gap-3 px-5 py-4 hover:bg-background">
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{l.title}</span>
                <span className="block text-sm text-muted">{l.body}</span>
              </span>
              <ArrowRight className="size-4 text-subtle" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
