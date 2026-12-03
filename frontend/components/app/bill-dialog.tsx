"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, Printer, Undo2 } from "lucide-react";
import { printReceipt, Receipt, usePrinter } from "@/components/app/receipt";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { FormError, Modal } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/segmented";
import { api } from "@/lib/api";
import { inr, isLoose, num, PAYMENT_LABEL, paidBy, qty, UNIT_LABEL, when } from "@/lib/format";
import { canManage, pkeys } from "@/lib/queries";
import type { Role } from "@/lib/session";
import type { PaymentMode, Sale } from "@/lib/types";

/**
 * Shows a saved bill as it prints, with Print again and (for managers)
 * Return items and Cancel.
 */
export function BillDialog({
  storeId,
  saleId,
  role,
  onClose,
}: {
  storeId: string;
  saleId: string;
  role: Role;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const paper = usePrinter((s) => s.paper);
  const [mode, setMode] = useState<"view" | "cancel" | "return">("view");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const sale = useQuery({
    queryKey: [...pkeys.sales(storeId), saleId],
    queryFn: () => api<Sale>(`/stores/${storeId}/sales/${saleId}`),
  });

  async function refreshAll() {
    await Promise.all(
      [pkeys.sales, pkeys.reports, pkeys.products, pkeys.customers, pkeys.returns, pkeys.cashbook].map((k) =>
        queryClient.invalidateQueries({ queryKey: k(storeId) }),
      ),
    );
  }

  async function cancel(e: React.FormEvent) {
    e.preventDefault();
    if (!reason.trim()) return setError("Write why the bill is being cancelled");
    setBusy(true);
    try {
      const updated = await api<Sale>(`/stores/${storeId}/sales/${saleId}/cancel`, {
        method: "POST",
        body: { reason: reason.trim() },
      });
      queryClient.setQueryData([...pkeys.sales(storeId), saleId], updated);
      await refreshAll();
      toast.success(
        `Bill #${updated.billNo} cancelled. Items are back in stock${num(updated.creditAmount) > 0 ? " and the udhaar is reversed" : ""}.`,
      );
      setMode("view");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const s = sale.data;
  const manager = canManage(role);
  const hasReturns = (s?.returns.length ?? 0) > 0;
  const fullyReturned = s?.items.every((i) => leftToReturn(i) <= 0);

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={s ? (mode === "return" ? `Return items · Bill #${s.billNo}` : `Bill #${s.billNo}`) : "Bill"}
      description={s ? `${when(s.createdAt)}${s.cashier ? ` · by ${s.cashier.name}` : ""}` : undefined}
      className={mode === "return" ? "max-w-xl" : "max-w-md"}
    >
      {sale.isPending && <p className="py-8 text-center text-sm text-muted">Loading…</p>}
      {sale.isError && <FormError message={sale.error.message} />}
      {s && mode === "return" && (
        <ReturnForm
          storeId={storeId}
          sale={s}
          onCancel={() => setMode("view")}
          onDone={async () => {
            await refreshAll();
            setMode("view");
          }}
        />
      )}
      {s && mode !== "return" && (
        <div className="space-y-4">
          {s.status === "CANCELLED" && (
            <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
              Cancelled {s.cancelledAt && when(s.cancelledAt)}
              {s.cancelledBy && ` by ${s.cancelledBy.name}`}
              {s.cancelReason && `: ${s.cancelReason}`}
            </p>
          )}
          {(s.customer || s.payments.length > 1) && (
            <div className="space-y-0.5 rounded-lg border border-line bg-background px-3 py-2 text-sm">
              {s.customer && (
                <p>
                  <span className="text-muted">Customer:</span> {s.customer.name}
                  {s.customer.phone && <span className="text-muted"> · {s.customer.phone}</span>}
                </p>
              )}
              <p>
                <span className="text-muted">Paid:</span> {paidBy(s.payments, s.paymentMode)}
              </p>
            </div>
          )}
          {hasReturns && (
            <div className="rounded-lg border border-line bg-haldi-soft/60 px-3 py-2 text-sm">
              {s.returns.map((r) => (
                <p key={r.id}>
                  Return #{r.returnNo} · {when(r.createdAt)} · {inr(r.total)}{" "}
                  {r.refundMode === "CREDIT" ? "taken off udhaar" : `refunded by ${PAYMENT_LABEL[r.refundMode]}`}
                </p>
              ))}
            </div>
          )}
          <div className="max-h-[50dvh] overflow-y-auto rounded-lg border border-line bg-white p-3">
            <div className="mx-auto w-fit">
              <Receipt sale={s} paper={paper} />
            </div>
          </div>

          {mode === "cancel" ? (
            <form onSubmit={cancel} className="space-y-3">
              <Field
                label="Why cancel this bill?"
                hint={`Items go back into stock${num(s.creditAmount) > 0 ? ` and ${inr(s.creditAmount)} comes off ${s.customer?.name ?? "the customer"}'s udhaar` : ""}. This can't be undone.`}
              >
                <Input autoFocus value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
              </Field>
              <FormError message={error} />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setMode("view")}>
                  Keep bill
                </Button>
                <Button type="submit" disabled={busy} className="bg-danger hover:bg-danger/90">
                  {busy ? "Cancelling…" : "Cancel bill"}
                </Button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap justify-between gap-2">
              <div className="flex gap-1">
                {manager && s.status === "COMPLETED" && !fullyReturned && (
                  <Button variant="ghost" onClick={() => setMode("return")}>
                    <Undo2 /> Return items
                  </Button>
                )}
                {manager && s.status === "COMPLETED" && !hasReturns && (
                  <Button
                    variant="ghost"
                    onClick={() => setMode("cancel")}
                    className="text-danger hover:bg-danger-soft hover:text-danger"
                  >
                    <Ban /> Cancel bill
                  </Button>
                )}
              </div>
              <Button onClick={() => printReceipt(s)}>
                <Printer /> Print again
              </Button>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

const leftToReturn = (i: Sale["items"][number]) =>
  num(i.qty) - i.returnItems.reduce((sum, r) => sum + num(r.qty), 0);

/** Pick what comes back. The refund is each line's share of what was paid. */
function ReturnForm({
  storeId,
  sale,
  onCancel,
  onDone,
}: {
  storeId: string;
  sale: Sale;
  onCancel: () => void;
  onDone: () => Promise<void>;
}) {
  const items = sale.items.filter((i) => leftToReturn(i) > 0);
  const [qtys, setQtys] = useState<Record<string, string>>({});
  const [damaged, setDamaged] = useState<Record<string, boolean>>({});
  const hadCredit = num(sale.creditAmount) > 0 && !!sale.customer;
  const [refundMode, setRefundMode] = useState<PaymentMode>(
    hadCredit ? "CREDIT" : sale.paymentMode === "CREDIT" ? "CASH" : sale.paymentMode,
  );
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const picked = items
    .map((i) => ({ item: i, qty: Number(qtys[i.id] || 0) }))
    .filter((p) => p.qty > 0);
  const estimate = picked.reduce((sum, p) => sum + (num(p.item.lineTotal) * p.qty) / num(p.item.qty), 0);
  const tooMany = picked.find((p) => p.qty > leftToReturn(p.item) + 1e-9);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!picked.length) return setError("Type how many of each item came back");
    if (tooMany) return setError(`${tooMany.item.name}: only ${leftToReturn(tooMany.item)} left to return`);
    setBusy(true);
    setError(undefined);
    try {
      const ret = await api<{ returnNo: number; total: string }>(`/stores/${storeId}/sales/${sale.id}/returns`, {
        method: "POST",
        body: {
          items: picked.map((p) => ({ saleItemId: p.item.id, qty: p.qty, restock: !damaged[p.item.id] })),
          refundMode,
          reason: reason.trim() || undefined,
        },
      });
      toast.success(
        `Return #${ret.returnNo} saved · ${inr(ret.total)} ${refundMode === "CREDIT" ? "taken off udhaar" : `to give back by ${PAYMENT_LABEL[refundMode]}`}`,
      );
      await onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="overflow-hidden rounded-lg border border-line">
        <table className="w-full text-sm">
          <thead className="bg-background">
            <tr className="text-left text-xs text-subtle">
              <th className="px-3 py-2 font-medium">Item</th>
              <th className="w-28 px-3 py-2 font-medium">Returned</th>
              <th className="px-3 py-2 font-medium">Damaged?</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {items.map((i) => {
              const left = leftToReturn(i);
              const loose = isLoose(i.unit);
              return (
                <tr key={i.id}>
                  <td className="px-3 py-2">
                    <div className="font-medium">{i.name}</div>
                    <div className="tabular text-xs text-subtle">
                      Bought {qty(i.qty, i.unit)} for {inr(i.lineTotal)}
                      {left < num(i.qty) && ` · ${qty(left, i.unit)} left`}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-1">
                      <input
                        aria-label={`Quantity of ${i.name} returned`}
                        inputMode="decimal"
                        placeholder="0"
                        value={qtys[i.id] ?? ""}
                        onChange={(e) =>
                          setQtys((q) => ({ ...q, [i.id]: e.target.value.replace(loose ? /[^\d.]/g : /\D/g, "") }))
                        }
                        className="tabular h-8 w-16 rounded-md border border-line-strong bg-surface text-center outline-none focus:border-brand"
                      />
                      <button
                        type="button"
                        className="text-xs text-brand hover:underline"
                        onClick={() => setQtys((q) => ({ ...q, [i.id]: String(left) }))}
                      >
                        all
                      </button>
                      {loose && <span className="text-xs text-subtle">{UNIT_LABEL[i.unit]}</span>}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <label className="flex items-center gap-1.5 text-xs text-muted">
                      <input
                        type="checkbox"
                        checked={!!damaged[i.id]}
                        onChange={(e) => setDamaged((d) => ({ ...d, [i.id]: e.target.checked }))}
                      />
                      Don&apos;t put back in stock
                    </label>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="space-y-1.5">
        <span className="text-sm font-medium">Give the money back as</span>
        <Segmented
          label="Refund as"
          value={refundMode}
          onChange={setRefundMode}
          className="flex w-full"
          options={[
            { value: "CASH", label: "Cash" },
            { value: "UPI", label: "UPI" },
            { value: "CARD", label: "Card" },
            ...(sale.customer ? [{ value: "CREDIT" as const, label: "Less udhaar" }] : []),
          ]}
        />
      </div>
      <Field label="Reason" optional>
        <Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Packet torn" />
      </Field>

      <div className="flex items-baseline justify-between border-t border-line pt-3">
        <span className="text-sm text-muted">Refund (about, rounded to the rupee)</span>
        <span className="tabular text-xl font-semibold">{inr(Math.round(estimate))}</span>
      </div>
      <FormError message={error} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Back
        </Button>
        <Button type="submit" disabled={busy || !picked.length}>
          {busy ? "Saving…" : "Save return"}
        </Button>
      </div>
    </form>
  );
}
