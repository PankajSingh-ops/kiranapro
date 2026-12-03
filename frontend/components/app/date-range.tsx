"use client";

import { addDays, todayIST } from "@/lib/format";
import { cn } from "@/lib/utils";

export type Range = { from: string; to: string };

export function presets(): { label: string; range: Range }[] {
  const today = todayIST();
  return [
    { label: "Today", range: { from: today, to: today } },
    { label: "Yesterday", range: { from: addDays(today, -1), to: addDays(today, -1) } },
    { label: "Last 7 days", range: { from: addDays(today, -6), to: today } },
    { label: "This month", range: { from: `${today.slice(0, 8)}01`, to: today } },
    { label: "Last 30 days", range: { from: addDays(today, -29), to: today } },
  ];
}

/** Quick ranges plus from/to date boxes. Dates are India time. */
export function DateRange({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  const today = todayIST();
  const input =
    "h-9 rounded-lg border border-line-strong bg-surface px-2 text-sm outline-none focus:border-brand focus:ring-3 focus:ring-brand/15";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap gap-1 rounded-lg border border-line bg-background p-1">
        {presets().map((p) => {
          const on = p.range.from === value.from && p.range.to === value.to;
          return (
            <button
              key={p.label}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(p.range)}
              className={cn(
                "rounded-md px-2.5 py-1 text-sm",
                on ? "bg-surface font-medium shadow-[0_0_0_1px_var(--line)]" : "text-muted hover:text-foreground",
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-1.5 text-sm text-muted">
        <input
          type="date"
          aria-label="From date"
          className={input}
          value={value.from}
          max={today}
          onChange={(e) => e.target.value && onChange({ from: e.target.value, to: e.target.value > value.to ? e.target.value : value.to })}
        />
        to
        <input
          type="date"
          aria-label="To date"
          className={input}
          value={value.to}
          max={today}
          onChange={(e) => e.target.value && onChange({ from: e.target.value < value.from ? e.target.value : value.from, to: e.target.value })}
        />
      </div>
    </div>
  );
}
