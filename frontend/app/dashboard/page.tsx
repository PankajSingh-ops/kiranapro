"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Check, ReceiptText } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { inr, inrWhole, PAYMENT_LABEL, qty } from "@/lib/format";
import { canManage, keys, pkeys, useActiveStore, useMe, type Member } from "@/lib/queries";
import type { Page, Product, ReportSummary, SaleSummary } from "@/lib/types";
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
        {manager && (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Today's sales" value={s ? inrWhole(s.sales) : "…"} />
            <Stat label="Bills today" value={s ? String(s.bills) : "…"} />
            <Stat label="Average bill" value={s ? inr(s.averageBill) : "…"} />
            <Stat
              label="Paid by"
              value={
                s
                  ? s.byPaymentMode.length
                    ? s.byPaymentMode.map((m) => `${PAYMENT_LABEL[m.paymentMode]} ${inrWhole(m.total)}`).join(" · ")
                    : "—"
                  : "…"
              }
              small
            />
          </div>
        )}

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

function Stat({ label, value, small }: { label: string; value: string; small?: boolean }) {
  return (
    <div className="rounded-xl border border-line p-4">
      <div className="text-sm text-muted">{label}</div>
      <div className={cn("tabular mt-1 font-semibold tracking-tight", small ? "text-sm leading-6" : "text-2xl")}>{value}</div>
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
              #{b.billNo} <span className="text-subtle">· {PAYMENT_LABEL[b.paymentMode]}</span>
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
