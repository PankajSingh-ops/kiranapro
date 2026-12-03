"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Role = "OWNER" | "MANAGER" | "CASHIER";

export type StoreSummary = {
  id: string;
  name: string;
  city: string | null;
  role: Role;
};

export type Me = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  stores: StoreSummary[];
};

/**
 * The access token lives only in memory (never in localStorage), so a
 * malicious script can't read it from storage. The long-lived refresh token
 * is an httpOnly cookie that JavaScript cannot see at all.
 */
type AuthState = {
  accessToken: string | null;
  setAccessToken: (token: string | null) => void;
};

export const useAuth = create<AuthState>()((set) => ({
  accessToken: null,
  setAccessToken: (accessToken) => set({ accessToken }),
}));

/** Which store the user last worked in. Remembered across visits. */
type StoreState = {
  storeId: string | null;
  setStoreId: (id: string | null) => void;
};

export const useCurrentStore = create<StoreState>()(
  persist(
    (set) => ({
      storeId: null,
      setStoreId: (storeId) => set({ storeId }),
    }),
    { name: "kp-store" },
  ),
);
