"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { AlertTriangle, Download, History, ImagePlus, Package, PackagePlus, Pencil, Search, SlidersHorizontal, Trash2, Upload } from "lucide-react";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { FormError, Modal } from "@/components/ui/modal";
import { api, mediaUrl } from "@/lib/api";
import { csvToProducts, IMPORT_TEMPLATE, type ImportRow } from "@/lib/csv";
import { GST_RATES, inr, isLoose, num, qty, REASON_LABEL, UNIT_NAME, when } from "@/lib/format";
import { canManage, pkeys, useActiveStore, useCategories } from "@/lib/queries";
import type { AdjustmentReason, Category, Page, Product, StockMovement, Unit } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;

export default function ProductsPage() {
  const store = useActiveStore();
  const queryClient = useQueryClient();
  const manager = canManage(store?.role);

  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [lowStock, setLowStock] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [page, setPage] = useState(0);

  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [viewing, setViewing] = useState<Product | null>(null);
  const [adjusting, setAdjusting] = useState<Product | null>(null);
  const [history, setHistory] = useState<Product | null>(null);
  const [importing, setImporting] = useState(false);

  // Search as you type, without a request per key press
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(search.trim());
      setPage(0);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const categories = useCategories(store?.id);
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
  if (q) params.set("q", q);
  if (categoryId) params.set("categoryId", categoryId);
  if (lowStock) params.set("lowStock", "true");
  if (showHidden) params.set("includeInactive", "true");

  const products = useQuery({
    queryKey: [...pkeys.products(store?.id ?? ""), params.toString()],
    queryFn: () => api<Page<Product>>(`/stores/${store!.id}/products?${params}`),
    enabled: !!store,
    placeholderData: keepPreviousData,
  });

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: pkeys.products(store!.id) }),
      queryClient.invalidateQueries({ queryKey: pkeys.categories(store!.id) }),
    ]);

  if (!store) return null;
  const total = products.data?.total ?? 0;
  const pages = Math.ceil(total / PAGE_SIZE);

  return (
    <>
      <PageHeader
        title="Products"
        description="Everything you sell, with prices, GST and stock."
        actions={
          manager && (
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setImporting(true)}>
                <Upload /> Import
              </Button>
              <Button onClick={() => setEditing("new")}>
                <PackagePlus /> Add product
              </Button>
            </div>
          )
        }
      />

      <div className="space-y-4 p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
            <Input
              type="search"
              placeholder="Search by name or scan a barcode"
              aria-label="Search products"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select
            aria-label="Category"
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(0);
            }}
            className="w-44"
          >
            <option value="">All categories</option>
            {categories.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Toggle
            on={lowStock}
            onClick={() => {
              setLowStock((v) => !v);
              setPage(0);
            }}
          >
            <AlertTriangle className="size-4" /> Low stock
          </Toggle>
          {manager && (
            <Toggle
              on={showHidden}
              onClick={() => {
                setShowHidden((v) => !v);
                setPage(0);
              }}
            >
              Show hidden
            </Toggle>
          )}
        </div>

        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-line bg-background text-left text-xs text-subtle">
                <th className="px-4 py-2.5 font-medium">Product</th>
                <th className="px-4 py-2.5 font-medium">Category</th>
                <th className="px-4 py-2.5 text-right font-medium">Price</th>
                <th className="px-4 py-2.5 text-right font-medium">MRP</th>
                <th className="px-4 py-2.5 text-right font-medium">GST</th>
                <th className="px-4 py-2.5 text-right font-medium">Stock</th>
                {manager && <th className="w-28 px-4 py-2.5" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {products.isPending && <MessageRow cols={7}>Loading…</MessageRow>}
              {products.isError && (
                <MessageRow cols={7} danger>
                  {products.error.message}
                </MessageRow>
              )}
              {products.data?.items.length === 0 && (
                <MessageRow cols={7}>
                  {q || categoryId || lowStock
                    ? "No products match."
                    : manager
                      ? "No products yet. Add them one by one or import a CSV file."
                      : "No products yet. Ask the owner or manager to add them."}
                </MessageRow>
              )}
              {products.data?.items.map((p) => {
                const stock = num(p.stockQty);
                const low = p.lowStockLevel != null && stock <= num(p.lowStockLevel);
                const imageSrc = mediaUrl(p.imageUrl);
                return (
                  <tr key={p.id} className={cn(!p.isActive && "opacity-55")}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {imageSrc ? (
                          <button
                            type="button"
                            onClick={() => setViewing(p)}
                            aria-label={`View image of ${p.name}`}
                            className="size-10 shrink-0 overflow-hidden rounded-lg border border-line bg-background transition-opacity hover:opacity-85"
                          >
                            <Image
                              unoptimized
                              src={imageSrc}
                              alt={p.name}
                              width={40}
                              height={40}
                              className="size-full object-cover"
                            />
                          </button>
                        ) : (
                          <span
                            className="grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-background text-subtle"
                            aria-hidden
                          >
                            <Package className="size-4" />
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="font-medium">
                            {p.name}
                            {!p.isActive && <span className="ml-2 text-xs font-normal text-subtle">Hidden</span>}
                          </div>
                          <div className="tabular text-xs text-subtle">
                            {[p.barcode, isLoose(p.unit) ? `Loose, per ${p.unit === "KG" ? "kg" : "litre"}` : null]
                              .filter(Boolean)
                              .join(" · ") || "No barcode"}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-muted">{p.category?.name ?? "—"}</td>
                    <td className="tabular px-4 py-3 text-right font-medium">{inr(p.sellPrice)}</td>
                    <td className="tabular px-4 py-3 text-right text-muted">{p.mrp ? inr(p.mrp) : "—"}</td>
                    <td className="tabular px-4 py-3 text-right text-muted">{num(p.gstRate)}%</td>
                    <td className="tabular px-4 py-3 text-right">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5",
                          stock < 0 ? "bg-danger-soft text-danger" : low ? "bg-haldi-soft font-medium text-[#7a5b00]" : "",
                        )}
                        title={low ? `Low: alert at ${qty(p.lowStockLevel!, p.unit)}` : undefined}
                      >
                        {low && <AlertTriangle className="size-3.5" />}
                        {qty(p.stockQty, p.unit)}
                      </span>
                    </td>
                    {manager && (
                      <td className="px-2 py-3">
                        <div className="flex justify-end gap-0.5">
                          <IconButton label={`Edit ${p.name}`} onClick={() => setEditing(p)}>
                            <Pencil />
                          </IconButton>
                          <IconButton label={`Adjust stock of ${p.name}`} onClick={() => setAdjusting(p)}>
                            <SlidersHorizontal />
                          </IconButton>
                          <IconButton label={`Stock history of ${p.name}`} onClick={() => setHistory(p)}>
                            <History />
                          </IconButton>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {pages > 1 && (
          <div className="flex items-center justify-between text-sm text-muted">
            <span>
              {page * PAGE_SIZE + 1}–{Math.min(total, (page + 1) * PAGE_SIZE)} of {total}
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button size="sm" variant="outline" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      {editing && (
        <ProductDialog
          storeId={store.id}
          product={editing === "new" ? null : editing}
          categories={categories.data ?? []}
          onClose={() => setEditing(null)}
          onSaved={refresh}
        />
      )}
      {viewing && <ProductImageDialog product={viewing} onClose={() => setViewing(null)} />}
      {adjusting && (
        <StockDialog storeId={store.id} product={adjusting} onClose={() => setAdjusting(null)} onSaved={refresh} />
      )}
      {history && <HistoryDialog storeId={store.id} product={history} onClose={() => setHistory(null)} />}
      {importing && <ImportDialog storeId={store.id} onClose={() => setImporting(false)} onDone={refresh} />}
    </>
  );
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-sm transition-colors",
        on ? "border-brand bg-brand-soft font-medium text-brand" : "border-line-strong bg-surface text-muted hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-8 place-items-center rounded-md text-subtle hover:bg-black/[0.05] hover:text-foreground [&_svg]:size-4"
    >
      {children}
    </button>
  );
}

function MessageRow({ cols, danger, children }: { cols: number; danger?: boolean; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={cols} className={cn("px-4 py-10 text-center", danger ? "text-danger" : "text-muted")}>
        {children}
      </td>
    </tr>
  );
}

// --------------------------------------------------------------- add / edit

const money = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\d+(\.\d{1,2})?$/.test(v), "Enter an amount like 45 or 45.50");
const quantity = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\d+(\.\d{1,3})?$/.test(v), "Enter a number like 10 or 2.5");

const productSchema = z.object({
  name: z.string().trim().min(1, "Enter the product name").max(120),
  category: z.string().trim().max(60),
  barcode: z
    .string()
    .trim()
    .refine((v) => v === "" || /^[0-9A-Za-z\-.]{3,40}$/.test(v), "Letters and numbers only, 3–40 characters"),
  hsn: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{4,8}$/.test(v), "HSN is 4 to 8 digits"),
  unit: z.enum(["PCS", "KG", "LITRE"]),
  sellPrice: money.refine((v) => v !== "", "Enter the selling price"),
  mrp: money,
  costPrice: money,
  gstRate: z.string(),
  openingStock: quantity,
  lowStockLevel: quantity,
  isActive: z.boolean(),
});
type ProductValues = z.infer<typeof productSchema>;

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"]);

function ProductImageDialog({ product, onClose }: { product: Product; onClose: () => void }) {
  const src = mediaUrl(product.imageUrl);
  if (!src) return null;
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={product.name}
      description={[inr(product.sellPrice), product.barcode].filter(Boolean).join(" · ")}
      className="max-w-lg"
    >
      <div className="overflow-hidden rounded-lg border border-line bg-background">
        <Image
          unoptimized
          src={src}
          alt={product.name}
          width={640}
          height={640}
          className="max-h-[65dvh] w-full object-contain"
        />
      </div>
    </Modal>
  );
}

function ProductDialog({
  storeId,
  product,
  categories,
  onClose,
  onSaved,
}: {
  storeId: string;
  product: Product | null;
  categories: Category[];
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ProductValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: product?.name ?? "",
      category: product?.category?.name ?? "",
      barcode: product?.barcode ?? "",
      hsn: product?.hsn ?? "",
      unit: product?.unit ?? "PCS",
      sellPrice: product ? String(num(product.sellPrice)) : "",
      mrp: product?.mrp ? String(num(product.mrp)) : "",
      costPrice: product?.costPrice ? String(num(product.costPrice)) : "",
      gstRate: product ? String(num(product.gstRate)) : "0",
      openingStock: "",
      lowStockLevel: product?.lowStockLevel ? String(num(product.lowStockLevel)) : "",
      isActive: product?.isActive ?? true,
    },
  });
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [removeExistingImage, setRemoveExistingImage] = useState(false);
  const [imageError, setImageError] = useState<string>();

  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  const currentImageUrl = imagePreview ?? (removeExistingImage ? null : mediaUrl(product?.imageUrl));

  function pickImage(file: File | undefined) {
    setImageError(undefined);
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setImageError("Choose a JPG, PNG, WebP or GIF image.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setImageError("Image must be 5 MB or smaller.");
      return;
    }
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setRemoveExistingImage(false);
  }

  function clearImage() {
    setImageError(undefined);
    setImageFile(null);
    setImagePreview(null);
    if (product?.imageUrl) setRemoveExistingImage(true);
  }

  const unit = useWatch({ control, name: "unit" });
  const perUnit = unit === "PCS" ? "per piece" : unit === "KG" ? "per kg" : "per litre";

  async function onSubmit(v: ProductValues) {
    try {
      // Use an existing category with this name, or create it
      let categoryId: string | null = null;
      if (v.category) {
        const found = categories.find((c) => c.name.toLowerCase() === v.category.toLowerCase());
        categoryId = found
          ? found.id
          : (await api<Category>(`/stores/${storeId}/categories`, { method: "POST", body: { name: v.category } })).id;
      }
      const body = {
        name: v.name,
        categoryId,
        barcode: v.barcode || null,
        hsn: v.hsn || null,
        unit: v.unit,
        sellPrice: v.sellPrice,
        mrp: v.mrp || null,
        costPrice: v.costPrice || null,
        gstRate: Number(v.gstRate),
        lowStockLevel: v.lowStockLevel || null,
      };
      const saved = product
        ? await api<Product>(`/stores/${storeId}/products/${product.id}`, {
            method: "PATCH",
            body: { ...body, isActive: v.isActive },
          })
        : await api<Product>(`/stores/${storeId}/products`, {
            method: "POST",
            body: { ...body, ...(v.openingStock ? { openingStock: v.openingStock } : {}) },
          });

      if (imageFile) {
        const form = new FormData();
        form.append("image", imageFile);
        try {
          await api<Product>(`/stores/${storeId}/products/${saved.id}/image`, {
            method: "POST",
            body: form,
          });
        } catch (imgErr) {
          toast.error(`${v.name} saved, but image upload failed: ${(imgErr as Error).message}`);
          await onSaved();
          onClose();
          return;
        }
      } else if (removeExistingImage && product?.imageUrl) {
        try {
          await api<Product>(`/stores/${storeId}/products/${saved.id}/image`, { method: "DELETE" });
        } catch (imgErr) {
          toast.error(`${v.name} saved, but could not remove image: ${(imgErr as Error).message}`);
          await onSaved();
          onClose();
          return;
        }
      }

      toast.success(product ? `${v.name} saved` : `${v.name} added`);
      await onSaved();
      onClose();
    } catch (err) {
      setError("root", { message: (err as Error).message });
    }
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={product ? "Edit product" : "Add product"}
      description="Selling price includes GST, like the price on the pack."
      className="max-w-xl"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2" noValidate>
        <div className="sm:col-span-2">
          <span className="block text-sm font-medium">
            Product image <span className="font-normal text-subtle">(optional)</span>
          </span>
          <div className="mt-1.5 flex items-center gap-3">
            {currentImageUrl ? (
              <div className="size-16 shrink-0 overflow-hidden rounded-lg border border-line bg-background">
                <Image
                  unoptimized
                  src={currentImageUrl}
                  alt={product?.name ?? "Product preview"}
                  width={64}
                  height={64}
                  className="size-full object-cover"
                />
              </div>
            ) : (
              <div className="grid size-16 shrink-0 place-items-center rounded-lg border border-dashed border-line-strong bg-background text-subtle">
                <ImagePlus className="size-5" />
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-sm font-medium hover:bg-black/[0.04]">
                <Upload className="size-3.5" />
                {currentImageUrl ? "Change image" : "Upload image"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="sr-only"
                  onChange={(e) => {
                    pickImage(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              {currentImageUrl && (
                <Button type="button" variant="ghost" size="sm" onClick={clearImage} className="text-danger hover:bg-danger-soft">
                  <Trash2 className="size-3.5" /> Remove
                </Button>
              )}
              <span className="w-full text-xs text-subtle">JPG, PNG, WebP or GIF up to 5 MB.</span>
            </div>
          </div>
          {imageError && <p className="mt-1 text-xs text-danger">{imageError}</p>}
        </div>

        <Field label="Name" error={errors.name?.message} className="sm:col-span-2">
          <Input autoFocus placeholder="e.g. Aashirvaad Atta 5kg" {...register("name")} />
        </Field>
        <Field label="Sold by" error={errors.unit?.message}>
          <Select {...register("unit")}>
            {(Object.keys(UNIT_NAME) as Unit[]).map((u) => (
              <option key={u} value={u}>
                {UNIT_NAME[u]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Category" optional error={errors.category?.message}>
          <Input list="kp-categories" placeholder="Type or pick" {...register("category")} />
        </Field>
        <datalist id="kp-categories">
          {categories.map((c) => (
            <option key={c.id} value={c.name} />
          ))}
        </datalist>

        <Field label={`Selling price (${perUnit})`} error={errors.sellPrice?.message}>
          <Input inputMode="decimal" placeholder="₹" {...register("sellPrice")} />
        </Field>
        <Field label="MRP" optional error={errors.mrp?.message}>
          <Input inputMode="decimal" placeholder="₹" {...register("mrp")} />
        </Field>
        <Field label={`Cost price (${perUnit})`} optional hint="What you pay. Used for profit." error={errors.costPrice?.message}>
          <Input inputMode="decimal" placeholder="₹" {...register("costPrice")} />
        </Field>
        <Field label="GST rate" error={errors.gstRate?.message}>
          <Select {...register("gstRate")}>
            {GST_RATES.map((r) => (
              <option key={r} value={String(r)}>
                {r}%
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Barcode" optional hint="Click here and scan the pack" error={errors.barcode?.message}>
          <Input
            autoComplete="off"
            // A scanner types the code and presses Enter: don't submit the form
            onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
            {...register("barcode")}
          />
        </Field>
        <Field label="HSN code" optional error={errors.hsn?.message}>
          <Input inputMode="numeric" {...register("hsn")} />
        </Field>

        {!product && (
          <Field label="Stock now" optional hint={unit === "PCS" ? "Pieces" : unit === "KG" ? "Kg" : "Litres"} error={errors.openingStock?.message}>
            <Input inputMode="decimal" {...register("openingStock")} />
          </Field>
        )}
        <Field label="Low-stock alert at" optional hint="Warn when stock falls to this" error={errors.lowStockLevel?.message}>
          <Input inputMode="decimal" {...register("lowStockLevel")} />
        </Field>

        {product && (
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" className="size-4 accent-[var(--brand)]" {...register("isActive")} />
            Available for billing
            <span className="text-subtle">(untick to hide it without losing its history)</span>
          </label>
        )}

        <div className="sm:col-span-2">
          <FormError message={errors.root?.message} />
        </div>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Saving…" : product ? "Save" : "Add product"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------- stock adjustment

const REASONS_IN: AdjustmentReason[] = ["STOCK_RECEIVED", "COUNT_CORRECTION", "OTHER"];
const REASONS_OUT: AdjustmentReason[] = ["DAMAGE", "WASTAGE", "EXPIRED", "THEFT", "COUNT_CORRECTION", "OTHER"];

function StockDialog({
  storeId,
  product,
  onClose,
  onSaved,
}: {
  storeId: string;
  product: Product;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const [direction, setDirection] = useState<"in" | "out">("out");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState<AdjustmentReason>("DAMAGE");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const reasons = direction === "in" ? REASONS_IN : REASONS_OUT;
  const n = Number(amount);
  const valid = amount !== "" && n > 0 && (product.unit === "PCS" ? Number.isInteger(n) : /^\d+(\.\d{1,3})?$/.test(amount));
  const after = num(product.stockQty) + (direction === "in" ? n : -n);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return setError(product.unit === "PCS" ? "Enter a whole number of pieces" : "Enter a quantity like 2 or 0.5");
    setSaving(true);
    try {
      await api(`/stores/${storeId}/products/${product.id}/stock-adjustments`, {
        method: "POST",
        body: { qtyChange: direction === "in" ? n : -n, reason, note: note || undefined },
      });
      toast.success(`Stock of ${product.name} is now ${qty(after, product.unit)}`);
      await onSaved();
      onClose();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Adjust stock" description={`${product.name} · now ${qty(product.stockQty, product.unit)}`}>
      <form onSubmit={save} className="space-y-4" noValidate>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Add or remove">
          {(["out", "in"] as const).map((d) => (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={direction === d}
              onClick={() => {
                setDirection(d);
                setReason(d === "in" ? "STOCK_RECEIVED" : "DAMAGE");
              }}
              className={cn(
                "h-10 rounded-lg border text-sm font-medium",
                direction === d ? "border-brand bg-brand-soft text-brand" : "border-line-strong text-muted",
              )}
            >
              {d === "out" ? "Remove stock" : "Add stock"}
            </button>
          ))}
        </div>
        <Field label={`Quantity (${product.unit === "PCS" ? "pieces" : product.unit === "KG" ? "kg" : "litres"})`}>
          <Input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Reason">
          <Select value={reason} onChange={(e) => setReason(e.target.value as AdjustmentReason)}>
            {reasons.map((r) => (
              <option key={r} value={r}>
                {REASON_LABEL[r]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Note" optional>
          <Input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {valid && (
          <p className="text-sm text-muted">
            Stock will be <span className="tabular font-medium text-foreground">{qty(after, product.unit)}</span>
          </p>
        )}
        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------ stock history

const MOVE_LABEL: Record<StockMovement["type"], string> = {
  OPENING: "Opening stock",
  SALE: "Sold",
  SALE_CANCELLED: "Bill cancelled",
  ADJUSTMENT: "Adjusted",
  PURCHASE: "Purchased",
  PURCHASE_CANCELLED: "Purchase cancelled",
  SALE_RETURN: "Returned by customer",
};

function HistoryDialog({ storeId, product, onClose }: { storeId: string; product: Product; onClose: () => void }) {
  const moves = useQuery({
    queryKey: [...pkeys.products(storeId), product.id, "movements"],
    queryFn: () => api<StockMovement[]>(`/stores/${storeId}/products/${product.id}/stock-movements`),
  });
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="Stock history" description={`${product.name} · last 100 changes`} className="max-w-2xl">
      <div className="max-h-[60dvh] overflow-y-auto rounded-lg border border-line">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-background">
            <tr className="text-left text-xs text-subtle">
              <th className="px-3 py-2 font-medium">When</th>
              <th className="px-3 py-2 font-medium">What</th>
              <th className="px-3 py-2 text-right font-medium">Change</th>
              <th className="px-3 py-2 text-right font-medium">Stock after</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {moves.isPending && <MessageRow cols={4}>Loading…</MessageRow>}
            {moves.isError && <MessageRow cols={4} danger>{moves.error.message}</MessageRow>}
            {moves.data?.length === 0 && <MessageRow cols={4}>No stock changes yet.</MessageRow>}
            {moves.data?.map((m) => {
              const change = num(m.qtyChange);
              return (
                <tr key={m.id}>
                  <td className="tabular px-3 py-2 whitespace-nowrap text-muted">{when(m.createdAt)}</td>
                  <td className="px-3 py-2">
                    {MOVE_LABEL[m.type]}
                    {m.saleReturn ? (
                      <span className="text-muted"> · Return #{m.saleReturn.returnNo}</span>
                    ) : (
                      m.sale && <span className="text-muted"> · Bill #{m.sale.billNo}</span>
                    )}
                    {m.purchase && <span className="text-muted"> · Purchase #{m.purchase.purchaseNo}</span>}
                    {m.reason && <span className="text-muted"> · {REASON_LABEL[m.reason]}</span>}
                    {m.note && <div className="text-xs text-subtle">{m.note}</div>}
                    {m.user && <div className="text-xs text-subtle">by {m.user.name}</div>}
                  </td>
                  <td className={cn("tabular px-3 py-2 text-right font-medium", change < 0 ? "text-danger" : "text-brand")}>
                    {change > 0 ? "+" : ""}
                    {qty(change, product.unit)}
                  </td>
                  <td className="tabular px-3 py-2 text-right">{qty(m.balanceAfter, product.unit)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------- import

type ImportResult = { created: number; skipped: { row: number; name: string; reason: string }[] };

function ImportDialog({ storeId, onClose, onDone }: { storeId: string; onClose: () => void; onDone: () => Promise<unknown> }) {
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<{ rows: ImportRow[]; errors: string[]; unknownColumns: string[] } | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function pick(file: File | undefined) {
    setResult(null);
    setError(undefined);
    if (!file) return;
    setFileName(file.name);
    if (!/\.csv$/i.test(file.name)) {
      setParsed(null);
      return setError("Choose a .csv file. In Excel: File → Save As → CSV UTF-8.");
    }
    setParsed(csvToProducts(await file.text()));
  }

  async function upload() {
    if (!parsed?.rows.length) return;
    if (parsed.rows.length > 2000) return setError("Up to 2,000 products per file. Split it into smaller files.");
    setBusy(true);
    setError(undefined);
    try {
      const res = await api<ImportResult>(`/stores/${storeId}/products/import`, {
        method: "POST",
        body: { rows: parsed.rows },
      });
      setResult(res);
      if (res.created) toast.success(`${res.created} products added`);
      await onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function downloadTemplate() {
    const url = URL.createObjectURL(new Blob([IMPORT_TEMPLATE], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "kiranapro-products-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title="Import products"
      description="Add many products at once from a CSV file. Using Excel? Save the sheet as CSV first."
      className="max-w-lg"
    >
      <div className="space-y-4 text-sm">
        <Button variant="outline" size="sm" onClick={downloadTemplate}>
          <Download /> Download template
        </Button>
        <p className="text-muted">
          Needed columns: <b>name</b> and <b>sell_price</b>. Optional: category, barcode, hsn, unit (pcs, kg, litre), mrp,
          cost_price, gst_rate, opening_stock, low_stock_level. Products whose barcode already exists are skipped.
        </p>

        <label className="flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed border-line-strong px-4 py-6 text-center hover:border-brand">
          <Upload className="size-5 text-subtle" />
          <span className="font-medium">{fileName || "Choose a CSV file"}</span>
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
        </label>

        {parsed && !result && (
          <div className="space-y-2">
            <p>
              <b>{parsed.rows.length}</b> products ready to import
              {parsed.errors.length > 0 && <>, <b className="text-danger">{parsed.errors.length}</b> rows have problems</>}.
            </p>
            {parsed.unknownColumns.length > 0 && (
              <p className="text-muted">Ignored columns: {parsed.unknownColumns.join(", ")}</p>
            )}
            {parsed.errors.length > 0 && (
              <ul className="max-h-32 list-disc overflow-y-auto rounded-lg bg-danger-soft py-2 pr-3 pl-7 text-danger">
                {parsed.errors.slice(0, 50).map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {result && (
          <div className="space-y-2">
            <p className="rounded-lg bg-brand-soft px-3 py-2 text-brand">
              {result.created} products added{result.skipped.length > 0 && `, ${result.skipped.length} skipped`}.
            </p>
            {result.skipped.length > 0 && (
              <ul className="max-h-32 list-disc overflow-y-auto pl-5 text-muted">
                {result.skipped.map((s) => (
                  <li key={s.row}>
                    Row {s.row} ({s.name}): {s.reason}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <FormError message={error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            {result ? "Done" : "Cancel"}
          </Button>
          {!result && (
            <Button onClick={upload} disabled={busy || !parsed?.rows.length}>
              {busy ? "Importing…" : `Import ${parsed?.rows.length ?? ""} products`}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
