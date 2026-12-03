"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { BillDialog } from "@/components/app/bill-dialog";
import { DateRange, presets, type Range } from "@/components/app/date-range";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { api } from "@/lib/api";
import { Segmented } from "@/components/ui/segmented";
import { inr, num, paidBy, PAYMENT_LABEL, plural, when } from "@/lib/format";
import { canManage, pkeys, useActiveStore } from "@/lib/queries";
import type { Page, SaleReturnSummary, SaleSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;

export default function BillsPage() {
  const store = useActiveStore();
  const [range, setRange] = useState<Range>(() => presets()[0].range);
  const [billNo, setBillNo] = useState("");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [view, setView] = useState<"bills" | "returns">("bills");

  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
  if (billNo) params.set("billNo", billNo);
  else {
    params.set("from", range.from);
    params.set("to", range.to);
  }

  const sales = useQuery({
    queryKey: [...pkeys.sales(store?.id ?? ""), params.toString()],
    queryFn: () => api<Page<SaleSummary>>(`/stores/${store!.id}/sales?${params}`),
    enabled: !!store && view === "bills",
    placeholderData: keepPreviousData,
  });
  const returns = useQuery({
    queryKey: [...pkeys.returns(store?.id ?? ""), range.from, range.to],
    queryFn: () =>
      api<Page<SaleReturnSummary> & { amount: string }>(`/stores/${store!.id}/returns?from=${range.from}&to=${range.to}&limit=200`),
    enabled: !!store && view === "returns" && canManage(store.role),
    placeholderData: keepPreviousData,
  });

  if (!store) return null;
  const total = sales.data?.total ?? 0;
  const pages = Math.ceil(total / PAGE_SIZE);
  const completed = sales.data?.items.filter((s) => s.status === "COMPLETED") ?? [];
  const pageTotal = completed.reduce((sum, s) => sum + num(s.total), 0);

  return (
    <>
      <PageHeader
        title="Bills"
        description={
          store.role === "CASHIER"
            ? "Bills you made. Open one to print it again."
            : "Every bill. Open one to print it again, take back items, or cancel it."
        }
        actions={
          canManage(store.role) && (
            <Segmented
              label="Show"
              value={view}
              onChange={setView}
              options={[
                { value: "bills", label: "Bills" },
                { value: "returns", label: "Returns" },
              ]}
            />
          )
        }
      />
      <div className="space-y-4 p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-3">
          <DateRange
            value={range}
            onChange={(r) => {
              setRange(r);
              setBillNo("");
              setPage(0);
            }}
          />
          <div className={cn("relative ml-auto w-40", view === "returns" && "hidden")}>
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-subtle" />
            <Input
              aria-label="Find bill number"
              placeholder="Bill no."
              inputMode="numeric"
              value={billNo}
              onChange={(e) => {
                setBillNo(e.target.value.replace(/\D/g, ""));
                setPage(0);
              }}
              className="h-9 pl-8"
            />
          </div>
        </div>

        {view === "returns" ? (
          <ReturnsTable data={returns.data} error={returns.error?.message} loading={returns.isPending} onOpen={setOpen} />
        ) : (
        <>
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[680px] text-sm">
            <thead>
              <tr className="border-b border-line bg-background text-left text-xs text-subtle">
                <th className="px-4 py-2.5 font-medium">Bill</th>
                <th className="px-4 py-2.5 font-medium">Time</th>
                <th className="px-4 py-2.5 font-medium">Customer</th>
                <th className="px-4 py-2.5 font-medium">Cashier</th>
                <th className="px-4 py-2.5 text-right font-medium">Items</th>
                <th className="px-4 py-2.5 font-medium">Paid by</th>
                <th className="px-4 py-2.5 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {sales.isPending && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted">Loading…</td>
                </tr>
              )}
              {sales.isError && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-danger">{sales.error.message}</td>
                </tr>
              )}
              {sales.data?.items.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted">
                    {billNo ? `No bill #${billNo}.` : "No bills in this period."}
                  </td>
                </tr>
              )}
              {sales.data?.items.map((s) => {
                const cancelled = s.status === "CANCELLED";
                return (
                  <tr
                    key={s.id}
                    tabIndex={0}
                    onClick={() => setOpen(s.id)}
                    onKeyDown={(e) => e.key === "Enter" && setOpen(s.id)}
                    className="cursor-pointer outline-none hover:bg-background focus-visible:bg-brand-soft"
                  >
                    <td className="tabular px-4 py-3 font-medium">
                      #{s.billNo}
                      {cancelled && (
                        <span className="ml-2 rounded bg-danger-soft px-1.5 py-0.5 text-xs font-medium text-danger">Cancelled</span>
                      )}
                      {s._count.returns > 0 && (
                        <span className="ml-2 rounded bg-haldi-soft px-1.5 py-0.5 text-xs font-medium">Returned</span>
                      )}
                    </td>
                    <td className="tabular px-4 py-3 whitespace-nowrap text-muted">{when(s.createdAt)}</td>
                    <td className="px-4 py-3 text-muted">{[s.customerName, s.customerPhone].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="px-4 py-3 text-muted">{s.cashier?.name ?? "—"}</td>
                    <td className="tabular px-4 py-3 text-right text-muted">{s._count.items}</td>
                    <td className="px-4 py-3">{paidBy(s.payments, s.paymentMode)}</td>
                    <td className={cn("tabular px-4 py-3 text-right font-medium", cancelled && "text-subtle line-through")}>
                      {inr(s.total)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {completed.length > 0 && pages <= 1 && (
              <tfoot>
                <tr className="border-t border-line bg-background">
                  <td colSpan={6} className="px-4 py-2.5 text-sm text-muted">
                    {plural(completed.length, "bill")}{total > completed.length && ` (+${total - completed.length} cancelled)`}
                  </td>
                  <td className="tabular px-4 py-2.5 text-right font-semibold">{inr(pageTotal)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {pages > 1 && (
          <div className="flex items-center justify-between text-sm text-muted">
            <span>
              {page * PAGE_SIZE + 1}–{Math.min(total, (page + 1) * PAGE_SIZE)} of {plural(total, "bill")}
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button size="sm" variant="outline" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </div>
        )}
        </>
        )}
      </div>

      {open && <BillDialog storeId={store.id} saleId={open} role={store.role} onClose={() => setOpen(null)} />}
    </>
  );
}

function ReturnsTable({
  data,
  error,
  loading,
  onOpen,
}: {
  data?: Page<SaleReturnSummary> & { amount: string };
  error?: string;
  loading: boolean;
  onOpen: (saleId: string) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full min-w-[680px] text-sm">
        <thead>
          <tr className="border-b border-line bg-background text-left text-xs text-subtle">
            <th className="px-4 py-2.5 font-medium">Return</th>
            <th className="px-4 py-2.5 font-medium">Time</th>
            <th className="px-4 py-2.5 font-medium">From bill</th>
            <th className="px-4 py-2.5 font-medium">Customer</th>
            <th className="px-4 py-2.5 font-medium">Reason</th>
            <th className="px-4 py-2.5 font-medium">Refund</th>
            <th className="px-4 py-2.5 text-right font-medium">Amount</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {loading && (
            <tr>
              <td colSpan={7} className="px-4 py-10 text-center text-muted">Loading…</td>
            </tr>
          )}
          {error && (
            <tr>
              <td colSpan={7} className="px-4 py-10 text-center text-danger">{error}</td>
            </tr>
          )}
          {data?.items.length === 0 && (
            <tr>
              <td colSpan={7} className="px-4 py-10 text-center text-muted">No returns in this period.</td>
            </tr>
          )}
          {data?.items.map((r) => (
            <tr
              key={r.id}
              tabIndex={0}
              onClick={() => onOpen(r.sale.id)}
              onKeyDown={(e) => e.key === "Enter" && onOpen(r.sale.id)}
              className="cursor-pointer outline-none hover:bg-background focus-visible:bg-brand-soft"
            >
              <td className="tabular px-4 py-3 font-medium">#{r.returnNo}</td>
              <td className="tabular px-4 py-3 whitespace-nowrap text-muted">{when(r.createdAt)}</td>
              <td className="tabular px-4 py-3">Bill #{r.sale.billNo}</td>
              <td className="px-4 py-3 text-muted">{r.customer?.name ?? "—"}</td>
              <td className="px-4 py-3 text-muted">{r.reason ?? "—"}</td>
              <td className="px-4 py-3">{r.refundMode === "CREDIT" ? "Less udhaar" : PAYMENT_LABEL[r.refundMode]}</td>
              <td className="tabular px-4 py-3 text-right font-medium">{inr(r.total)}</td>
            </tr>
          ))}
        </tbody>
        {data && data.items.length > 0 && (
          <tfoot>
            <tr className="border-t border-line bg-background">
              <td colSpan={6} className="px-4 py-2.5 text-sm text-muted">{plural(data.total, "return")}</td>
              <td className="tabular px-4 py-2.5 text-right font-semibold">{inr(data.amount)}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
