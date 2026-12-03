"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Ban, Printer } from "lucide-react";
import { printReceipt, Receipt, usePrinter } from "@/components/app/receipt";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { FormError, Modal } from "@/components/ui/modal";
import { api } from "@/lib/api";
import { when } from "@/lib/format";
import { canManage, pkeys } from "@/lib/queries";
import type { Role } from "@/lib/session";
import type { Sale } from "@/lib/types";

/** Shows a saved bill as it prints, with Print again and (for managers) Cancel. */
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
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const sale = useQuery({
    queryKey: [...pkeys.sales(storeId), saleId],
    queryFn: () => api<Sale>(`/stores/${storeId}/sales/${saleId}`),
  });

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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: pkeys.sales(storeId) }),
        queryClient.invalidateQueries({ queryKey: pkeys.reports(storeId) }),
        queryClient.invalidateQueries({ queryKey: pkeys.products(storeId) }),
      ]);
      toast.success(`Bill #${updated.billNo} cancelled. Items are back in stock.`);
      setCancelling(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const s = sale.data;
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={s ? `Bill #${s.billNo}` : "Bill"}
      description={s ? `${when(s.createdAt)}${s.cashier ? ` · by ${s.cashier.name}` : ""}` : undefined}
      className="max-w-md"
    >
      {sale.isPending && <p className="py-8 text-center text-sm text-muted">Loading…</p>}
      {sale.isError && <FormError message={sale.error.message} />}
      {s && (
        <div className="space-y-4">
          {s.status === "CANCELLED" && (
            <p className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
              Cancelled {s.cancelledAt && when(s.cancelledAt)}
              {s.cancelledBy && ` by ${s.cancelledBy.name}`}
              {s.cancelReason && `: ${s.cancelReason}`}
            </p>
          )}
          <div className="max-h-[50dvh] overflow-y-auto rounded-lg border border-line bg-white p-3">
            <div className="mx-auto w-fit">
              <Receipt sale={s} paper={paper} />
            </div>
          </div>

          {cancelling ? (
            <form onSubmit={cancel} className="space-y-3">
              <Field label="Why cancel this bill?" hint="Items go back into stock. This can't be undone.">
                <Input autoFocus value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
              </Field>
              <FormError message={error} />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setCancelling(false)}>
                  Keep bill
                </Button>
                <Button type="submit" disabled={busy} className="bg-danger hover:bg-danger/90">
                  {busy ? "Cancelling…" : "Cancel bill"}
                </Button>
              </div>
            </form>
          ) : (
            <div className="flex justify-between gap-2">
              {canManage(role) && s.status === "COMPLETED" ? (
                <Button variant="ghost" onClick={() => setCancelling(true)} className="text-danger hover:bg-danger-soft hover:text-danger">
                  <Ban /> Cancel bill
                </Button>
              ) : (
                <span />
              )}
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
