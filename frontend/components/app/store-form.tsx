"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

export const storeSchema = z.object({
  name: z.string().trim().min(2, "Enter the shop name"),
  phone: z.string().trim().regex(/^([6-9]\d{9})?$/, "Enter a 10-digit mobile number"),
  address: z.string().trim().max(250),
  city: z.string().trim().max(80),
  state: z.string().trim().max(80),
  pincode: z.string().trim().regex(/^(\d{6})?$/, "Pincode must be 6 digits"),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])?$/, "Not a valid 15-character GST number"),
});
export type StoreValues = z.infer<typeof storeSchema>;

const EMPTY: StoreValues = {
  name: "",
  phone: "",
  address: "",
  city: "",
  state: "",
  pincode: "",
  gstin: "",
};

/** Drops empty optional fields so the API treats them as "not given". */
export function cleanStoreValues(values: StoreValues) {
  return Object.fromEntries(
    Object.entries(values).filter(([key, v]) => key === "name" || v !== ""),
  );
}

export function StoreForm({
  defaultValues,
  submitLabel,
  onSubmit,
}: {
  defaultValues?: Partial<StoreValues>;
  submitLabel: string;
  onSubmit: (values: StoreValues) => Promise<void>;
}) {
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<StoreValues>({
    resolver: zodResolver(storeSchema),
    defaultValues: { ...EMPTY, ...defaultValues },
  });

  async function submit(values: StoreValues) {
    try {
      await onSubmit(values);
      reset(values); // the saved values become the new "unchanged" state
    } catch (err) {
      setError("root", { message: (err as Error).message });
    }
  }

  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-4" noValidate>
      <Field label="Shop name" error={errors.name?.message}>
        <Input placeholder="e.g. Sharma General Store" {...register("name")} />
      </Field>
      <Field label="Shop phone" optional error={errors.phone?.message}>
        <Input type="tel" inputMode="numeric" maxLength={10} {...register("phone")} />
      </Field>
      <Field label="Address" optional error={errors.address?.message}>
        <Input {...register("address")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="City" optional error={errors.city?.message}>
          <Input {...register("city")} />
        </Field>
        <Field label="State" optional error={errors.state?.message}>
          <Input {...register("state")} />
        </Field>
        <Field label="Pincode" optional error={errors.pincode?.message}>
          <Input inputMode="numeric" maxLength={6} {...register("pincode")} />
        </Field>
      </div>
      <Field
        label="GSTIN"
        optional
        hint="Add it if your shop is registered for GST. You can add it later."
        error={errors.gstin?.message}
      >
        <Input className="uppercase" maxLength={15} {...register("gstin")} />
      </Field>

      {errors.root && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          {errors.root.message}
        </p>
      )}

      <Button
        type="submit"
        size="lg"
        disabled={isSubmitting || (!!defaultValues && !isDirty)}
      >
        {isSubmitting ? "Saving…" : submitLabel}
      </Button>
    </form>
  );
}
