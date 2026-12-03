"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Banknote, PackagePlus, Pencil, Plus } from "lucide-react";
import { Balance, LedgerTable, type LedgerRow } from "@/components/app/ledger";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { FormError, Modal } from "@/components/ui/modal";
import { PAY_OPTIONS, Segmented } from "@/components/ui/segmented";
import { api } from "@/lib/api";
import { inr, inrWhole, PAYMENT_LABEL, plural } from "@/lib/format";
import { canManage, pkeys, useActiveStore } from "@/lib/queries";
import type { PayMode, Supplier, SupplierLedgerEntry, SupplierPage } from "@/lib/types";

export default function SuppliersPage() {
  const store = useActiveStore();
  const [editing, setEditing] = useState<Supplier | "new" | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const allowed = canManage(store?.role);

  const list = useQuery({
    queryKey: [...pkeys.suppliers(store?.id ?? ""), "list"],
    queryFn: () => api<SupplierPage>(`/stores/${store!.id}/suppliers?limit=500`),
    enabled: !!store && allowed,
  });

  if (!store) return null;
  if (!allowed) {
    return (
      <>
        <PageHeader title="Suppliers" />
        <p className="p-8 text-sm text-muted">Only owners and managers can see suppliers.</p>
      </>
    );
  }
  const out = list.data?.outstanding;

  return (
    <>
      <PageHeader
        title="Suppliers"
        description="Who you buy from and what you owe them."
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus /> Add supplier
          </Button>
        }
      />
      <div className="space-y-4 p-6 sm:p-8">
        {out && (
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl border border-line bg-background px-5 py-4">
            <span className="text-sm text-muted">You owe suppliers</span>
            <span className="tabular text-2xl font-semibold tracking-tight">{inrWhole(out.amount)}</span>
            <span className="text-sm text-muted">to {plural(out.suppliers, "supplier")}</span>
          </div>
        )}
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-line bg-background text-left text-xs text-subtle">
                <th className="px-4 py-2.5 font-medium">Name</th>
                <th className="px-4 py-2.5 font-medium">Phone</th>
                <th className="px-4 py-2.5 font-medium">GSTIN</th>
                <th className="px-4 py-2.5 text-right font-medium">You owe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.isPending && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-muted">Loading…</td>
                </tr>
              )}
              {list.data?.items.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-10 text-center text-muted">
                    No suppliers yet. Add the distributors and wholesalers you buy from.
                  </td>
                </tr>
              )}
              {list.data?.items.map((s) => (
                <tr
                  key={s.id}
                  tabIndex={0}
                  onClick={() => setOpen(s.id)}
                  onKeyDown={(e) => e.key === "Enter" && setOpen(s.id)}
                  className="cursor-pointer outline-none hover:bg-background focus-visible:bg-brand-soft"
                >
                  <td className="px-4 py-3 font-medium">{s.name}</td>
                  <td className="tabular px-4 py-3 text-muted">{s.phone ?? "—"}</td>
                  <td className="tabular px-4 py-3 text-muted">{s.gstin ?? "—"}</td>
                  <td className="px-4 py-3 text-right">
                    <Balance value={s.balance} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <SupplierForm storeId={store.id} supplier={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      )}
      {open && (
        <SupplierDialog
          storeId={store.id}
          supplierId={open}
          onEdit={(s) => {
            setOpen(null);
            setEditing(s);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

const supplierSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(80),
  phone: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{10,12}$/.test(v), "Enter 10 to 12 digits"),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => v === "" || /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(v), "Not a valid 15-character GSTIN"),
  address: z.string().trim().max(200),
  openingBalance: z
    .string()
    .trim()
    .refine((v) => v === "" || /^-?\d+(\.\d{1,2})?$/.test(v), "Enter an amount like 5000"),
});
type SupplierValues = z.infer<typeof supplierSchema>;

function SupplierForm({ storeId, supplier, onClose }: { storeId: string; supplier: Supplier | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string>();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SupplierValues>({
    resolver: zodResolver(supplierSchema),
    defaultValues: {
      name: supplier?.name ?? "",
      phone: supplier?.phone ?? "",
      gstin: supplier?.gstin ?? "",
      address: supplier?.address ?? "",
      openingBalance: "",
    },
  });

  async function onSubmit(v: SupplierValues) {
    setError(undefined);
    const body: Record<string, unknown> = {
      name: v.name,
      phone: v.phone || null,
      gstin: v.gstin || null,
      address: v.address || null,
    };
    if (!supplier && v.openingBalance) body.openingBalance = Number(v.openingBalance);
    try {
      await api(supplier ? `/stores/${storeId}/suppliers/${supplier.id}` : `/stores/${storeId}/suppliers`, {
        method: supplier ? "PATCH" : "POST",
        body,
      });
      await queryClient.invalidateQueries({ queryKey: pkeys.suppliers(storeId) });
      toast.success(supplier ? "Supplier saved" : `Added ${v.name}`);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={supplier ? "Edit supplier" : "Add supplier"}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Field label="Name" error={errors.name?.message}>
          <Input autoFocus {...register("name")} />
        </Field>
        <Field label="Phone" optional error={errors.phone?.message}>
          <Input inputMode="numeric" maxLength={12} {...register("phone")} />
        </Field>
        <Field label="GSTIN" optional error={errors.gstin?.message}>
          <Input maxLength={15} className="uppercase" {...register("gstin")} />
        </Field>
        <Field label="Address" optional error={errors.address?.message}>
          <Input {...register("address")} />
        </Field>
        {!supplier && (
          <Field
            label="You already owe them (₹)"
            optional
            error={errors.openingBalance?.message}
            hint="From your old books. Use a minus sign if you paid in advance."
          >
            <Input inputMode="decimal" {...register("openingBalance")} />
          </Field>
        )}
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

const LEDGER_LABEL: Record<SupplierLedgerEntry["type"], string> = {
  OPENING: "Opening balance",
  PURCHASE: "Purchase",
  PURCHASE_CANCELLED: "Purchase cancelled",
  PAYMENT: "Paid",
  ADJUSTMENT: "Correction",
};

function SupplierDialog({
  storeId,
  supplierId,
  onEdit,
  onClose,
}: {
  storeId: string;
  supplierId: string;
  onEdit: (s: Supplier) => void;
  onClose: () => void;
}) {
  const [paying, setPaying] = useState(false);
  const ledger = useQuery({
    queryKey: [...pkeys.suppliers(storeId), supplierId, "ledger"],
    queryFn: () =>
      api<{ supplier: Supplier; entries: SupplierLedgerEntry[] }>(`/stores/${storeId}/suppliers/${supplierId}/ledger`),
  });
  const s = ledger.data?.supplier;
  const rows: LedgerRow[] | undefined = ledger.data?.entries.map((e) => ({
    id: e.id,
    at: e.createdAt,
    amount: e.amount,
    balanceAfter: e.balanceAfter,
    title: (
      <>
        {LEDGER_LABEL[e.type]}
        {e.purchase && (
          <span className="text-muted">
            {" "}
            · #{e.purchase.purchaseNo}
            {e.purchase.supplierBillNo && ` (their bill ${e.purchase.supplierBillNo})`}
          </span>
        )}
        {e.paymentMode && <span className="text-muted"> · {PAYMENT_LABEL[e.paymentMode]}</span>}
      </>
    ),
    sub: [e.note, e.user && `by ${e.user.name}`].filter(Boolean).join(" · ") || undefined,
  }));

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={s?.name ?? "Supplier"}
      description={s ? [s.phone, s.gstin && `GSTIN ${s.gstin}`].filter(Boolean).join(" · ") || undefined : undefined}
      className="max-w-2xl"
    >
      {ledger.isPending && <p className="py-8 text-center text-sm text-muted">Loading…</p>}
      {ledger.isError && <FormError message={ledger.error.message} />}
      {s && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-background px-4 py-3">
            <div>
              <div className="text-xs text-subtle">You owe</div>
              <Balance value={s.balance} className="text-2xl font-semibold" />
            </div>
            {!paying && (
              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" size="sm" onClick={() => onEdit(s)}>
                  <Pencil /> Edit
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <Link href={`/dashboard/purchases/new?supplier=${s.id}`}>
                    <PackagePlus /> New purchase
                  </Link>
                </Button>
                <Button size="sm" onClick={() => setPaying(true)}>
                  <Banknote /> Pay
                </Button>
              </div>
            )}
          </div>
          {paying && <PayForm storeId={storeId} supplier={s} onDone={() => setPaying(false)} />}
          <LedgerTable rows={rows} loading={ledger.isPending} addLabel="Bought" lessLabel="Paid / less" />
        </div>
      )}
    </Modal>
  );
}

function PayForm({ storeId, supplier, onDone }: { storeId: string; supplier: Supplier; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState(Math.max(Number(supplier.balance), 0));
  const [mode, setMode] = useState<PayMode>("CASH");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (amount <= 0) return setError("Enter an amount");
    setBusy(true);
    try {
      await api(`/stores/${storeId}/suppliers/${supplier.id}/payments`, {
        method: "POST",
        body: { amount, mode, note: note.trim() || undefined },
      });
      toast.success(`${inr(amount)} paid to ${supplier.name}`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: pkeys.suppliers(storeId) }),
        queryClient.invalidateQueries({ queryKey: pkeys.cashbook(storeId) }),
      ]);
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-line p-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1.5">
          <span className="block text-sm font-medium">Amount paid</span>
          <MoneyInput autoFocus value={amount} onChange={setAmount} className="h-10 w-32 text-base" />
        </label>
        <Segmented label="Paid by" value={mode} onChange={setMode} options={PAY_OPTIONS} />
      </div>
      <Input
        aria-label="Note"
        placeholder="Note (optional), e.g. cheque no."
        value={note}
        maxLength={200}
        onChange={(e) => setNote(e.target.value)}
      />
      <FormError message={error} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save payment"}
        </Button>
      </div>
    </form>
  );
}
