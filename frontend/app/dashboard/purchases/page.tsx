"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, Plus } from "lucide-react";
import { DateRange, presets, type Range } from "@/components/app/date-range";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { FormError, Modal } from "@/components/ui/modal";
import { api } from "@/lib/api";
import { dayLabel, inr, num, PAYMENT_LABEL, plural, qty, when } from "@/lib/format";
import { canManage, pkeys, useActiveStore } from "@/lib/queries";
import type { Page, Purchase, PurchaseSummary } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function PurchasesPage() {
  const store = useActiveStore();
  const [range, setRange] = useState<Range>(() => presets()[4].range);
  const [open, setOpen] = useState<string | null>(null);
  const allowed = canManage(store?.role);

  const list = useQuery({
    queryKey: [...pkeys.purchases(store?.id ?? ""), range.from, range.to],
    queryFn: () =>
      api<Page<PurchaseSummary> & { amount: string }>(
        `/stores/${store!.id}/purchases?from=${range.from}&to=${range.to}&limit=500`,
      ),
    enabled: !!store && allowed,
    placeholderData: keepPreviousData,
  });

  if (!store) return null;
  if (!allowed) {
    return (
      <>
        <PageHeader title="Purchases" />
        <p className="p-8 text-sm text-muted">Only owners and managers can enter purchases.</p>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Purchases"
        description="Stock you bought. Saving a purchase adds the items to stock and the amount to the supplier's account."
        actions={
          <Button asChild>
            <Link href="/dashboard/purchases/new">
              <Plus /> New purchase
            </Link>
          </Button>
        }
      />
      <div className="space-y-4 p-6 sm:p-8">
        <DateRange value={range} onChange={setRange} />
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-line bg-background text-left text-xs text-subtle">
                <th className="px-4 py-2.5 font-medium">No.</th>
                <th className="px-4 py-2.5 font-medium">Bill date</th>
                <th className="px-4 py-2.5 font-medium">Supplier</th>
                <th className="px-4 py-2.5 font-medium">Their bill no.</th>
                <th className="px-4 py-2.5 text-right font-medium">Items</th>
                <th className="px-4 py-2.5 text-right font-medium">Paid</th>
                <th className="px-4 py-2.5 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.isPending && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted">Loading…</td>
                </tr>
              )}
              {list.isError && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-danger">{list.error.message}</td>
                </tr>
              )}
              {list.data?.items.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-muted">No purchases in this period.</td>
                </tr>
              )}
              {list.data?.items.map((p) => {
                const cancelled = p.status === "CANCELLED";
                return (
                  <tr
                    key={p.id}
                    tabIndex={0}
                    onClick={() => setOpen(p.id)}
                    onKeyDown={(e) => e.key === "Enter" && setOpen(p.id)}
                    className="cursor-pointer outline-none hover:bg-background focus-visible:bg-brand-soft"
                  >
                    <td className="tabular px-4 py-3 font-medium">
                      #{p.purchaseNo}
                      {cancelled && (
                        <span className="ml-2 rounded bg-danger-soft px-1.5 py-0.5 text-xs font-medium text-danger">Cancelled</span>
                      )}
                    </td>
                    <td className="tabular px-4 py-3 whitespace-nowrap text-muted">{dayLabel(p.billDate)}</td>
                    <td className="px-4 py-3">{p.supplier?.name ?? <span className="text-muted">Cash purchase</span>}</td>
                    <td className="tabular px-4 py-3 text-muted">{p.supplierBillNo ?? "—"}</td>
                    <td className="tabular px-4 py-3 text-right text-muted">{p._count.items}</td>
                    <td className="tabular px-4 py-3 text-right text-muted">{inr(p.paidAmount)}</td>
                    <td className={cn("tabular px-4 py-3 text-right font-medium", cancelled && "text-subtle line-through")}>
                      {inr(p.total)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {list.data && list.data.items.length > 0 && (
              <tfoot>
                <tr className="border-t border-line bg-background">
                  <td colSpan={6} className="px-4 py-2.5 text-sm text-muted">{plural(list.data.total, "purchase")}</td>
                  <td className="tabular px-4 py-2.5 text-right font-semibold">{inr(list.data.amount)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
      {open && <PurchaseDialog storeId={store.id} purchaseId={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function PurchaseDialog({ storeId, purchaseId, onClose }: { storeId: string; purchaseId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: [...pkeys.purchases(storeId), purchaseId],
    queryFn: () => api<Purchase>(`/stores/${storeId}/purchases/${purchaseId}`),
  });
  const p = query.data;

  async function cancel(e: React.FormEvent) {
    e.preventDefault();
    if (!reason.trim()) return setError("Write why the purchase is being cancelled");
    setBusy(true);
    try {
      await api(`/stores/${storeId}/purchases/${purchaseId}/cancel`, { method: "POST", body: { reason: reason.trim() } });
      await Promise.all(
        [pkeys.purchases, pkeys.products, pkeys.suppliers, pkeys.reports].map((k) =>
          queryClient.invalidateQueries({ queryKey: k(storeId) }),
        ),
      );
      toast.success("Purchase cancelled. Items are out of stock again.");
      setCancelling(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={p ? `Purchase #${p.purchaseNo}` : "Purchase"}
      description={
        p
          ? [p.supplier?.name ?? "Cash purchase", dayLabel(p.billDate), p.supplierBillNo && `their bill ${p.supplierBillNo}`]
              .filter(Boolean)
              .join(" · ")
          : undefined
      }
      className="max-w-2xl"
    >
      {query.isPending && <p className="py-8 text-center text-sm text-muted">Loading…</p>}
      {query.isError && <FormError message={query.error.message} />}
      {p && (
        <div className="space-y-4">
          {p.status === "CANCELLED" && (
            <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
              Cancelled {p.cancelledAt && when(p.cancelledAt)}
              {p.cancelReason && `: ${p.cancelReason}`}
            </p>
          )}
          <div className="max-h-[45dvh] overflow-y-auto rounded-lg border border-line">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-background">
                <tr className="text-left text-xs text-subtle">
                  <th className="px-3 py-2 font-medium">Item</th>
                  <th className="px-3 py-2 text-right font-medium">Qty</th>
                  <th className="px-3 py-2 text-right font-medium">Cost</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {p.items.map((i) => (
                  <tr key={i.id}>
                    <td className="px-3 py-2">{i.name}</td>
                    <td className="tabular px-3 py-2 text-right">{qty(i.qty, i.unit)}</td>
                    <td className="tabular px-3 py-2 text-right text-muted">{inr(i.unitCost)}</td>
                    <td className="tabular px-3 py-2 text-right font-medium">{inr(i.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="ml-auto max-w-xs space-y-1 text-sm">
            <Row label="Items" value={inr(p.itemsTotal)} />
            {num(p.discount) > 0 && <Row label="Discount" value={`-${inr(p.discount)}`} />}
            {num(p.otherCharges) > 0 && <Row label="Freight / other" value={inr(p.otherCharges)} />}
            <Row label="Total" value={inr(p.total)} bold />
            <Row
              label={`Paid at entry${p.paymentMode ? ` (${PAYMENT_LABEL[p.paymentMode]})` : ""}`}
              value={inr(p.paidAmount)}
            />
          </dl>
          {p.note && <p className="text-sm text-muted">Note: {p.note}</p>}
          <p className="text-xs text-subtle">
            Entered {when(p.createdAt)}
            {p.user && ` by ${p.user.name}`}
          </p>

          {p.status === "COMPLETED" &&
            (cancelling ? (
              <form onSubmit={cancel} className="space-y-3">
                <Field
                  label="Why cancel this purchase?"
                  hint="The items come out of stock and the amount comes off the supplier's account. Payments already made stay as an advance."
                >
                  <Input autoFocus value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
                </Field>
                <FormError message={error} />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setCancelling(false)}>
                    Keep it
                  </Button>
                  <Button type="submit" disabled={busy} className="bg-danger hover:bg-danger/90">
                    {busy ? "Cancelling…" : "Cancel purchase"}
                  </Button>
                </div>
              </form>
            ) : (
              <Button
                variant="ghost"
                onClick={() => setCancelling(true)}
                className="text-danger hover:bg-danger-soft hover:text-danger"
              >
                <Ban /> Cancel purchase
              </Button>
            ))}
        </div>
      )}
    </Modal>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-3", bold && "border-t border-line pt-1 font-semibold")}>
      <dt className={bold ? "" : "text-muted"}>{label}</dt>
      <dd className="tabular">{value}</dd>
    </div>
  );
}
