"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Logo } from "@/components/site/logo";
import { SessionGate } from "@/components/app/session-gate";
import { cleanStoreValues, StoreForm } from "@/components/app/store-form";
import { api } from "@/lib/api";
import { keys, type Store } from "@/lib/queries";
import { useCurrentStore } from "@/lib/session";

export default function OnboardingPage() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="px-5 py-5 sm:px-8">
        <Link href="/" aria-label="KiranaPro home" className="inline-block">
          <Logo />
        </Link>
      </header>
      <SessionGate requireStore={false}>
        <CreateStore />
      </SessionGate>
    </div>
  );
}

function CreateStore() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const setStoreId = useCurrentStore((s) => s.setStoreId);

  return (
    <main className="mx-auto w-full max-w-xl px-5 pt-10 pb-20 sm:pt-16">
      <p className="text-[13px] font-medium text-brand">Step 2 of 2</p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">Tell us about your shop</h1>
      <p className="mt-1.5 text-sm text-muted">
        Only the name is needed now. These details are printed on your bills.
      </p>

      <div className="mt-8 rounded-xl border border-line bg-surface p-6">
        <StoreForm
          submitLabel="Create shop"
          onSubmit={async (values) => {
            const store = await api<Store>("/stores", {
              method: "POST",
              body: cleanStoreValues(values),
            });
            setStoreId(store.id);
            await queryClient.invalidateQueries({ queryKey: keys.me });
            router.replace("/dashboard");
          }}
        />
      </div>
    </main>
  );
}
