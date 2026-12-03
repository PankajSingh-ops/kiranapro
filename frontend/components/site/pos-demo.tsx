"use client";

import { useMemo, useState } from "react";
import {
  Minus,
  Plus,
  Printer,
  ScanBarcode,
  Search,
  Wifi,
  WifiOff,
} from "lucide-react";
import { cn, formatINR } from "@/lib/utils";

type Product = {
  id: string;
  name: string;
  unit: string;
  price: number;
  gst: number;
};

const PRODUCTS: Product[] = [
  { id: "atta", name: "Chakki Atta", unit: "5 kg", price: 265, gst: 0 },
  { id: "toor", name: "Toor Dal", unit: "1 kg", price: 168, gst: 0 },
  { id: "oil", name: "Mustard Oil", unit: "1 L", price: 182, gst: 5 },
  { id: "sugar", name: "Sugar", unit: "1 kg", price: 46, gst: 5 },
  { id: "tea", name: "Tea Leaves", unit: "250 g", price: 135, gst: 5 },
  { id: "soap", name: "Bath Soap", unit: "4 pc", price: 156, gst: 18 },
  { id: "biscuit", name: "Glucose Biscuit", unit: "800 g", price: 90, gst: 18 },
  { id: "milk", name: "Toned Milk", unit: "500 ml", price: 28, gst: 0 },
];

type Line = { product: Product; qty: number };

const START: Line[] = [
  { product: PRODUCTS[0], qty: 1 },
  { product: PRODUCTS[2], qty: 2 },
  { product: PRODUCTS[5], qty: 1 },
];

const PAYMENT_MODES = ["UPI", "Cash", "Udhaar"] as const;

export function PosDemo() {
  const [lines, setLines] = useState<Line[]>(START);
  const [query, setQuery] = useState("");
  const [online, setOnline] = useState(true);
  const [mode, setMode] = useState<(typeof PAYMENT_MODES)[number]>("UPI");

  const visible = PRODUCTS.filter((p) =>
    p.name.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const totals = useMemo(() => {
    let total = 0;
    let gst = 0;
    for (const { product, qty } of lines) {
      const amount = product.price * qty;
      total += amount;
      // MRP in India is GST-inclusive, so extract the tax part
      gst += amount - amount / (1 + product.gst / 100);
    }
    const items = lines.reduce((n, l) => n + l.qty, 0);
    return { total, gst, items };
  }, [lines]);

  function add(product: Product) {
    setLines((prev) => {
      const found = prev.find((l) => l.product.id === product.id);
      if (found) {
        return prev.map((l) =>
          l.product.id === product.id ? { ...l, qty: l.qty + 1 } : l,
        );
      }
      return [...prev, { product, qty: 1 }];
    });
  }

  function change(id: string, delta: number) {
    setLines((prev) =>
      prev
        .map((l) => (l.product.id === id ? { ...l, qty: l.qty + delta } : l))
        .filter((l) => l.qty > 0),
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-line-strong bg-surface shadow-[0_1px_0_rgba(0,0,0,0.04),0_24px_48px_-24px_rgba(18,20,18,0.18)]">
      {/* Window bar */}
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5 text-xs text-muted">
        <div className="flex items-center gap-3">
          <span className="font-medium text-foreground">Sharma General Store</span>
          <span className="hidden sm:inline">Counter 1 · Bill #A-1042</span>
        </div>
        <button
          type="button"
          onClick={() => setOnline((v) => !v)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium transition-colors",
            online
              ? "border-line text-muted hover:text-foreground"
              : "border-haldi/40 bg-haldi-soft text-[#7a5b00]",
          )}
          aria-pressed={!online}
        >
          {online ? <Wifi className="size-3.5" /> : <WifiOff className="size-3.5" />}
          {online ? "Online · synced" : "Offline · saving locally"}
        </button>
      </div>

      <div className="grid md:grid-cols-[1fr_340px]">
        {/* Product picker */}
        <div className="border-b border-line p-4 md:border-r md:border-b-0">
          <div className="flex gap-2">
            <label className="flex h-10 flex-1 items-center gap-2 rounded-lg border border-line bg-background px-3 text-sm focus-within:border-brand">
              <Search className="size-4 text-subtle" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search item or scan barcode"
                className="w-full bg-transparent outline-none placeholder:text-subtle"
              />
            </label>
            <span className="hidden h-10 items-center gap-1.5 rounded-lg border border-line px-3 text-xs text-muted sm:inline-flex">
              <ScanBarcode className="size-4" /> Scanner ready
            </span>
          </div>

          <ul className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-3">
            {visible.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => add(p)}
                  className="group w-full rounded-lg border border-line px-3 py-2.5 text-left transition-colors hover:border-brand/50 hover:bg-brand-soft/50"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-medium leading-tight">{p.name}</span>
                    <Plus className="mt-0.5 size-3.5 text-subtle group-hover:text-brand" />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs text-muted">
                    <span>{p.unit}</span>
                    <span className="tabular text-foreground">{formatINR(p.price)}</span>
                  </div>
                </button>
              </li>
            ))}
            {visible.length === 0 && (
              <li className="col-span-full py-6 text-center text-sm text-muted">
                No item named “{query}”. Press Enter to add it to stock.
              </li>
            )}
          </ul>
        </div>

        {/* Bill */}
        <div className="flex flex-col bg-background/60">
          <div className="flex items-center justify-between px-4 pt-4 text-xs font-medium uppercase tracking-wide text-subtle">
            <span>Bill</span>
            <span className="tabular">{totals.items} items</span>
          </div>

          <ul className="min-h-[188px] flex-1 divide-y divide-line px-4">
            {lines.map(({ product, qty }) => (
              <li key={product.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{product.name}</p>
                  <p className="tabular text-xs text-muted">
                    {product.unit} · {formatINR(product.price)}
                  </p>
                </div>
                <div className="flex items-center rounded-md border border-line bg-surface">
                  <button
                    type="button"
                    aria-label={`Remove one ${product.name}`}
                    onClick={() => change(product.id, -1)}
                    className="grid size-7 place-items-center text-muted hover:text-foreground"
                  >
                    <Minus className="size-3" />
                  </button>
                  <span className="tabular w-6 text-center text-sm">{qty}</span>
                  <button
                    type="button"
                    aria-label={`Add one ${product.name}`}
                    onClick={() => change(product.id, 1)}
                    className="grid size-7 place-items-center text-muted hover:text-foreground"
                  >
                    <Plus className="size-3" />
                  </button>
                </div>
                <span className="tabular w-20 text-right text-sm">
                  {formatINR(product.price * qty)}
                </span>
              </li>
            ))}
            {lines.length === 0 && (
              <li className="py-10 text-center text-sm text-muted">
                Scan or tap an item to start the bill
              </li>
            )}
          </ul>

          <div className="border-t border-line px-4 py-3 text-sm">
            <div className="flex justify-between text-muted">
              <span>Incl. GST</span>
              <span className="tabular">{formatINR(totals.gst)}</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="font-medium">Total</span>
              <span className="tabular text-2xl font-semibold tracking-tight">
                {formatINR(totals.total)}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-1 rounded-lg bg-black/[0.04] p-1 text-xs font-medium">
              {PAYMENT_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={cn(
                    "rounded-md py-1.5 transition-colors",
                    mode === m
                      ? "bg-surface text-foreground shadow-sm"
                      : "text-muted hover:text-foreground",
                  )}
                >
                  {m}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={lines.length === 0}
              className="mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-brand text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-50"
            >
              <Printer className="size-4" />
              Save & print · {formatINR(totals.total)}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
