"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { DropdownMenu } from "radix-ui";
import { useQueryClient } from "@tanstack/react-query";
import {
  BarChart3,
  BookOpen,
  Check,
  Contact,
  ChevronsUpDown,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PackagePlus,
  Plus,
  ReceiptText,
  ScrollText,
  Settings,
  Truck,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/site/logo";
import { api } from "@/lib/api";
import { useActiveStore, useMe } from "@/lib/queries";
import { useAuth, useCurrentStore, type Role } from "@/lib/session";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  roles?: Role[];
  soon?: boolean;
};

const NAV: NavItem[] = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboard },
  { href: "/dashboard/billing", label: "Billing", icon: ReceiptText },
  { href: "/dashboard/bills", label: "Bills", icon: ScrollText },
  { href: "/dashboard/customers", label: "Customers & udhaar", icon: Contact },
  { href: "/dashboard/products", label: "Products", icon: Package },
  { href: "/dashboard/purchases", label: "Purchases", icon: PackagePlus, roles: ["OWNER", "MANAGER"] },
  { href: "/dashboard/suppliers", label: "Suppliers", icon: Truck, roles: ["OWNER", "MANAGER"] },
  { href: "/dashboard/expenses", label: "Expenses", icon: Wallet },
  { href: "/dashboard/cashbook", label: "Cash book", icon: BookOpen, roles: ["OWNER", "MANAGER"] },
  { href: "/dashboard/reports", label: "Reports", icon: BarChart3, roles: ["OWNER", "MANAGER"] },
  { href: "/dashboard/staff", label: "Staff", icon: Users, roles: ["OWNER", "MANAGER"] },
  { href: "/dashboard/settings", label: "Shop settings", icon: Settings, roles: ["OWNER"] },
];

export const ROLE_LABEL: Record<Role, string> = {
  OWNER: "Owner",
  MANAGER: "Manager",
  CASHIER: "Cashier",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const store = useActiveStore();

  const items = NAV.filter((i) => !i.roles || (store && i.roles.includes(store.role)));

  const sidebar = (
    <div className="flex h-full flex-col gap-4 p-3">
      <div className="px-2 pt-1">
        <Link href="/dashboard" onClick={() => setOpen(false)}>
          <Logo />
        </Link>
      </div>
      <StoreSwitcher />
      <nav className="flex-1 space-y-0.5">
        {items.map(({ href, label, icon: Icon, soon }) => {
          const active = pathname === href || (href !== "/dashboard" && pathname.startsWith(`${href}/`));
          if (soon) {
            return (
              <span
                key={href}
                className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-subtle"
                title="Coming soon"
              >
                <Icon className="size-4" />
                {label}
                <span className="ml-auto rounded bg-black/[0.05] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide">
                  Soon
                </span>
              </span>
            );
          }
          return (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors",
                active
                  ? "bg-surface font-medium text-foreground shadow-[0_0_0_1px_var(--line)]"
                  : "text-muted hover:bg-black/[0.04] hover:text-foreground",
              )}
            >
              <Icon className={cn("size-4", active && "text-brand")} />
              {label}
            </Link>
          );
        })}
      </nav>
      <UserMenu />
    </div>
  );

  return (
    <div className="flex min-h-full flex-1">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 border-r border-line lg:block">
        {sidebar}
      </aside>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            aria-label="Close menu"
            className="absolute inset-0 bg-black/30"
            onClick={() => setOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 w-64 border-r border-line bg-background">
            {sidebar}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center gap-3 border-b border-line px-4 lg:hidden">
          <button
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((v) => !v)}
            className="grid size-9 place-items-center rounded-md hover:bg-black/[0.04]"
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
          <Logo />
        </header>
        <main className="flex-1 bg-surface lg:m-2 lg:ml-0 lg:rounded-xl lg:border lg:border-line">
          {children}
        </main>
      </div>
    </div>
  );
}

const menuContent =
  "z-50 min-w-56 rounded-lg border border-line bg-surface p-1 text-sm shadow-[0_12px_32px_-12px_rgba(18,20,18,0.25)]";
const menuItem =
  "flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 outline-none data-highlighted:bg-black/[0.05]";

function StoreSwitcher() {
  const { data: me } = useMe();
  const active = useActiveStore();
  const setStoreId = useCurrentStore((s) => s.setStoreId);
  const router = useRouter();
  if (!me || !active) return null;

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="flex w-full items-center gap-2.5 rounded-lg border border-line bg-surface px-2.5 py-2 text-left outline-none hover:border-line-strong focus-visible:border-brand">
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-brand-soft text-xs font-semibold text-brand">
          {active.name.slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{active.name}</span>
          <span className="block text-xs text-subtle">{ROLE_LABEL[active.role]}</span>
        </span>
        <ChevronsUpDown className="size-4 text-subtle" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="start" sideOffset={6} className={menuContent}>
          <DropdownMenu.Label className="px-2.5 py-1.5 text-xs text-subtle">Your shops</DropdownMenu.Label>
          {me.stores.map((s) => (
            <DropdownMenu.Item
              key={s.id}
              className={menuItem}
              onSelect={() => {
                setStoreId(s.id);
                router.push("/dashboard");
              }}
            >
              <span className="min-w-0 flex-1 truncate">{s.name}</span>
              {s.id === active.id && <Check className="size-4 text-brand" />}
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item className={menuItem} onSelect={() => router.push("/onboarding")}>
            <Plus className="size-4 text-subtle" /> Add another shop
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function UserMenu() {
  const { data: me } = useMe();
  const router = useRouter();
  const queryClient = useQueryClient();
  const setAccessToken = useAuth((s) => s.setAccessToken);
  if (!me) return null;

  async function logout() {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    setAccessToken(null);
    queryClient.clear();
    router.replace("/login");
  }

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left outline-none hover:bg-black/[0.04] focus-visible:bg-black/[0.04]">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-foreground text-xs font-medium text-background">
          {initials(me.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{me.name}</span>
          <span className="block truncate text-xs text-subtle">{me.email}</span>
        </span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content side="top" align="start" sideOffset={6} className={menuContent}>
          <DropdownMenu.Item className={menuItem} onSelect={logout}>
            <LogOut className="size-4 text-subtle" /> Log out
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}
