"use client";

import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { DateRange, presets, type Range } from "@/components/app/date-range";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { FormError } from "@/components/ui/modal";
import { PAY_OPTIONS, Segmented } from "@/components/ui/segmented";
import { api } from "@/lib/api";
import { dayLabel, inr, PAYMENT_LABEL, plural, todayIST } from "@/lib/format";
import { canManage, pkeys, useActiveStore } from "@/lib/queries";
import type { ExpensePage, PayMode } from "@/lib/types";

export default function ExpensesPage() {
  const store = useActiveStore();
  const queryClient = useQueryClient();
  const [range, setRange] = useState<Range>(() => presets()[3].range);
  const manager = canManage(store?.role);

  const list = useQuery({
    queryKey: [...pkeys.expenses(store?.id ?? ""), range.from, range.to],
    queryFn: () => api<ExpensePage>(`/stores/${store!.id}/expenses?from=${range.from}&to=${range.to}&limit=500`),
    enabled: !!store,
    placeholderData: keepPreviousData,
  });
  const categories = useQuery({
    queryKey: [...pkeys.expenses(store?.id ?? ""), "categories"],
    queryFn: () => api<string[]>(`/stores/${store!.id}/expenses/categories`),
    enabled: !!store,
  });

  async function remove(id: string) {
    if (!store || !confirm("Delete this expense?")) return;
    try {
      await api(`/stores/${store.id}/expenses/${id}`, { method: "DELETE" });
      await refresh();
      toast.success("Expense deleted");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }
  const refresh = () =>
    Promise.all(
      [pkeys.expenses, pkeys.cashbook, pkeys.reports].map((k) => queryClient.invalidateQueries({ queryKey: k(store!.id) })),
    );

  if (!store) return null;
  const d = list.data;

  return (
    <>
      <PageHeader
        title="Expenses"
        description={
          manager
            ? "Rent, electricity, salaries, tea… Cash expenses come out of the cash book."
            : "Money you spent from the counter. You see what you entered."
        }
      />
      <div className="space-y-6 p-6 sm:p-8">
        <AddExpense storeId={store.id} categories={categories.data ?? []} onSaved={refresh} />

        <DateRange value={range} onChange={setRange} />

        <div className="grid gap-6 xl:grid-cols-[1fr_300px]">
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-line bg-background text-left text-xs text-subtle">
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5 font-medium">For</th>
                  <th className="px-4 py-2.5 font-medium">Paid by</th>
                  <th className="px-4 py-2.5 text-right font-medium">Amount</th>
                  {manager && <th className="w-10" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {list.isPending && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-muted">Loading…</td>
                  </tr>
                )}
                {list.isError && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-danger">{list.error.message}</td>
                  </tr>
                )}
                {d?.items.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-muted">No expenses in this period.</td>
                  </tr>
                )}
                {d?.items.map((e) => (
                  <tr key={e.id}>
                    <td className="tabular px-4 py-3 whitespace-nowrap text-muted">{dayLabel(e.date)}</td>
                    <td className="px-4 py-3">
                      <span className="font-medium">{e.category}</span>
                      {e.note && <span className="text-muted"> · {e.note}</span>}
                      {e.user && <div className="text-xs text-subtle">by {e.user.name}</div>}
                    </td>
                    <td className="px-4 py-3 text-muted">{PAYMENT_LABEL[e.paymentMode]}</td>
                    <td className="tabular px-4 py-3 text-right font-medium">{inr(e.amount)}</td>
                    {manager && (
                      <td className="px-2 py-2">
                        <button
                          type="button"
                          aria-label={`Delete ${e.category} expense`}
                          onClick={() => remove(e.id)}
                          className="grid size-8 place-items-center rounded-md text-subtle hover:bg-danger-soft hover:text-danger"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <section className="h-fit overflow-hidden rounded-xl border border-line">
            <div className="border-b border-line px-5 py-3">
              <div className="text-sm text-muted">Total spent</div>
              <div className="tabular text-2xl font-semibold tracking-tight">{d ? inr(d.amount) : "…"}</div>
              {d && <div className="text-xs text-subtle">{plural(d.total, "expense")}</div>}
            </div>
            <dl className="divide-y divide-line">
              {d?.byCategory.map((c) => (
                <div key={c.category} className="flex justify-between gap-3 px-5 py-2.5 text-sm">
                  <dt className="text-muted">{c.category}</dt>
                  <dd className="tabular font-medium">{inr(c.amount)}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </div>
    </>
  );
}

function AddExpense({
  storeId,
  categories,
  onSaved,
}: {
  storeId: string;
  categories: string[];
  onSaved: () => Promise<unknown>;
}) {
  const [date, setDate] = useState(todayIST());
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState(0);
  const [mode, setMode] = useState<PayMode>("CASH");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!category.trim()) return setError("What was it for? Pick or type a name.");
    if (amount <= 0) return setError("Enter the amount");
    setBusy(true);
    setError(undefined);
    try {
      await api(`/stores/${storeId}/expenses`, {
        method: "POST",
        body: { date, category: category.trim(), amount, paymentMode: mode, note: note.trim() || undefined },
      });
      toast.success(`${category.trim()} ${inr(amount)} saved`);
      setAmount(0);
      setNote("");
      await onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const input = "h-10";
  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-line p-4">
      <h2 className="font-semibold tracking-tight">Add an expense</h2>
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1.5">
          <span className="block text-sm font-medium">Date</span>
          <Input type="date" value={date} max={todayIST()} onChange={(e) => e.target.value && setDate(e.target.value)} className={`${input} w-40`} />
        </label>
        <label className="space-y-1.5">
          <span className="block text-sm font-medium">For</span>
          <Input
            list="kp-expense-cats"
            value={category}
            maxLength={40}
            placeholder="Rent, Electricity…"
            onChange={(e) => setCategory(e.target.value)}
            className={`${input} w-48`}
          />
          <datalist id="kp-expense-cats">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label className="space-y-1.5">
          <span className="block text-sm font-medium">Amount</span>
          <MoneyInput value={amount} onChange={setAmount} className={`${input} w-28`} />
        </label>
        <div className="space-y-1.5">
          <span className="block text-sm font-medium">Paid by</span>
          <Segmented label="Paid by" value={mode} onChange={setMode} options={PAY_OPTIONS} />
        </div>
        <label className="min-w-48 flex-1 space-y-1.5">
          <span className="block text-sm font-medium">Note</span>
          <Input value={note} maxLength={200} placeholder="Optional" onChange={(e) => setNote(e.target.value)} className={input} />
        </label>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </div>
      <FormError message={error} />
    </form>
  );
}
