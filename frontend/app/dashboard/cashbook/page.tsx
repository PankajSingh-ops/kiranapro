"use client";

import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { FormError } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/segmented";
import { api } from "@/lib/api";
import { addDays, dayLabel, inr, num, todayIST, when } from "@/lib/format";
import { canManage, pkeys, useActiveStore } from "@/lib/queries";
import type { CashBook, CashKind } from "@/lib/types";
import { cn } from "@/lib/utils";

const KIND_LABEL: Record<CashKind, string> = {
  SALE: "Cash sales",
  SALE_CANCELLED: "Cancelled bills",
  UDHAAR_RECEIVED: "Udhaar collected",
  SUPPLIER_PAID: "Paid to suppliers",
  PURCHASE: "Cash purchases",
  RETURN: "Refunds",
  EXPENSE: "Expenses",
  CASH_IN: "Cash added",
  CASH_OUT: "Cash taken out",
};

export default function CashBookPage() {
  const store = useActiveStore();
  const queryClient = useQueryClient();
  const [day, setDay] = useState(todayIST());
  const allowed = canManage(store?.role);
  const today = todayIST();

  const book = useQuery({
    queryKey: [...pkeys.cashbook(store?.id ?? ""), day],
    queryFn: () => api<CashBook>(`/stores/${store!.id}/cashbook?date=${day}`),
    enabled: !!store && allowed,
    placeholderData: keepPreviousData,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: pkeys.cashbook(store!.id) });

  async function removeEntry(id: string) {
    if (!confirm("Delete this entry?")) return;
    try {
      await api(`/stores/${store!.id}/cashbook/entries/${id}`, { method: "DELETE" });
      await refresh();
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  if (!store) return null;
  if (!allowed) {
    return (
      <>
        <PageHeader title="Cash book" />
        <p className="p-8 text-sm text-muted">Only owners and managers can see the cash book.</p>
      </>
    );
  }
  const b = book.data;
  const showDay = b?.date === day ? b : undefined;

  return (
    <>
      <PageHeader
        title="Cash book"
        description="Cash in the drawer, day by day. Count the drawer at closing; the count is tomorrow's opening cash."
        actions={
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" aria-label="Previous day" onClick={() => setDay((d) => addDays(d, -1))}>
              <ChevronLeft />
            </Button>
            <Input
              type="date"
              aria-label="Day"
              value={day}
              max={today}
              onChange={(e) => e.target.value && setDay(e.target.value)}
              className="h-8 w-40"
            />
            <Button
              variant="outline"
              size="sm"
              aria-label="Next day"
              disabled={day >= today}
              onClick={() => setDay((d) => addDays(d, 1))}
            >
              <ChevronRight />
            </Button>
          </div>
        }
      />
      <div className="space-y-6 p-6 sm:p-8">
        {book.isError && <FormError message={book.error.message} />}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat
            label="Opening cash"
            value={b ? inr(b.opening) : "…"}
            sub={b ? (b.lastClosing ? `Counted ${dayLabel(b.lastClosing.date)}${b.lastClosing.date === addDays(day, -1) ? "" : " + since"}` : "Worked out from records") : undefined}
          />
          <Stat label="Cash in" value={b ? `+${inr(b.cashIn)}` : "…"} tone="in" />
          <Stat label="Cash out" value={b ? `-${inr(b.cashOut)}` : "…"} tone="out" />
          <Stat label="Should be in drawer" value={b ? inr(b.expected) : "…"} strong />
        </div>

        <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
          <section className="min-w-0 space-y-4">
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="border-b border-line bg-background text-left text-xs text-subtle">
                    <th className="px-4 py-2.5 font-medium">Time</th>
                    <th className="px-4 py-2.5 font-medium">What</th>
                    <th className="px-4 py-2.5 text-right font-medium">In</th>
                    <th className="px-4 py-2.5 text-right font-medium">Out</th>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {b?.lines.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-muted">No cash moved on {dayLabel(day)}.</td>
                    </tr>
                  )}
                  {b?.lines.map((l, i) => {
                    const a = num(l.amount);
                    return (
                      <tr key={`${l.kind}-${l.refId ?? l.entryId}-${i}`}>
                        <td className="tabular px-4 py-2.5 whitespace-nowrap text-muted">{when(l.at)}</td>
                        <td className="px-4 py-2.5">
                          {l.label}
                          <span className="ml-2 text-xs text-subtle">{KIND_LABEL[l.kind]}</span>
                        </td>
                        <td className="tabular px-4 py-2.5 text-right font-medium text-brand">{a > 0 ? inr(a) : ""}</td>
                        <td className="tabular px-4 py-2.5 text-right font-medium text-danger">{a < 0 ? inr(-a) : ""}</td>
                        <td className="px-2 py-1.5">
                          {l.entryId && (
                            <button
                              type="button"
                              aria-label="Delete entry"
                              onClick={() => removeEntry(l.entryId!)}
                              className="grid size-8 place-items-center rounded-md text-subtle hover:bg-danger-soft hover:text-danger"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {day === today && <CashEntryForm storeId={store.id} onSaved={refresh} />}
          </section>

          <aside className="h-fit space-y-4">
            {showDay && <ClosingCard key={day} storeId={store.id} book={showDay} onSaved={refresh} />}
            {b && b.byKind.length > 0 && (
              <section className="overflow-hidden rounded-xl border border-line">
                <h2 className="border-b border-line px-5 py-3 font-semibold tracking-tight">Summary</h2>
                <dl className="divide-y divide-line">
                  {b.byKind.map((k) => (
                    <div key={k.kind} className="flex justify-between gap-3 px-5 py-2.5 text-sm">
                      <dt className="text-muted">{KIND_LABEL[k.kind]}</dt>
                      <dd className={cn("tabular font-medium", num(k.amount) < 0 ? "text-danger" : "text-brand")}>
                        {num(k.amount) > 0 ? "+" : "-"}
                        {inr(Math.abs(num(k.amount)))}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
          </aside>
        </div>
      </div>
    </>
  );
}

function Stat({
  label,
  value,
  sub,
  tone,
  strong,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "in" | "out";
  strong?: boolean;
}) {
  return (
    <div className={cn("rounded-xl border border-line p-4", strong && "bg-brand-soft/60")}>
      <div className="text-sm text-muted">{label}</div>
      <div
        className={cn(
          "tabular mt-1 text-2xl font-semibold tracking-tight",
          tone === "in" && "text-brand",
          tone === "out" && "text-danger",
        )}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 text-xs text-subtle">{sub}</div>}
    </div>
  );
}

function ClosingCard({ storeId, book, onSaved }: { storeId: string; book: CashBook; onSaved: () => Promise<unknown> }) {
  const closing = book.closing;
  const [counted, setCounted] = useState(closing ? num(closing.countedCash) : 0);
  const [note, setNote] = useState(closing?.note ?? "");
  const [editing, setEditing] = useState(!closing);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const diff = editing || !closing ? counted - num(book.expected) : num(closing.difference);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api(`/stores/${storeId}/cashbook/closing`, {
        method: "PUT",
        body: { date: book.date, countedCash: counted, note: note.trim() || undefined },
      });
      await onSaved();
      toast.success(`Closing cash for ${dayLabel(book.date)} saved`);
      setEditing(false);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-xl border border-line p-5">
      <h2 className="font-semibold tracking-tight">Closing count</h2>
      {editing ? (
        <form onSubmit={save} className="space-y-3">
          <label className="flex items-center justify-between gap-3 text-sm">
            <span className="text-muted">Cash counted in drawer</span>
            <MoneyInput autoFocus value={counted} onChange={setCounted} className="h-10 w-32 text-base" />
          </label>
          <DiffLine diff={diff} />
          <Input aria-label="Note" placeholder="Note (optional)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
          <FormError message={error} />
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? "Saving…" : "Save closing cash"}
          </Button>
        </form>
      ) : (
        closing && (
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted">Counted</span>
              <span className="tabular text-lg font-semibold">{inr(closing.countedCash)}</span>
            </div>
            <DiffLine diff={diff} />
            {closing.note && <p className="text-muted">{closing.note}</p>}
            <p className="text-xs text-subtle">
              Saved {when(closing.updatedAt)}
              {closing.user && ` by ${closing.user.name}`}
            </p>
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              Correct the count
            </Button>
          </div>
        )
      )}
    </section>
  );
}

function DiffLine({ diff }: { diff: number }) {
  if (Math.abs(diff) < 0.005) return <p className="rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand">Matches. No difference.</p>;
  return (
    <p className={cn("rounded-lg px-3 py-2 text-sm", diff < 0 ? "bg-danger-soft text-danger" : "bg-haldi-soft")}>
      {diff < 0 ? "Short by" : "Extra"} <span className="tabular font-semibold">{inr(Math.abs(diff))}</span>
    </p>
  );
}

function CashEntryForm({ storeId, onSaved }: { storeId: string; onSaved: () => Promise<unknown> }) {
  const [type, setType] = useState<"IN" | "OUT">("OUT");
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (amount <= 0) return setError("Enter the amount");
    if (!note.trim()) return setError(type === "OUT" ? "Who took it, and why?" : "Where did it come from?");
    setBusy(true);
    setError(undefined);
    try {
      await api(`/stores/${storeId}/cashbook/entries`, { method: "POST", body: { type, amount, note: note.trim() } });
      setAmount(0);
      setNote("");
      await onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-line p-4">
      <div className="text-sm font-medium">Cash put in or taken out by hand</div>
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Direction"
          value={type}
          onChange={setType}
          options={[
            { value: "OUT", label: "Taken out" },
            { value: "IN", label: "Put in" },
          ]}
        />
        <MoneyInput aria-label="Amount" value={amount} onChange={setAmount} className="h-10 w-28" />
        <Input
          aria-label="Note"
          placeholder={type === "OUT" ? "e.g. Owner took home, bank deposit" : "e.g. Change from bank"}
          value={note}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
          className="min-w-48 flex-1"
        />
        <Button type="submit" variant="outline" disabled={busy}>
          {busy ? "Saving…" : "Add"}
        </Button>
      </div>
      <FormError message={error} />
    </form>
  );
}
