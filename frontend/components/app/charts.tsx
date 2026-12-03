"use client";

import { useId, useState } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";
import { inr, inrWhole, num } from "@/lib/format";
import { cn } from "@/lib/utils";

/*
  Chart kit for KiranaPro. One look everywhere:
  - thin marks (bars <= 24px, 4px rounded tops, 2px lines), hairline grid
  - text in text colours, never in the series colour
  - every value reachable without hover: a legend with amounts, or a table
  Colours were checked for colour-blind separation (dataviz validator):
  green / blue / pink / turmeric pass as an adjacent set on white.
*/

export const C = {
  brand: "#0f6b3b",
  blue: "#257de0",
  pink: "#ee7fac",
  haldi: "#f2a600",
  /** de-emphasis: context bars, deductions */
  gray: "#c9cbc5",
  danger: "#b42318",
  grid: "#ecebe5",
  axis: "#d6d5cc",
  ink: "#121412",
  muted: "#5d625c",
  surface: "#ffffff",
};

/** Payment modes always wear the same colour, whatever else is on screen */
export const PAY_COLOR: Record<string, string> = {
  CASH: C.brand,
  UPI: C.blue,
  CARD: C.pink,
  CREDIT: C.haldi,
};

const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
/** ₹950, ₹12.5K, ₹1.2L, ₹3.4Cr: Indian units on axes */
export const inrCompact = (v: number) => `${v < 0 ? "-" : ""}₹${compact.format(Math.abs(v))}`;

const dayShort = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const dayLong = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
/** "2026-12-03" → "3 Dec" */
export const dayTick = (d: string) => dayShort.format(new Date(`${d}T00:00:00Z`));
export const dayFull = (d: string) => dayLong.format(new Date(`${d}T00:00:00Z`));

