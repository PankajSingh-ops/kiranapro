"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog } from "radix-ui";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { format } from "date-fns";
import { toast } from "sonner";
import { Plus, Trash2, X } from "lucide-react";
import { ROLE_LABEL } from "@/components/app/app-shell";
import { PageHeader } from "@/components/app/page-header";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { api } from "@/lib/api";
import { keys, useActiveStore, useMe, type Member } from "@/lib/queries";
import type { Role } from "@/lib/session";

export default function StaffPage() {
  const store = useActiveStore();
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);

  const canView = store?.role === "OWNER" || store?.role === "MANAGER";
  const isOwner = store?.role === "OWNER";
  const queryKey = keys.members(store?.id ?? "");

  const members = useQuery({
    queryKey,
    queryFn: () => api<Member[]>(`/stores/${store!.id}/members`),
    enabled: !!store && canView,
  });

  const changeRole = useMutation({
    mutationFn: ({ id, role }: { id: string; role: Role }) =>
      api<Member>(`/stores/${store!.id}/members/${id}`, { method: "PATCH", body: { role } }),
    onSuccess: () => {
      toast.success("Role updated");
      return queryClient.invalidateQueries({ queryKey });
    },
    onError: (err) => toast.error(err.message),
  });

  const remove = useMutation({
    mutationFn: (id: string) =>
      api<void>(`/stores/${store!.id}/members/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Staff member removed");
      return queryClient.invalidateQueries({ queryKey });
    },
    onError: (err) => toast.error(err.message),
  });

  if (!store) return null;
  if (!canView) {
    return (
      <>
        <PageHeader title="Staff" />
        <p className="p-8 text-sm text-muted">Only owners and managers can see staff.</p>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Staff"
        description="People who can log in to this shop, and what they can do."
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus /> Add staff
          </Button>
        }
      />

      <div className="p-6 sm:p-8">
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-line bg-background text-left text-xs text-subtle">
                <th className="px-4 py-2.5 font-medium">Name</th>
                <th className="px-4 py-2.5 font-medium">Email</th>
                <th className="px-4 py-2.5 font-medium">Role</th>
                <th className="px-4 py-2.5 font-medium">Added</th>
                <th className="w-12 px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {members.isPending && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted">
                    Loading…
                  </td>
                </tr>
              )}
              {members.isError && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-danger">
                    {members.error.message}
                  </td>
                </tr>
              )}
              {members.data?.map((m) => {
                const editable = isOwner && m.role !== "OWNER";
                return (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-medium">
                      {m.user.name}
                      {m.user.id === me?.id && <span className="ml-1.5 text-xs font-normal text-subtle">(you)</span>}
                    </td>
                    <td className="px-4 py-3 text-muted">{m.user.email}</td>
                    <td className="px-4 py-3">
                      {editable ? (
                        <Select
                          aria-label={`Role for ${m.user.name}`}
                          value={m.role}
                          disabled={changeRole.isPending}
                          onChange={(e) => changeRole.mutate({ id: m.id, role: e.target.value as Role })}
                          className="h-8 w-32"
                        >
                          <option value="MANAGER">Manager</option>
                          <option value="CASHIER">Cashier</option>
                        </Select>
                      ) : (
                        <span className="rounded-md bg-brand-soft px-2 py-1 text-xs font-medium text-brand">
                          {ROLE_LABEL[m.role]}
                        </span>
                      )}
                    </td>
                    <td className="tabular px-4 py-3 text-muted">{format(new Date(m.createdAt), "d MMM yyyy")}</td>
                    <td className="px-4 py-3 text-right">
                      {editable && (
                        <button
                          aria-label={`Remove ${m.user.name}`}
                          disabled={remove.isPending}
                          onClick={() => {
                            if (confirm(`Remove ${m.user.name} from ${store.name}? They will no longer be able to log in to this shop.`)) {
                              remove.mutate(m.id);
                            }
                          }}
                          className="grid size-8 place-items-center rounded-md text-subtle hover:bg-danger-soft hover:text-danger"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <RoleGuide />
      </div>

      <AddStaffDialog
        open={adding}
        onOpenChange={setAdding}
        storeId={store.id}
        canAddManager={isOwner}
        onAdded={() => queryClient.invalidateQueries({ queryKey })}
      />
    </>
  );
}

function RoleGuide() {
  const roles = [
    { role: "Owner", text: "Everything, including shop settings and removing staff." },
    { role: "Manager", text: "Billing, stock and reports. Can add cashiers." },
    { role: "Cashier", text: "Billing only." },
  ];
  return (
    <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-3">
      {roles.map((r) => (
        <div key={r.role}>
          <dt className="font-medium">{r.role}</dt>
          <dd className="mt-0.5 text-muted">{r.text}</dd>
        </div>
      ))}
    </dl>
  );
}

const addSchema = z.object({
  name: z.string().trim().min(2, "Enter their name"),
  email: z.email("Enter a valid email"),
  password: z.string().refine((v) => v === "" || v.length >= 8, "Use at least 8 characters"),
  role: z.enum(["MANAGER", "CASHIER"]),
});
type AddValues = z.infer<typeof addSchema>;

function AddStaffDialog({
  open,
  onOpenChange,
  storeId,
  canAddManager,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: string;
  canAddManager: boolean;
  onAdded: () => void;
}) {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<AddValues>({
    resolver: zodResolver(addSchema),
    defaultValues: { name: "", email: "", password: "", role: "CASHIER" },
  });

  async function onSubmit({ password, ...values }: AddValues) {
    try {
      await api<Member>(`/stores/${storeId}/members`, {
        method: "POST",
        body: { ...values, ...(password ? { password } : {}) },
      });
      toast.success(`${values.name} added`);
      onAdded();
      reset();
      onOpenChange(false);
    } catch (err) {
      setError("root", { message: (err as Error).message });
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/30" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-line bg-surface p-6 shadow-[0_24px_48px_-12px_rgba(18,20,18,0.3)]">
          <div className="flex items-start justify-between">
            <div>
              <Dialog.Title className="text-lg font-semibold tracking-tight">Add staff</Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-muted">
                They&apos;ll log in with this email and password.
              </Dialog.Description>
            </div>
            <Dialog.Close aria-label="Close" className="grid size-8 place-items-center rounded-md text-subtle hover:bg-black/[0.04]">
              <X className="size-4" />
            </Dialog.Close>
          </div>

          <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
            <Field label="Name" error={errors.name?.message}>
              <Input autoComplete="off" {...register("name")} />
            </Field>
            <Field label="Email" error={errors.email?.message}>
              <Input type="email" autoComplete="off" {...register("email")} />
            </Field>
            <Field
              label="Password"
              hint="Not needed if they already have a KiranaPro account."
              error={errors.password?.message}
            >
              <Input type="password" autoComplete="new-password" {...register("password")} />
            </Field>
            <Field label="Role" error={errors.role?.message}>
              <Select {...register("role")}>
                <option value="CASHIER">Cashier — billing only</option>
                {canAddManager && <option value="MANAGER">Manager — billing, stock, reports</option>}
              </Select>
            </Field>

            {errors.root && (
              <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
                {errors.root.message}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Dialog.Close asChild>
                <Button type="button" variant="outline">Cancel</Button>
              </Dialog.Close>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Adding…" : "Add staff"}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
