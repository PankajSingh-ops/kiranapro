"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/** Rupee input that keeps its own text while typing ("12." stays "12."). */
export function MoneyInput({
  value,
  onChange,
  className,
  ...rest
}: { value: number; onChange: (v: number) => void; className?: string } & Omit<
  React.ComponentProps<"input">,
  "value" | "onChange"
>) {
  const [text, setText] = useState(value ? String(value) : "");
  // Follow outside changes (e.g. the bill was cleared)
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    if ((Number(text) || 0) !== value) setText(value ? String(value) : "");
  }
  return (
    <input
      placeholder="₹0"
      {...rest}
      inputMode="decimal"
      value={text}
      onChange={(e) => {
        const t = e.target.value.replace(/[^\d.]/g, "");
        if (!/^\d*(\.\d{0,2})?$/.test(t)) return;
        setText(t);
        onChange(Number(t) || 0);
      }}
      className={cn(
        "tabular rounded-md border border-line-strong bg-surface px-2 text-right text-sm outline-none focus:border-brand focus:ring-3 focus:ring-brand/15 aria-invalid:border-danger",
        className,
      )}
    />
  );
}
