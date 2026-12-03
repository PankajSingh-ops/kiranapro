"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, ScanBarcode, X } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { FormError } from "@/components/ui/modal";
import { PAY_OPTIONS, Segmented } from "@/components/ui/segmented";
import { api, ApiError } from "@/lib/api";
import { inr, isLoose, num, qty, todayIST, UNIT_LABEL } from "@/lib/format";
import { canManage, pkeys, useActiveStore } from "@/lib/queries";
import type { Page, PayMode, Product, Purchase, SupplierPage } from "@/lib/types";
import { cn } from "@/lib/utils";

type Line = {
  product: Product;
  qty: string;
  unitCost: number;
  sellPrice: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export default function NewPurchasePage() {
  const store = useActiveStore();
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const allowed = canManage(store?.role);

  const [supplierId, setSupplierId] = useState(params.get("supplier") ?? "");
  const [billNo, setBillNo] = useState("");
  const [billDate, setBillDate] = useState(todayIST());
  const [lines, setLines] = useState<Line[]>([]);
  const [discount, setDiscount] = useState(0);
  const [other, setOther] = useState(0);
  const [paid, setPaid] = useState(0);
  const [payMode, setPayMode] = useState<PayMode>("CASH");
  const [updateCost, setUpdateCost] = useState(true);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const suppliers = useQuery({
    queryKey: [...pkeys.suppliers(store?.id ?? ""), "list"],
    queryFn: () => api<SupplierPage>(`/stores/${store!.id}/suppliers?limit=500`),
    enabled: !!store && allowed,
  });

  const itemsTotal = round2(lines.reduce((s, l) => s + round2((Number(l.qty) || 0) * l.unitCost), 0));
  const total = round2(itemsTotal - discount + other);
  const cashPurchase = !supplierId;
  const paidNow = cashPurchase ? total : paid;

  function add(p: Product) {
    setLines((ls) => {
      const i = ls.findIndex((l) => l.product.id === p.id);
      if (i >= 0) {
        return ls.map((l, j) => (j === i ? { ...l, qty: String((Number(l.qty) || 0) + 1) } : l));
      }
      return [...ls, { product: p, qty: "1", unitCost: num(p.costPrice), sellPrice: num(p.sellPrice) }];
    });
  }
  const update = (id: string, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.product.id === id ? { ...l, ...patch } : l)));

  async function save() {
    if (!store) return;
    setError(undefined);
    if (!lines.length) return setError("Add the items on the supplier's bill");
    const bad = lines.find((l) => !(Number(l.qty) > 0));
    if (bad) return setError(`${bad.product.name}: enter the quantity`);
    const whole = lines.find((l) => l.product.unit === "PCS" && !Number.isInteger(Number(l.qty)));
    if (whole) return setError(`${whole.product.name} is counted in whole pieces`);
    if (total < 0) return setError("Discount is more than the bill");
    if (paidNow > total) return setError("Paid is more than the bill");
    setSaving(true);
    try {
      const p = await api<Purchase>(`/stores/${store.id}/purchases`, {
        method: "POST",
        body: {
          supplierId: supplierId || undefined,
          supplierBillNo: billNo.trim() || undefined,
          billDate,
          items: lines.map((l) => ({
            productId: l.product.id,
            qty: Number(l.qty),
            unitCost: l.unitCost,
            ...(l.sellPrice !== num(l.product.sellPrice) ? { sellPrice: l.sellPrice } : {}),
          })),
          ...(discount ? { discount } : {}),
          ...(other ? { otherCharges: other } : {}),
          paidAmount: paidNow,
          ...(paidNow > 0 ? { paymentMode: payMode } : {}),
          updateCostPrice: updateCost,
          note: note.trim() || undefined,
        },
      });
      await Promise.all(
        [pkeys.purchases, pkeys.products, pkeys.suppliers, pkeys.cashbook, pkeys.reports].map((k) =>
          queryClient.invalidateQueries({ queryKey: k(store.id) }),
        ),
      );
      toast.success(`Purchase #${p.purchaseNo} saved · ${inr(p.total)}. Stock updated.`);
      router.push("/dashboard/purchases");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (!store) return null;
  if (!allowed) {
    return (
      <>
        <PageHeader title="New purchase" />
        <p className="p-8 text-sm text-muted">Only owners and managers can enter purchases.</p>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="New purchase"
        description="Copy the supplier's bill. Costs include GST, as on the bill."
        actions={
          <Button variant="ghost" asChild>
            <Link href="/dashboard/purchases">
              <ArrowLeft /> Purchases
            </Link>
          </Button>
        }
      />
      <div className="grid gap-6 p-6 sm:p-8 xl:grid-cols-[1fr_320px]">
        <section className="min-w-0 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Supplier">
              <Select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                <option value="">No supplier (paid cash at the market)</option>
                {suppliers.data?.items.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Their bill no." optional>
              <Input value={billNo} maxLength={40} onChange={(e) => setBillNo(e.target.value)} />
            </Field>
            <Field label="Bill date">
              <Input type="date" value={billDate} max={todayIST()} onChange={(e) => e.target.value && setBillDate(e.target.value)} />
            </Field>
          </div>
          {suppliers.data?.items.length === 0 && (
            <p className="text-sm text-muted">
              To buy on credit, first{" "}
              <Link href="/dashboard/suppliers" className="text-brand hover:underline">
                add the supplier
              </Link>
              .
            </p>
          )}

          <ProductSearch storeId={store.id} onPick={add} />

          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-line bg-background text-left text-xs text-subtle">
                  <th className="px-3 py-2 font-medium">Item</th>
                  <th className="w-28 px-3 py-2 font-medium">Qty</th>
                  <th className="w-28 px-3 py-2 text-right font-medium">Cost / unit</th>
                  <th className="w-28 px-3 py-2 text-right font-medium">Amount</th>
                  <th className="w-28 px-3 py-2 text-right font-medium">Selling price</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {lines.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-10 text-center text-muted">
                      Scan or search the items on the supplier&apos;s bill.
                    </td>
                  </tr>
                )}
                {lines.map((l) => {
                  const loose = isLoose(l.product.unit);
                  const amount = round2((Number(l.qty) || 0) * l.unitCost);
                  const margin = l.unitCost > 0 && l.sellPrice > 0 ? ((l.sellPrice - l.unitCost) / l.sellPrice) * 100 : null;
                  return (
                    <tr key={l.product.id}>
                      <td className="px-3 py-2 align-top">
                        <div className="font-medium">{l.product.name}</div>
                        <div className="tabular text-xs text-subtle">
                          In stock {qty(l.product.stockQty, l.product.unit)}
                          {l.product.costPrice && ` · last cost ${inr(l.product.costPrice)}`}
                        </div>
                      </td>
                      <td className="px-3 py-2 align-top">
                        <div className="flex items-center gap-1">
                          <input
                            aria-label={`Quantity of ${l.product.name}`}
                            inputMode="decimal"
                            value={l.qty}
                            onChange={(e) => update(l.product.id, { qty: e.target.value.replace(loose ? /[^\d.]/g : /\D/g, "") })}
                            className="tabular h-8 w-16 rounded-md border border-line-strong bg-surface text-center outline-none focus:border-brand"
                          />
                          <span className="text-xs text-subtle">{UNIT_LABEL[l.product.unit]}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right align-top">
                        <MoneyInput
                          aria-label={`Cost of one ${l.product.name}`}
                          value={l.unitCost}
                          onChange={(v) => update(l.product.id, { unitCost: v })}
                          className="ml-auto h-8 w-24"
                        />
                      </td>
                      <td className="tabular px-3 py-2 text-right align-top font-medium">{inr(amount)}</td>
                      <td className="px-3 py-2 text-right align-top">
                        <MoneyInput
                          aria-label={`Selling price of ${l.product.name}`}
                          value={l.sellPrice}
                          onChange={(v) => update(l.product.id, { sellPrice: v })}
                          className="ml-auto h-8 w-24"
                        />
                        {margin !== null && (
                          <div className={cn("tabular mt-0.5 text-xs", margin < 0 ? "text-danger" : "text-subtle")}>
                            {margin.toFixed(0)}% margin
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-2 align-top">
                        <button
                          type="button"
                          aria-label={`Remove ${l.product.name}`}
                          onClick={() => setLines((ls) => ls.filter((x) => x.product.id !== l.product.id))}
                          className="grid size-8 place-items-center rounded-md text-subtle hover:bg-danger-soft hover:text-danger"
                        >
                          <X className="size-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <label className="flex items-center gap-2 text-sm text-muted">
            <input type="checkbox" checked={updateCost} onChange={(e) => setUpdateCost(e.target.checked)} />
            Save these costs as the products&apos; cost price (for profit reports)
          </label>
        </section>

        <aside className="h-fit space-y-4 rounded-xl border border-line bg-background/60 p-4 text-sm">
          <div className="flex justify-between">
            <span className="text-muted">Items ({lines.length})</span>
            <span className="tabular font-medium">{inr(itemsTotal)}</span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="kp-p-disc" className="text-muted">
              Discount
            </label>
            <MoneyInput id="kp-p-disc" value={discount} onChange={setDiscount} className="h-8 w-24" />
          </div>
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="kp-p-other" className="text-muted">
              Freight / other
            </label>
            <MoneyInput id="kp-p-other" value={other} onChange={setOther} className="h-8 w-24" />
          </div>
          <div className="flex items-baseline justify-between border-y border-line py-3">
            <span className="font-medium">Total</span>
            <span className="tabular text-2xl font-semibold tracking-tight">{inr(total)}</span>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="kp-p-paid" className="font-medium">
                Paid now
              </label>
              {cashPurchase ? (
                <span className="tabular font-medium">{inr(total)}</span>
              ) : (
                <MoneyInput id="kp-p-paid" value={paid} onChange={setPaid} className="h-9 w-28" />
              )}
            </div>
            {paidNow > 0 && (
              <Segmented label="Paid by" value={payMode} onChange={setPayMode} options={PAY_OPTIONS} className="flex w-full" />
            )}
            {!cashPurchase && total - paidNow > 0 && (
              <p className="text-muted">
                <span className="tabular font-medium text-foreground">{inr(total - paidNow)}</span> goes on the supplier&apos;s
                account
              </p>
            )}
          </div>
          <Input aria-label="Note" placeholder="Note (optional)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
          <FormError message={error} />
          <Button size="lg" className="w-full" disabled={saving || !lines.length} onClick={save}>
            {saving ? "Saving…" : "Save purchase"}
          </Button>
        </aside>
      </div>
    </>
  );
}

const looksLikeBarcode = (s: string) => /^[0-9A-Za-z\-.]{6,40}$/.test(s) && /\d{4,}/.test(s);

function ProductSearch({ storeId, onPick }: { storeId: string; onPick: (p: Product) => void }) {
  const [term, setTerm] = useState("");
  const [debounced, setDebounced] = useState("");
  const [highlight, setHighlight] = useState(0);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(term.trim()), 150);
    return () => clearTimeout(t);
  }, [term]);

  const results = useQuery({
    queryKey: [...pkeys.products(storeId), "search", debounced],
    queryFn: () => api<Page<Product>>(`/stores/${storeId}/products?limit=8&q=${encodeURIComponent(debounced)}`),
    enabled: debounced.length > 0,
    staleTime: 10_000,
  });
  const matches = debounced && debounced === term.trim() ? (results.data?.items ?? []) : [];

  function pick(p: Product, scanned?: string) {
    onPick(p);
    // After a barcode lookup, only clear the box if nothing new was typed meanwhile
    setTerm((t) => (scanned === undefined || t.trim() === scanned ? "" : t));
    setHighlight(0);
    ref.current?.focus();
  }

  async function enter() {
    const text = term.trim();
    if (matches[highlight]) return pick(matches[highlight]);
    if (looksLikeBarcode(text)) {
      try {
        pick(await api<Product>(`/stores/${storeId}/products/barcode/${encodeURIComponent(text)}`), text);
      } catch (err) {
        toast.error(err instanceof ApiError && err.status === 404 ? `No product with barcode ${text}. Add it on the Products page first.` : (err as Error).message);
      }
    }
  }

  return (
    <div className="relative">
      <ScanBarcode className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-subtle" />
      <Input
        ref={ref}
        role="combobox"
        aria-expanded={matches.length > 0}
        aria-controls="kp-p-results"
        aria-label="Scan barcode or search product"
        placeholder="Scan barcode or type product name"
        value={term}
        onChange={(e) => {
          setTerm(e.target.value);
          setHighlight(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void enter();
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            setHighlight((h) => Math.min(h + 1, Math.max(matches.length - 1, 0)));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlight((h) => Math.max(h - 1, 0));
          } else if (e.key === "Escape") setTerm("");
        }}
        className="h-11 pl-10"
      />
      {term.trim() && (
        <ul
          id="kp-p-results"
          role="listbox"
          className="absolute inset-x-0 top-[calc(100%+4px)] z-20 overflow-hidden rounded-lg border border-line bg-surface shadow-[0_12px_32px_-12px_rgba(18,20,18,0.25)]"
        >
          {matches.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === highlight}>
              <button
                type="button"
                onMouseEnter={() => setHighlight(i)}
                onClick={() => pick(p)}
                className={cn("flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm", i === highlight && "bg-brand-soft")}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{p.name}</span>
                  <span className="tabular block text-xs text-subtle">
                    Stock {qty(p.stockQty, p.unit)}
                    {p.costPrice && ` · cost ${inr(p.costPrice)}`}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {debounced === term.trim() && results.isSuccess && matches.length === 0 && (
            <li className="px-4 py-3 text-sm text-muted">
              {looksLikeBarcode(term.trim()) ? "Press Enter to look up this barcode." : "No product found. Add new products on the Products page."}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
