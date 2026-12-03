"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, UserRound, X } from "lucide-react";
import { Input } from "@/components/ui/field";
import { api } from "@/lib/api";
import { inr, num } from "@/lib/format";
import { pkeys } from "@/lib/queries";
import type { Customer, CustomerPage } from "@/lib/types";
import { cn } from "@/lib/utils";

export type PickedCustomer = Pick<Customer, "id" | "name" | "phone" | "balance" | "creditLimit">;

/**
 * Find a saved customer by name or mobile, or add a new one on the spot.
 * Used on the billing screen.
 */
export function CustomerPicker({
  storeId,
  value,
  onChange,
}: {
  storeId: string;
  value: PickedCustomer | null;
  onChange: (c: PickedCustomer | null) => void;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [debounced, setDebounced] = useState("");
  const [highlight, setHighlight] = useState(0);
  const [creating, setCreating] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(term.trim()), 150);
    return () => clearTimeout(t);
  }, [term]);

  const results = useQuery({
    queryKey: [...pkeys.customers(storeId), "pick", debounced],
    queryFn: () => api<CustomerPage>(`/stores/${storeId}/customers?limit=6&q=${encodeURIComponent(debounced)}`),
    enabled: open && debounced.length > 0,
    staleTime: 10_000,
  });
  const matches = debounced && debounced === term.trim() ? (results.data?.items ?? []) : [];

  // Refresh the picked customer's balance (it may have changed since)
  const fresh = useQuery({
    queryKey: [...pkeys.customers(storeId), value?.id],
    queryFn: () => api<Customer>(`/stores/${storeId}/customers/${value!.id}`),
    enabled: !!value,
  });
  useEffect(() => {
    if (fresh.data && value && (fresh.data.balance !== value.balance || fresh.data.creditLimit !== value.creditLimit)) {
      onChange(fresh.data);
    }
  }, [fresh.data, value, onChange]);

  function pick(c: PickedCustomer) {
    onChange({ id: c.id, name: c.name, phone: c.phone, balance: c.balance, creditLimit: c.creditLimit });
    setTerm("");
    setOpen(false);
  }

  // "Ramesh 98765 43210" → name Ramesh, phone 9876543210
  const typed = term.trim();
  const digits = typed.replace(/\D/g, "");
  const phone = /^[6-9]\d{9}$/.test(digits.slice(-10)) && digits.length === 10 ? digits : undefined;
  const name = typed.replace(/[\d\s+-]+$/, "").trim() || (phone ? "" : typed);

  async function create() {
    if (!name) {
      toast.error("Type the customer's name (and mobile number)");
      return;
    }
    setCreating(true);
    try {
      const c = await api<Customer>(`/stores/${storeId}/customers`, { method: "POST", body: { name, phone } });
      void queryClient.invalidateQueries({ queryKey: pkeys.customers(storeId) });
      toast.success(`Added ${c.name}`);
      pick(c);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setCreating(false);
    }
  }

  if (value) {
    const owes = num(value.balance);
    return (
      <div className="flex items-start gap-2.5 rounded-lg border border-line bg-surface p-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-brand">
          <UserRound className="size-4" />
        </span>
        <div className="min-w-0 flex-1 text-sm">
          <div className="truncate font-medium">{value.name}</div>
          <div className="tabular text-xs text-subtle">
            {value.phone ?? "No mobile"}
            {owes > 0 && <span className="text-[#7a5b00]"> · owes {inr(owes)}</span>}
            {owes < 0 && <span className="text-brand"> · advance {inr(-owes)}</span>}
          </div>
        </div>
        <button type="button" aria-label="Remove customer" onClick={() => onChange(null)} className="text-subtle hover:text-foreground">
          <X className="size-4" />
        </button>
      </div>
    );
  }

  const showList = open && typed.length > 0;
  const options = matches.length + 1; // + "Add new"
  return (
    <div className="relative">
      <UserRound className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
      <Input
        ref={inputRef}
        role="combobox"
        aria-expanded={showList}
        aria-controls="kp-customers"
        aria-label="Customer name or mobile"
        placeholder="Customer name or mobile (optional)"
        value={term}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => {
          setTerm(e.target.value);
          setHighlight(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setHighlight((h) => Math.min(h + 1, options - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlight((h) => Math.max(h - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (matches[highlight]) pick(matches[highlight]);
            else if (highlight === matches.length && typed) void create();
          } else if (e.key === "Escape") {
            setTerm("");
          }
        }}
        className="h-9 pl-9"
      />
      {showList && (
        <ul
          id="kp-customers"
          role="listbox"
          className="absolute inset-x-0 bottom-[calc(100%+4px)] z-20 overflow-hidden rounded-lg border border-line bg-surface shadow-[0_12px_32px_-12px_rgba(18,20,18,0.25)]"
        >
          {matches.map((c, i) => (
            <li key={c.id} role="option" aria-selected={i === highlight}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setHighlight(i)}
                onClick={() => pick(c)}
                className={cn("flex w-full items-center gap-2 px-3 py-2 text-left text-sm", i === highlight && "bg-brand-soft")}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{c.name}</span>
                  <span className="tabular block text-xs text-subtle">{c.phone ?? "No mobile"}</span>
                </span>
                {num(c.balance) > 0 && <span className="tabular text-xs text-[#7a5b00]">owes {inr(c.balance)}</span>}
              </button>
            </li>
          ))}
          <li role="option" aria-selected={highlight === matches.length}>
            <button
              type="button"
              disabled={creating}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setHighlight(matches.length)}
              onClick={() => void create()}
              className={cn(
                "flex w-full items-center gap-2 border-t border-line px-3 py-2 text-left text-sm text-brand",
                highlight === matches.length && "bg-brand-soft",
              )}
            >
              <Plus className="size-4" />
              {creating ? "Adding…" : `Add new customer${name ? ` "${name}"` : ""}${phone ? ` · ${phone}` : ""}`}
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
