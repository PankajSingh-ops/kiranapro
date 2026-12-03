"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader } from "@/components/app/page-header";
import { StoreForm, type StoreValues } from "@/components/app/store-form";
import { api } from "@/lib/api";
import { keys, useActiveStore, type Store } from "@/lib/queries";

export default function SettingsPage() {
  const active = useActiveStore();
  const queryClient = useQueryClient();
  const store = useQuery({
    queryKey: keys.store(active?.id ?? ""),
    queryFn: () => api<Store>(`/stores/${active!.id}`),
    enabled: !!active,
  });

  if (active && active.role !== "OWNER") {
    return (
      <>
        <PageHeader title="Shop settings" />
        <p className="p-8 text-sm text-muted">Only the shop owner can change these settings.</p>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Shop settings" description="These details are printed on your bills." />
      <div className="max-w-2xl p-6 sm:p-8">
        {store.data ? (
          <StoreForm
            // Remount when switching shops so the form shows the right values
            key={store.data.id}
            submitLabel="Save changes"
            defaultValues={toFormValues(store.data)}
            onSubmit={async (values) => {
              const updated = await api<Store>(`/stores/${store.data.id}`, {
                method: "PATCH",
                body: values,
              });
              queryClient.setQueryData(keys.store(updated.id), updated);
              await queryClient.invalidateQueries({ queryKey: keys.me });
              toast.success("Shop details saved");
            }}
          />
        ) : store.isError ? (
          <p className="text-sm text-danger">{store.error.message}</p>
        ) : (
          <p className="text-sm text-muted">Loading…</p>
        )}
      </div>
    </>
  );
}

function toFormValues(s: Store): StoreValues {
  return {
    name: s.name,
    phone: s.phone ?? "",
    address: s.address ?? "",
    city: s.city ?? "",
    state: s.state ?? "",
    pincode: s.pincode ?? "",
    gstin: s.gstin ?? "",
  };
}