/** Every date from..to, so days without sales show as zero rather than vanish */
export function fillDays<T extends { day: string }>(rows: T[], from: string, to: string, empty: Omit<T, "day">): T[] {
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const out: T[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (d <= end && out.length < 400) {
    const day = d.toISOString().slice(0, 10);
    out.push(byDay.get(day) ?? ({ day, ...empty } as T));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

// ------------------------------------------------------------ trend chart

export type Series = { key: string; label: string; color: string };

/**
 * Money over days. Columns for up to ~5 weeks (one per day), a line beyond.
 * One series: no legend (the card title names it). Two or more: legend.
 * `highlight` picks one day (e.g. today) to stand out; the rest go quieter.
 */
export function TrendChart({
  data,
  series,
  height = 240,
  highlight,
  kind,
}: {
  data: ({ day: string } & Record<string, number | string>)[];
  series: Series[];
  height?: number;
  highlight?: string;
  kind?: "column" | "line";
}) {
  const asLine = kind ? kind === "line" : data.length > (series.length > 1 ? 14 : 35);
  const many = series.length > 1;
  const gradId = useId().replace(/:/g, "");

  const axes = (
    <>
      <CartesianGrid vertical={false} stroke={C.grid} />
      <XAxis
        dataKey="day"
        tickFormatter={dayTick}
        tick={{ fill: C.muted, fontSize: 12 }}
        tickLine={false}
        axisLine={{ stroke: C.axis }}
        minTickGap={18}
        interval="preserveStartEnd"
      />
      <YAxis
        tickFormatter={(v: number) => inrCompact(v)}
        tick={{ fill: C.muted, fontSize: 12 }}
        tickLine={false}
        axisLine={false}
        width={52}
        allowDecimals={false}
      />
      <Tooltip
        content={(p) => <TrendTooltip active={p.active} payload={p.payload} label={p.label} series={series} />}
        cursor={asLine ? { stroke: C.axis, strokeWidth: 1 } : { fill: "rgba(18,20,18,0.04)" }}
        isAnimationActive={false}
      />
    </>
  );

  return (
    <div className="w-full">
      {many && <Legend items={series.map((s) => ({ label: s.label, color: s.color, line: asLine }))} />}
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          {asLine ? (
            <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              {axes}
              {!many && (
                <defs>
                  <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={series[0].color} stopOpacity={0.12} />
                    <stop offset="100%" stopColor={series[0].color} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
              )}
              {!many && (
                <Area dataKey={series[0].key} type="monotone" stroke="none" fill={`url(#${gradId})`} isAnimationActive={false} />
              )}
              {series.map((s) => (
                <Line
                  key={s.key}
                  dataKey={s.key}
                  name={s.label}
                  type="monotone"
                  stroke={s.color}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  dot={false}
                  activeDot={{ r: 4.5, fill: s.color, stroke: C.surface, strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              ))}
            </ComposedChart>
          ) : (
            <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="25%">
              {axes}
              {series.map((s) => (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  name={s.label}
                  fill={s.color}
                  maxBarSize={24}
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={false}
                  shape={(props: BarShapeProps) => (
                    <RoundedBar {...props} dim={!many && !!highlight && props.payload?.day !== highlight} />
                  )}
                />
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

type BarShapeProps = {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fill?: string;
  payload?: { day?: string };
};

/** 4px rounded data end, square at the baseline; negative values hang down */
function RoundedBar({ x = 0, y = 0, width = 0, height = 0, fill, dim }: BarShapeProps & { dim?: boolean }) {
  if (!width || !height) return null;
  const h = Math.abs(height);
  const top = height < 0 ? y + height : y;
  const r = Math.min(4, h, width / 2);
  const down = height < 0; // a negative bar's data end is at the bottom
  const path = down
    ? `M${x},${top} h${width} v${h - r} q0,${r} -${r},${r} h-${width - 2 * r} q-${r},0 -${r},-${r} Z`
    : `M${x},${top + h} v-${h - r} q0,-${r} ${r},-${r} h${width - 2 * r} q${r},0 ${r},${r} v${h - r} Z`;
  return <path d={path} fill={fill} opacity={dim ? 0.45 : 1} />;
}

function TrendTooltip({
  active,
  payload,
  label,
  series,
}: Pick<TooltipContentProps<ValueType, NameType>, "active" | "payload" | "label"> & { series: Series[] }) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload as Record<string, number>;
  return (
    <div className="min-w-36 rounded-lg border border-line bg-surface px-3 py-2 text-sm shadow-[0_8px_24px_-8px_rgba(18,20,18,0.25)]">
      <div className="mb-1 text-xs text-subtle">{dayFull(String(label))}</div>
      {series.map((s) => (
        <div key={s.key} className="flex items-center gap-2">
          <span aria-hidden className="h-0.5 w-3 rounded-full" style={{ background: s.color }} />
          <span className="tabular font-semibold">{inr(row?.[s.key] ?? 0)}</span>
          {series.length > 1 && <span className="text-muted">{s.label}</span>}
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------- legend

export function Legend({
  items,
  className,
}: {
  items: { label: string; color: string; value?: string; line?: boolean }[];
  className?: string;
}) {
  return (
    <ul className={cn("mb-3 flex flex-wrap gap-x-4 gap-y-1.5 text-sm", className)}>
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={i.line ? "h-0.5 w-3.5 rounded-full" : "size-2.5 rounded-[3px]"}
            style={{ background: i.color }}
          />
          <span className="text-muted">{i.label}</span>
          {i.value && <span className="tabular font-medium">{i.value}</span>}
        </li>
      ))}
    </ul>
  );
}

// -------------------------------------------------------- segmented bar

/**
 * One whole split into parts (e.g. today's sales by payment mode). A tall
 * bar with each part's share printed on it where it fits, and a legend that
 * names each part with its amount. Hover or focus a part for details.
 */
export function SegmentedBar({
  parts,
  label,
}: {
  parts: { key: string; label: string; value: number; color: string; dark?: boolean }[];
  label: string;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const shown = parts.filter((p) => p.value > 0);
  const total = shown.reduce((s, p) => s + p.value, 0);
  if (total <= 0) return null;
  const active = shown.find((p) => p.key === hover);

  return (
    <div>
      <div
        role="img"
        aria-label={`${label}: ${shown.map((p) => `${p.label} ${inr(p.value)} (${Math.round((p.value / total) * 100)}%)`).join(", ")}`}
        className="flex h-7 w-full gap-0.5"
      >
        {shown.map((p) => {
          const pct = (p.value / total) * 100;
          return (
            <div
              key={p.key}
              tabIndex={0}
              onPointerEnter={() => setHover(p.key)}
              onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(p.key)}
              onBlur={() => setHover(null)}
              className={cn(
                "flex min-w-1 items-center overflow-hidden rounded px-2 text-xs font-semibold outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-foreground/40",
                hover && hover !== p.key && "opacity-60",
              )}
              style={{ width: `${pct}%`, background: p.color, color: p.dark ? "#0b0b0b" : "#ffffff" }}
            >
              {pct >= 12 && <span className="tabular">{Math.round(pct)}%</span>}
            </div>
          );
        })}
      </div>
      <div className="mt-1 h-5 text-xs text-muted" aria-live="polite">
        {active && (
          <>
            <span className="font-medium text-foreground">{active.label}</span> · {inr(active.value)} ·{" "}
            {Math.round((active.value / total) * 100)}%
          </>
        )}
      </div>
      <Legend items={shown.map((p) => ({ label: p.label, color: p.color, value: inrWhole(p.value) }))} className="mb-0" />
    </div>
  );
}

// ---------------------------------------------------------- ranked bars

/**
 * Horizontal bars, largest first, one hue, value at the tip. For ranking
 * things: top items, who owes most, stock tied up. Bars drop under the name
 * on narrow screens.
 */
export function RankedBars({
  items,
  color = C.brand,
  format = inr,
}: {
  items: { key: string; label: string; sub?: string; value: number }[];
  color?: string;
  format?: (v: number) => string;
}) {
  const max = Math.max(...items.map((i) => i.value), 0);
  return (
    <ul className="space-y-2.5">
      {items.map((i) => (
        <li key={i.key} className="grid grid-cols-1 gap-1 text-sm sm:grid-cols-[minmax(0,11rem)_1fr] sm:items-center sm:gap-3">
          <div className="min-w-0">
            <div className="truncate font-medium" title={i.label}>
              {i.label}
            </div>
            {i.sub && <div className="truncate text-xs text-subtle">{i.sub}</div>}
          </div>
          <div className="flex items-center gap-2" title={`${i.label}: ${format(i.value)}`}>
            <div className="h-3 min-w-0 flex-1">
              <div
                className="h-full rounded-r-[4px]"
                style={{ width: `${max > 0 ? Math.max((i.value / max) * 100, 1) : 0}%`, background: color }}
              />
            </div>
            <span className="tabular w-24 shrink-0 text-right font-medium">{format(i.value)}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

// ------------------------------------------------------------- waterfall

type Step = { label: string; value: number; kind: "total" | "less" | "result" };

/** Totals start at 0; a deduction hangs from the previous total down. */
function waterfallBars(steps: Step[]) {
  const out: (Step & { start: number; end: number })[] = [];
  let level = 0;
  for (const s of steps) {
    if (s.kind === "less") {
      const from = level - s.value;
      out.push({ ...s, start: Math.min(from, level), end: Math.max(from, level) });
      level = from;
    } else {
      out.push({ ...s, start: Math.min(0, s.value), end: Math.max(0, s.value) });
      level = s.value;
    }
  }
  return out;
}

/**
 * Profit and loss as a waterfall: net sales, minus cost of goods, = gross
 * profit, minus expenses, = net profit. Totals are solid; deductions are
 * grey and float between the two totals they connect.
 */
export function Waterfall({ steps }: { steps: Step[] }) {
  const bars = waterfallBars(steps);
  const lo = Math.min(0, ...bars.map((b) => b.start));
  const hi = Math.max(0, ...bars.map((b) => b.end));
  const span = hi - lo || 1;
  const pos = (v: number) => ((v - lo) / span) * 100;

  return (
    <ul className="space-y-2" aria-label="Profit and loss, step by step">
      {bars.map((b) => {
        const negative = b.kind === "result" && b.value < 0;
        const color = b.kind === "less" ? C.gray : negative ? C.danger : C.brand;
        return (
          <li key={b.label} className="grid grid-cols-[minmax(0,8.5rem)_1fr] items-center gap-3 text-sm sm:grid-cols-[minmax(0,11rem)_1fr]">
            <span className={cn("truncate", b.kind === "less" ? "text-muted" : "font-medium")}>{b.label}</span>
            <div className="flex items-center gap-2">
              <div className="relative h-6 min-w-0 flex-1">
                {lo < 0 && <div aria-hidden className="absolute inset-y-0 w-px bg-line-strong" style={{ left: `${pos(0)}%` }} />}
                <div
                  className="absolute inset-y-0.5 rounded-[4px]"
                  style={{
                    left: `${pos(b.start)}%`,
                    width: `${Math.max(pos(b.end) - pos(b.start), b.value ? 0.6 : 0)}%`,
                    background: color,
                  }}
                />
              </div>
              <span className={cn("tabular w-24 shrink-0 text-right", b.kind !== "less" && "font-semibold", negative && "text-danger")}>
                {b.kind === "less" ? `-${inr(b.value)}` : inr(b.value)}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

// -------------------------------------------------------------- meter

/** A share against a whole, e.g. margin. Track is a light step of the fill. */
export function Meter({ value, max, color = C.brand, label }: { value: number; max: number; color?: string; label: string }) {
  const pct = max > 0 ? Math.min(Math.max(value / max, 0), 1) * 100 : 0;
  return (
    <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} className="h-2 w-full rounded-full bg-brand-soft">
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

/** "+12% vs yesterday" in green, "-8%" in red, with an arrow so colour isn't alone */
export function Delta({ now, before, label }: { now: number; before: number; label: string }) {
  if (!before) return null;
  const change = ((now - before) / Math.abs(before)) * 100;
  if (!Number.isFinite(change)) return null;
  const up = change >= 0;
  return (
    <span className={cn("tabular text-xs font-medium", up ? "text-brand" : "text-danger")}>
      {up ? "▲" : "▼"} {Math.abs(change).toFixed(0)}% <span className="font-normal text-subtle">{label}</span>
    </span>
  );
}

export { num };
