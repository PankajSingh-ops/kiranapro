"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { useAuth, useCurrentStore, type Me, type Role } from "./session";
import type { Category } from "./types";

export type Store = {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  gstin: string | null;
  role: Role;
};

export type Member = {
  id: string;
  role: Role;
  createdAt: string;
  user: { id: string; name: string; email: string; phone: string | null };
};

export const keys = {
  me: ["me"] as const,
  store: (id: string) => ["store", id] as const,
  members: (id: string) => ["store", id, "members"] as const,
};

export function useMe() {
  const token = useAuth((s) => s.accessToken);
  return useQuery({
    queryKey: keys.me,
    queryFn: () => api<Me>("/auth/me"),
    enabled: !!token,
  });
}

/** The store picked in the switcher, falling back to the user's first store. */
export function useActiveStore() {
  const { data: me } = useMe();
  const storeId = useCurrentStore((s) => s.storeId);
  const stores = me?.stores ?? [];
  return stores.find((s) => s.id === storeId) ?? stores[0] ?? null;
}

// ---------------------------------------------------------------- Phase 1

export const pkeys = {
  products: (storeId: string) => ["store", storeId, "products"] as const,
  categories: (storeId: string) => ["store", storeId, "categories"] as const,
  sales: (storeId: string) => ["store", storeId, "sales"] as const,
  reports: (storeId: string) => ["store", storeId, "reports"] as const,
  customers: (storeId: string) => ["store", storeId, "customers"] as const,
  suppliers: (storeId: string) => ["store", storeId, "suppliers"] as const,
  purchases: (storeId: string) => ["store", storeId, "purchases"] as const,
  expenses: (storeId: string) => ["store", storeId, "expenses"] as const,
  cashbook: (storeId: string) => ["store", storeId, "cashbook"] as const,
  returns: (storeId: string) => ["store", storeId, "returns"] as const,
};

export function useCategories(storeId: string | undefined) {
  return useQuery({
    queryKey: pkeys.categories(storeId ?? ""),
    queryFn: () => api<Category[]>(`/stores/${storeId}/categories`),
    enabled: !!storeId,
  });
}

/** Owners and managers manage products, stock and reports. */
export const canManage = (role: Role | undefined) => role === "OWNER" || role === "MANAGER";
