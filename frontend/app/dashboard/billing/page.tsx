"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Banknote, BookUser, CreditCard, Minus, Plus, Printer, ScanBarcode, Smartphone, Trash2, X } from "lucide-react";
import { CustomerPicker } from "@/components/app/customer-picker";
import { printReceipt, usePrinter } from "@/components/app/receipt";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { MoneyInput } from "@/components/ui/money-input";
import { Segmented } from "@/components/ui/segmented";
import { api, ApiError, mediaUrl } from "@/lib/api";
import { previewBill, useCart, type CartLine } from "@/lib/cart";
import { inr, isLoose, num, PAYMENT_LABEL, qty, UNIT_LABEL } from "@/lib/format";
import { pkeys, useActiveStore } from "@/lib/queries";
import type { Page, PaymentMode, Product, Sale } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAY_ICON = { CASH: Banknote, UPI: Smartphone, CARD: CreditCard, CREDIT: BookUser } as const;

/** Scanners type digits fast and press Enter. Treat 6+ digits as a barcode. */
const looksLikeBarcode = (s: string) => /^[0-9A-Za-z\-.]{6,40}$/.test(s) && /\d{4,}/.test(s);

export default function BillingPage() {
  const store = useActiveStore();
  const queryClient = useQueryClient();
  const cart = useCart();
  const { paper, setPaper } = usePrinter();

  const searchRef = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState("");
  const [debounced, setDebounced] = useState("");
  const [highlight, setHighlight] = useState(0);
  const [focusLine, setFocusLine] = useState<string | null>(null);
  const [received, setReceived] = useState("");
  const [saving, setSaving] = useState(false);
  const [lastBill, setLastBill] = useState<Sale | null>(null);

  useEffect(() => {
    if (store) cart.ensureStore(store.id);
  }, [store, cart]);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(term.trim()), 150);
    return () => clearTimeout(t);
  }, [term]);

  const results = useQuery({
    queryKey: [...pkeys.products(store?.id ?? ""), "search", debounced],
    queryFn: () =>
      api<Page<Product>>(`/stores/${store!.id}/products?limit=8&q=${encodeURIComponent(debounced)}`),
    enabled: !!store && debounced.length > 0,
    staleTime: 10_000,
  });
  const matches = debounced && debounced === term.trim() ? (results.data?.items ?? []) : [];

  const focusSearch = useCallback(() => searchRef.current?.focus(), []);

  const addProduct = useCallback(
    (p: Product, scanned?: string) => {
      if (!store) return;
      const already = useCart.getState().lines.some((l) => l.productId === p.id);
      cart.add(store.id, p);
      // After a barcode lookup, only clear the box if the cashier hasn't
      // already started typing the next item
      setTerm((t) => (scanned === undefined || t.trim() === scanned ? "" : t));
      setHighlight(0);
      // Loose items: jump to the quantity box to type the weight
      if (isLoose(p.unit) && !already) setFocusLine(p.id);
      else focusSearch();
    },
    [store, cart, focusSearch],
  );

  async function onSearchEnter() {
    const text = term.trim();
    if (!text || !store) return;
    if (matches[highlight]) return addProduct(matches[highlight]);
    if (looksLikeBarcode(text)) {
      try {
        const p = await api<Product>(`/stores/${store.id}/products/barcode/${encodeURIComponent(text)}`);
        return addProduct(p, text);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          toast.error(`No product with barcode ${text}`);
          setTerm((t) => (t.trim() === text ? "" : t));
          return;
        }
        return toast.error((err as Error).message);
      }
    }
  }

  const bill = previewBill(cart.lines, cart.billDiscount);
  const receivedNum = Number(received) || 0;
  const change = cart.paymentMode === "CASH" && receivedNum > 0 ? receivedNum - bill.total : 0;
  const cashShort = cart.paymentMode === "CASH" && receivedNum > 0 && receivedNum < bill.total;

  // Udhaar: part paid now, the rest on the customer's khata
  const onCredit = cart.paymentMode === "CREDIT";
  const creditPart = onCredit ? Math.round((bill.total - cart.paidNow) * 100) / 100 : 0;
  const balanceAfter = num(cart.customer?.balance) + creditPart;
  const limit = cart.customer?.creditLimit == null ? null : num(cart.customer.creditLimit);
  const creditError = !onCredit
    ? undefined
    : !cart.customer
      ? "Pick a customer to put this bill on udhaar"
      : creditPart <= 0 && bill.total > 0
        ? "Paid now covers the whole bill. Choose Cash or UPI instead."
        : limit !== null && balanceAfter > limit
          ? `${cart.customer.name} would owe ${inr(balanceAfter)}, over the limit of ${inr(limit)}`
          : undefined;
  const canSave = cart.lines.length > 0 && !bill.error && !cashShort && !creditError && !saving;

  async function save(print: boolean) {
    if (!store || !canSave) return;
    setSaving(true);
    try {
      const sale = await api<Sale>(`/stores/${store.id}/sales`, {
        method: "POST",
        body: {
          items: cart.lines.map((l) => ({
            productId: l.productId,
            qty: l.qty,
            ...(l.lineDiscount ? { lineDiscount: l.lineDiscount } : {}),
          })),
          ...(cart.billDiscount ? { billDiscount: cart.billDiscount } : {}),
          ...(onCredit
            ? {
                payments: [
                  ...(cart.paidNow > 0 ? [{ mode: cart.paidNowMode, amount: cart.paidNow }] : []),
                  { mode: "CREDIT", amount: creditPart },
                ],
              }
            : { paymentMode: cart.paymentMode }),
          ...(cart.paymentMode === "CASH" && receivedNum > 0 ? { amountReceived: receivedNum } : {}),
          customerId: cart.customer?.id,
        },
      });
      if (num(sale.total) !== bill.total) {
        toast.warning(`A price changed since the item was added. Bill total is ${inr(sale.total)}.`);
      }
      toast.success(
        `Bill #${sale.billNo} saved · ${inr(sale.total)}${num(sale.creditAmount) > 0 ? ` · ${inr(sale.creditAmount)} on udhaar` : ""}`,
      );
      setLastBill(sale);
      cart.clear();
      setReceived("");
      if (sale.customer) void queryClient.invalidateQueries({ queryKey: pkeys.customers(store.id) });
      if (print) printReceipt(sale);
      void queryClient.invalidateQueries({ queryKey: pkeys.products(store.id) });
      void queryClient.invalidateQueries({ queryKey: pkeys.sales(store.id) });
      void queryClient.invalidateQueries({ queryKey: pkeys.reports(store.id) });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
      focusSearch();
    }
  }

  // Shortcuts: F2 search, F9 save & print, F8 save only
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "F2") {
        e.preventDefault();
        focusSearch();
      } else if (e.key === "F9" || (e.key === "Enter" && (e.ctrlKey || e.metaKey))) {
        e.preventDefault();
        void saveRef.current(true);
      } else if (e.key === "F8") {
        e.preventDefault();
        void saveRef.current(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focusSearch]);

  if (!store) return null;
  const sameStore = cart.storeId === store.id;
  const lines = sameStore ? cart.lines : [];

  return (
    <div className="grid min-h-full lg:grid-cols-[1fr_360px]">
      {/* ---------------------------------------------------------- left */}
      <section className="flex min-w-0 flex-col border-line lg:border-r">
        <div className="relative border-b border-line p-4">
          <ScanBarcode className="pointer-events-none absolute top-1/2 left-7 size-5 -translate-y-1/2 text-subtle" />
          <Input
            ref={searchRef}
            autoFocus
            role="combobox"
            aria-expanded={matches.length > 0}
            aria-controls="kp-results"
            aria-label="Scan barcode or search product"
            placeholder="Scan barcode or type product name   (F2)"
            value={term}
            onChange={(e) => {
              setTerm(e.target.value);
              setHighlight(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void onSearchEnter();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setHighlight((h) => Math.min(h + 1, Math.max(matches.length - 1, 0)));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setHighlight((h) => Math.max(h - 1, 0));
              } else if (e.key === "Escape") {
                setTerm("");
              }
            }}
            className="h-12 pl-11 text-base"
          />
          {term.trim() && (
            <ul
              id="kp-results"
              role="listbox"
              className="absolute inset-x-4 top-[calc(100%-0.5rem)] z-20 overflow-hidden rounded-lg border border-line bg-surface shadow-[0_12px_32px_-12px_rgba(18,20,18,0.25)]"
            >
              {matches.map((p, i) => {
                const imageSrc = mediaUrl(p.imageUrl);
                return (
                  <li key={p.id} role="option" aria-selected={i === highlight}>
                    <button
                      type="button"
                      onMouseEnter={() => setHighlight(i)}
                      onClick={() => addProduct(p)}
                      className={cn("flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm", i === highlight && "bg-brand-soft")}
                    >
                      {imageSrc && (
                        <Image
                          unoptimized
                          src={imageSrc}
                          alt=""
                          width={32}
                          height={32}
                          className="size-8 shrink-0 rounded-md border border-line bg-background object-cover"
                        />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{p.name}</span>
                        <span className="tabular block text-xs text-subtle">
                          {p.barcode ?? (isLoose(p.unit) ? "Loose" : "")} · Stock {qty(p.stockQty, p.unit)}
                        </span>
                      </span>
                      <span className="tabular font-medium">
                        {inr(p.sellPrice)}
                        {isLoose(p.unit) && <span className="text-xs text-subtle">/{UNIT_LABEL[p.unit]}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
              {debounced === term.trim() && results.isSuccess && matches.length === 0 && (
                <li className="px-4 py-3 text-sm text-muted">
                  {looksLikeBarcode(term.trim()) ? "Press Enter to look up this barcode." : "No product found."}
                </li>
              )}
            </ul>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          {lines.length === 0 ? (
            <div className="flex h-full min-h-64 flex-col items-center justify-center gap-2 p-8 text-center text-sm text-muted">
              <ScanBarcode className="size-8 text-line-strong" />
              <p>Scan an item or search by name to start a bill.</p>
              {lastBill && (
                <p className="mt-2">
                  Last bill #{lastBill.billNo} · {inr(lastBill.total)} ·{" "}
                  <button className="font-medium text-brand hover:underline" onClick={() => printReceipt(lastBill)}>
                    Print again
                  </button>
                </p>
              )}
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-surface">
                <tr className="border-b border-line text-left text-xs text-subtle">
                  <th className="w-8 py-2 pl-4 font-medium">#</th>
                  <th className="py-2 font-medium">Item</th>
                  <th className="w-36 py-2 text-center font-medium">Qty</th>
                  <th className="w-24 py-2 text-right font-medium">Discount</th>
                  <th className="w-28 py-2 pr-2 text-right font-medium">Amount</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {lines.map((l, i) => (
                  <CartRow
                    key={l.productId}
                    index={i}
                    line={l}
                    amount={bill.lines[i]?.net ?? 0}
                    error={bill.lines[i]?.error}
                    autoFocus={focusLine === l.productId}
                    onFocused={() => setFocusLine(null)}
                    onDone={focusSearch}
                  />
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* --------------------------------------------------------- right */}
      <aside className="flex flex-col gap-4 border-t border-line bg-background/60 p-4 lg:border-t-0">
        <dl className="space-y-1.5 text-sm">
          <Line label={`Items (${lines.length})`} value={inr(bill.subtotal)} />
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted">Bill discount</dt>
            <dd>
              <MoneyInput
                aria-label="Bill discount in rupees"
                value={cart.billDiscount}
                onChange={(v) => cart.set({ billDiscount: v })}
                className="h-8 w-24"
              />
            </dd>
          </div>
          <Line label="GST (included)" value={inr(bill.gst)} muted />
          {bill.roundOff !== 0 && <Line label="Round off" value={`${bill.roundOff > 0 ? "+" : ""}${inr(bill.roundOff)}`} muted />}
        </dl>

        <div className="flex items-baseline justify-between border-y border-line py-3">
          <span className="text-sm font-medium">Total</span>
          <span className="tabular text-3xl font-semibold tracking-tight">{inr(bill.total)}</span>
        </div>

        <div role="radiogroup" aria-label="Payment" className="grid grid-cols-4 gap-2">
          {(Object.keys(PAYMENT_LABEL) as PaymentMode[]).map((m) => {
            const Icon = PAY_ICON[m];
            return (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={cart.paymentMode === m}
                onClick={() => cart.set({ paymentMode: m })}
                className={cn(
                  "flex h-11 items-center justify-center gap-1 rounded-lg border px-1 text-sm font-medium",
                  cart.paymentMode === m ? "border-brand bg-brand text-white" : "border-line-strong bg-surface text-muted hover:text-foreground",
                )}
              >
                <Icon className="size-4" /> {PAYMENT_LABEL[m]}
              </button>
            );
          })}
        </div>

        {cart.paymentMode === "CASH" && (
          <div className="space-y-1.5">
            <label htmlFor="kp-received" className="text-sm font-medium">
              Cash received
            </label>
            <Input
              id="kp-received"
              inputMode="decimal"
              placeholder={bill.total ? String(bill.total) : "₹"}
              value={received}
              onChange={(e) => setReceived(e.target.value.replace(/[^\d.]/g, ""))}
              aria-invalid={cashShort || undefined}
              className="tabular h-11 text-base"
            />
            <div className="flex flex-wrap gap-1.5">
              {quickCash(bill.total).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setReceived(String(v))}
                  className="tabular rounded-md border border-line-strong bg-surface px-2 py-1 text-xs hover:border-brand"
                >
                  ₹{v}
                </button>
              ))}
            </div>
            {change > 0 && (
              <p className="rounded-lg bg-haldi-soft px-3 py-2 text-sm">
                Give change <span className="tabular text-base font-semibold">{inr(change)}</span>
              </p>
            )}
            {cashShort && <p className="text-sm text-danger">Short by {inr(bill.total - receivedNum)}</p>}
          </div>
        )}

        {onCredit && (
          <div className="space-y-2 rounded-lg border border-line bg-surface p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="kp-paid-now" className="font-medium">
                Paid now
              </label>
              <div className="flex items-center gap-2">
                <Segmented
                  label="Paid now by"
                  value={cart.paidNowMode}
                  onChange={(v) => cart.set({ paidNowMode: v })}
                  options={[
                    { value: "CASH", label: "Cash" },
                    { value: "UPI", label: "UPI" },
                  ]}
                />
                <MoneyInput
                  id="kp-paid-now"
                  value={cart.paidNow}
                  onChange={(v) => cart.set({ paidNow: v })}
                  className="h-9 w-24"
                />
              </div>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">On udhaar</span>
              <span className="tabular font-semibold">{inr(Math.max(creditPart, 0))}</span>
            </div>
            {cart.customer && (
              <div className="flex justify-between text-xs text-subtle">
                <span>{cart.customer.name} will owe</span>
                <span className="tabular">
                  {inr(balanceAfter)}
                  {limit !== null && ` / limit ${inr(limit)}`}
                </span>
              </div>
            )}
          </div>
        )}

        <CustomerPicker
          storeId={store.id}
          value={sameStore ? cart.customer : null}
          onChange={(c) => cart.set({ customer: c })}
        />

        {(bill.error || (lines.length > 0 && creditError)) && (
          <p className="text-sm text-danger">{bill.error ?? creditError}</p>
        )}

        <div className="mt-auto space-y-2 pt-2">
          <Button size="lg" className="h-12 w-full text-base" disabled={!canSave} onClick={() => save(true)}>
            <Printer /> {saving ? "Saving…" : "Save & print"}
            <kbd className="ml-1 rounded bg-white/20 px-1.5 text-xs">F9</kbd>
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" disabled={!canSave} onClick={() => save(false)}>
              Save only <kbd className="text-xs text-subtle">F8</kbd>
            </Button>
            <Button
              variant="ghost"
              disabled={lines.length === 0 || saving}
              onClick={() => {
                if (confirm("Clear this bill?")) {
                  cart.clear();
                  setReceived("");
                  focusSearch();
                }
              }}
            >
              <Trash2 /> Clear
            </Button>
          </div>
          <label className="flex items-center justify-between pt-1 text-xs text-subtle">
            Printer paper
            <select
              value={paper}
              onChange={(e) => setPaper(Number(e.target.value) as 58 | 80)}
              className="rounded border border-line bg-surface px-1.5 py-0.5"
            >
              <option value={80}>80 mm</option>
              <option value={58}>58 mm</option>
            </select>
          </label>
        </div>
      </aside>
    </div>
  );
}

function CartRow({
  index,
  line,
  amount,
  error,
  autoFocus,
  onFocused,
  onDone,
}: {
  index: number;
  line: CartLine;
  amount: number;
  error?: string;
  autoFocus: boolean;
  onFocused: () => void;
  onDone: () => void;
}) {
  const { setQty, setLineDiscount, remove } = useCart();
  const qtyRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(String(line.qty));
  const loose = isLoose(line.unit);
  const overStock = line.qty > num(line.stockQty);

  // Keep the box in step when qty changes elsewhere (e.g. scanned again)
  const [seenQty, setSeenQty] = useState(line.qty);
  if (seenQty !== line.qty) {
    setSeenQty(line.qty);
    if (Number(text) !== line.qty) setText(String(line.qty));
  }

  useEffect(() => {
    if (autoFocus) {
      qtyRef.current?.focus();
      qtyRef.current?.select();
      onFocused();
    }
  }, [autoFocus, onFocused]);

  function commit(value: string) {
    const n = Number(value);
    if (value === "" || Number.isNaN(n)) return setText(String(line.qty));
    setQty(line.productId, n);
  }

  return (
    <tr className={cn(error && "bg-danger-soft/50")}>
      <td className="tabular py-2.5 pl-4 align-top text-subtle">{index + 1}</td>
      <td className="py-2.5 pr-2 align-top">
        <div className="font-medium">{line.name}</div>
        <div className="tabular text-xs text-subtle">
          {inr(line.sellPrice)}
          {loose && ` per ${UNIT_LABEL[line.unit]}`}
          {num(line.mrp) > num(line.sellPrice) && <span className="line-through"> MRP {inr(line.mrp)}</span>}
        </div>
        {overStock && (
          <div className="mt-0.5 flex items-center gap-1 text-xs text-[#7a5b00]">
            <AlertTriangle className="size-3" /> Stock shows {qty(line.stockQty, line.unit)}
          </div>
        )}
        {error && <div className="text-xs text-danger">{error}</div>}
      </td>
      <td className="py-2 align-top">
        <div className="flex items-center justify-center gap-1">
          {!loose && (
            <button
              type="button"
              aria-label={`One less ${line.name}`}
              onClick={() => (line.qty <= 1 ? remove(line.productId) : setQty(line.productId, line.qty - 1))}
              className="grid size-8 place-items-center rounded-md border border-line-strong bg-surface hover:bg-background"
            >
              <Minus className="size-3.5" />
            </button>
          )}
          <input
            ref={qtyRef}
            aria-label={`Quantity of ${line.name}${loose ? ` in ${UNIT_LABEL[line.unit]}` : ""}`}
            inputMode="decimal"
            value={text}
            onChange={(e) => setText(e.target.value.replace(loose ? /[^\d.]/g : /\D/g, ""))}
            onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit(e.currentTarget.value);
                onDone();
              }
            }}
            className="tabular h-8 w-16 rounded-md border border-line-strong bg-surface text-center outline-none focus:border-brand focus:ring-3 focus:ring-brand/15"
          />
          {loose ? (
            <span className="w-6 text-xs text-subtle">{UNIT_LABEL[line.unit]}</span>
          ) : (
            <button
              type="button"
              aria-label={`One more ${line.name}`}
              onClick={() => setQty(line.productId, line.qty + 1)}
              className="grid size-8 place-items-center rounded-md border border-line-strong bg-surface hover:bg-background"
            >
              <Plus className="size-3.5" />
            </button>
          )}
        </div>
      </td>
      <td className="py-2 text-right align-top">
        <MoneyInput
          aria-label={`Discount on ${line.name} in rupees`}
          value={line.lineDiscount}
          onChange={(v) => setLineDiscount(line.productId, v)}
          className="ml-auto h-8 w-20"
        />
      </td>
      <td className="tabular py-2.5 pr-2 text-right align-top font-medium">{inr(amount)}</td>
      <td className="py-2 pr-2 align-top">
        <button
          type="button"
          aria-label={`Remove ${line.name}`}
          onClick={() => remove(line.productId)}
          className="grid size-8 place-items-center rounded-md text-subtle hover:bg-danger-soft hover:text-danger"
        >
          <X className="size-4" />
        </button>
      </td>
    </tr>
  );
}

function Line({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className={cn("tabular", muted ? "text-muted" : "font-medium")}>{value}</dd>
    </div>
  );
}

/** Likely notes a customer hands over: the exact amount, then round-ups. */
function quickCash(total: number) {
  if (total <= 0) return [];
  const out = new Set<number>([Math.ceil(total)]);
  for (const step of [10, 50, 100, 500, 2000]) {
    const v = Math.ceil(total / step) * step;
    if (v > total) out.add(v);
  }
  return [...out].sort((a, b) => a - b).slice(0, 5);
}
