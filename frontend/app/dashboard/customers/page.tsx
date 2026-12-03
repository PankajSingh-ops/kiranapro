"use client";

import { useEffect, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { HandCoins, Pencil, Plus, Search, SlidersHorizontal } from "lucide-react";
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
import type { Customer, CustomerLedgerEntry, CustomerPage, PayMode } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function CustomersPage() {
  const store = useActiveStore();
  const [term, setTerm] = useState("");
  const [q, setQ] = useState("");
  const [owing, setOwing] = useState(false);
  const [editing, setEditing] = useState<Customer | "new" | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQ(term.trim()), 200);
    return () => clearTimeout(t);
  }, [term]);

  const params = new URLSearchParams({ limit: "200", sort: owing ? "balance" : "name" });
  if (q) params.set("q", q);
  if (owing) params.set("owing", "true");
  const list = useQuery({
    queryKey: [...pkeys.customers(store?.id ?? ""), "list", params.toString()],
    queryFn: () => api<CustomerPage>(`/stores/${store!.id}/customers?${params}`),
    enabled: !!store,
    placeholderData: keepPreviousData,
  });

  if (!store) return null;
  const out = list.data?.outstanding;

  return (
    <>
      <PageHeader
        title="Customers"
        description="Your udhaar khata. Open a customer to see every bill and payment."
        actions={
          <Button onClick={() => setEditing("new")}>
            <Plus /> Add customer
          </Button>
        }
      />
      <div className="space-y-4 p-6 sm:p-8">
        {out && (
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl border border-line bg-haldi-soft/40 px-5 py-4">
            <span className="text-sm text-muted">Total udhaar to collect</span>
            <span className="tabular text-2xl font-semibold tracking-tight">{inrWhole(out.amount)}</span>
            <span className="text-sm text-muted">from {plural(out.customers, "customer")}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-subtle" />
            <Input
              aria-label="Search customers"
              placeholder="Name or mobile"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              className="h-9 pl-8"
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-muted">
            <input type="checkbox" checked={owing} onChange={(e) => setOwing(e.target.checked)} />
            Only those who owe money
          </label>
        </div>

        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-line bg-background text-left text-xs text-subtle">
                <th className="px-4 py-2.5 font-medium">Name</th>
                <th className="px-4 py-2.5 font-medium">Mobile</th>
                <th className="px-4 py-2.5 text-right font-medium">Udhaar limit</th>
                <th className="px-4 py-2.5 text-right font-medium">Owes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {list.isPending && <Msg>Loading…</Msg>}
              {list.isError && <Msg danger>{list.error.message}</Msg>}
              {list.data?.items.length === 0 && (
                <Msg>{q || owing ? "No customer matches." : "No customers yet. Add one here or from the billing screen."}</Msg>
              )}
              {list.data?.items.map((c) => (
                <tr
                  key={c.id}
                  tabIndex={0}
                  onClick={() => setOpen(c.id)}
                  onKeyDown={(e) => e.key === "Enter" && setOpen(c.id)}
                  className="cursor-pointer outline-none hover:bg-background focus-visible:bg-brand-soft"
                >
                  <td className="px-4 py-3 font-medium">{c.name}</td>
                  <td className="tabular px-4 py-3 text-muted">{c.phone ?? "—"}</td>
                  <td className="tabular px-4 py-3 text-right text-muted">{c.creditLimit ? inr(c.creditLimit) : "—"}</td>
                  <td className="px-4 py-3 text-right">
                    <Balance value={c.balance} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <CustomerForm
          storeId={store.id}
          manager={canManage(store.role)}
          customer={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {open && (
        <CustomerDialog
          storeId={store.id}
          customerId={open}
          manager={canManage(store.role)}
          onEdit={(c) => {
            setOpen(null);
            setEditing(c);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

function Msg({ children, danger }: { children: React.ReactNode; danger?: boolean }) {
  return (
    <tr>
      <td colSpan={4} className={cn("px-4 py-10 text-center", danger ? "text-danger" : "text-muted")}>
        {children}
      </td>
    </tr>
  );
}

// -------------------------------------------------------------- add / edit

const optionalMoney = z
  .string()
  .trim()
  .refine((v) => v === "" || /^-?\d+(\.\d{1,2})?$/.test(v), "Enter an amount like 500 or 120.50");

const customerSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(80),
  phone: z
    .string()
    .trim()
    .refine((v) => v === "" || /^[6-9]\d{9}$/.test(v), "Enter a 10-digit mobile number"),
  address: z.string().trim().max(200),
  note: z.string().trim().max(200),
  creditLimit: optionalMoney.refine((v) => !v.startsWith("-"), "Can't be negative"),
  openingBalance: optionalMoney,
});
type CustomerValues = z.infer<typeof customerSchema>;

function CustomerForm({
  storeId,
  manager,
  customer,
  onClose,
}: {
  storeId: string;
  manager: boolean;
  customer: Customer | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string>();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CustomerValues>({
    resolver: zodResolver(customerSchema),
    defaultValues: {
      name: customer?.name ?? "",
      phone: customer?.phone ?? "",
      address: customer?.address ?? "",
      note: customer?.note ?? "",
      creditLimit: customer?.creditLimit ? String(Number(customer.creditLimit)) : "",
      openingBalance: "",
    },
  });

  async function onSubmit(v: CustomerValues) {
    setError(undefined);
    const body: Record<string, unknown> = {
      name: v.name,
      phone: v.phone || null,
      address: v.address || null,
      note: v.note || null,
    };
    if (manager) body.creditLimit = v.creditLimit ? Number(v.creditLimit) : null;
    if (!customer && manager && v.openingBalance) body.openingBalance = Number(v.openingBalance);
    try {
      await api(customer ? `/stores/${storeId}/customers/${customer.id}` : `/stores/${storeId}/customers`, {
        method: customer ? "PATCH" : "POST",
        body,
      });
      await queryClient.invalidateQueries({ queryKey: pkeys.customers(storeId) });
      toast.success(customer ? "Customer saved" : `Added ${v.name}`);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={customer ? "Edit customer" : "Add customer"}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Field label="Name" error={errors.name?.message}>
          <Input autoFocus {...register("name")} />
        </Field>
        <Field label="Mobile number" optional error={errors.phone?.message} hint="Used to find them at the counter">
          <Input inputMode="numeric" maxLength={10} {...register("phone")} />
        </Field>
        <Field label="Address" optional error={errors.address?.message}>
          <Input {...register("address")} />
        </Field>
        {manager && (
          <Field
            label="Udhaar limit (₹)"
            optional
            error={errors.creditLimit?.message}
            hint="Bills that would take them over this are refused. Leave empty for no limit."
          >
            <Input inputMode="decimal" {...register("creditLimit")} />
          </Field>
        )}
        {manager && !customer && (
          <Field
            label="Already owes (₹)"
            optional
            error={errors.openingBalance?.message}
            hint="Udhaar from your old notebook. Use a minus sign for an advance."
          >
            <Input inputMode="decimal" {...register("openingBalance")} />
          </Field>
        )}
        <Field label="Note" optional error={errors.note?.message}>
          <Input {...register("note")} />
        </Field>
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

// ------------------------------------------------------------ khata dialog

const LEDGER_LABEL: Record<CustomerLedgerEntry["type"], string> = {
  OPENING: "Opening balance",
  SALE: "Bill on udhaar",
  SALE_CANCELLED: "Bill cancelled",
  PAYMENT: "Payment received",
  RETURN: "Items returned",
  ADJUSTMENT: "Correction",
};

function CustomerDialog({
  storeId,
  customerId,
  manager,
  onEdit,
  onClose,
}: {
  storeId: string;
  customerId: string;
  manager: boolean;
  onEdit: (c: Customer) => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<"view" | "pay" | "adjust">("view");
  const ledger = useQuery({
    queryKey: [...pkeys.customers(storeId), customerId, "ledger"],
    queryFn: () =>
      api<{ customer: Customer; entries: CustomerLedgerEntry[] }>(`/stores/${storeId}/customers/${customerId}/ledger`),
  });
  const c = ledger.data?.customer;

  const rows: LedgerRow[] | undefined = ledger.data?.entries.map((e) => ({
    id: e.id,
    at: e.createdAt,
    amount: e.amount,
    balanceAfter: e.balanceAfter,
    title: (
      <>
        {LEDGER_LABEL[e.type]}
        {e.sale && e.type !== "RETURN" && <span className="text-muted"> · Bill #{e.sale.billNo}</span>}
        {e.saleReturn && <span className="text-muted"> · Return #{e.saleReturn.returnNo}</span>}
        {e.paymentMode && e.type === "PAYMENT" && <span className="text-muted"> · {PAYMENT_LABEL[e.paymentMode]}</span>}
      </>
    ),
    sub: [e.note, e.user && `by ${e.user.name}`].filter(Boolean).join(" · ") || undefined,
  }));

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={c?.name ?? "Customer"}
      description={c ? [c.phone, c.address].filter(Boolean).join(" · ") || "No mobile number" : undefined}
      className="max-w-2xl"
    >
      {c && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-background px-4 py-3">
            <div>
              <div className="text-xs text-subtle">Owes</div>
              <Balance value={c.balance} className="text-2xl font-semibold" />
              {c.creditLimit && <div className="tabular text-xs text-subtle">Limit {inr(c.creditLimit)}</div>}
            </div>
            {mode === "view" && (
              <div className="flex flex-wrap gap-2">
                {manager && (
                  <>
                    <Button variant="ghost" size="sm" onClick={() => onEdit(c)}>
                      <Pencil /> Edit
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setMode("adjust")}>
                      <SlidersHorizontal /> Correct
                    </Button>
                  </>
                )}
                <Button size="sm" onClick={() => setMode("pay")}>
                  <HandCoins /> Receive payment
                </Button>
              </div>
            )}
          </div>

          {mode !== "view" && (
            <MoneyForm
              key={mode}
              kind={mode}
              storeId={storeId}
              customer={c}
              onDone={() => setMode("view")}
            />
          )}

          <LedgerTable
            rows={rows}
            loading={ledger.isPending}
            error={ledger.error?.message}
            addLabel="Udhaar"
            lessLabel="Paid / less"
          />
        </div>
      )}
      {ledger.isPending && <p className="py-8 text-center text-sm text-muted">Loading…</p>}
      {ledger.isError && <FormError message={ledger.error.message} />}
    </Modal>
  );
}

/** Receive a payment, or (managers) correct the balance by hand. */
function MoneyForm({
  kind,
  storeId,
  customer,
  onDone,
}: {
  kind: "pay" | "adjust";
  storeId: string;
  customer: Customer;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const owes = Math.max(Number(customer.balance), 0);
  const [amount, setAmount] = useState(kind === "pay" ? owes : 0);
  const [direction, setDirection] = useState<"less" | "more">("less");
  const [mode, setMode] = useState<PayMode>("CASH");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (amount <= 0) return setError("Enter an amount");
    if (kind === "adjust" && !note.trim()) return setError("Write why the balance is being corrected");
    setBusy(true);
    setError(undefined);
    try {
      if (kind === "pay") {
        await api(`/stores/${storeId}/customers/${customer.id}/payments`, {
          method: "POST",
          body: { amount, mode, note: note.trim() || undefined },
        });
        toast.success(`${inr(amount)} received from ${customer.name}`);
      } else {
        await api(`/stores/${storeId}/customers/${customer.id}/adjustments`, {
          method: "POST",
          body: { amount: direction === "less" ? -amount : amount, note: note.trim() },
        });
        toast.success("Balance corrected");
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: pkeys.customers(storeId) }),
        queryClient.invalidateQueries({ queryKey: pkeys.cashbook(storeId) }),
        queryClient.invalidateQueries({ queryKey: pkeys.reports(storeId) }),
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
          <span className="block text-sm font-medium">{kind === "pay" ? "Amount received" : "Amount"}</span>
          <MoneyInput autoFocus value={amount} onChange={setAmount} className="h-10 w-32 text-base" />
        </label>
        {kind === "pay" ? (
          <Segmented label="Received by" value={mode} onChange={setMode} options={PAY_OPTIONS} />
        ) : (
          <Segmented
            label="Correction"
            value={direction}
            onChange={setDirection}
            options={[
              { value: "less", label: "Owes less" },
              { value: "more", label: "Owes more" },
            ]}
          />
        )}
      </div>
      <Input
        aria-label="Note"
        placeholder={kind === "pay" ? "Note (optional)" : "Why? e.g. Written off, old mistake"}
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
          {busy ? "Saving…" : kind === "pay" ? "Save payment" : "Save correction"}
        </Button>
      </div>
    </form>
  );
}
