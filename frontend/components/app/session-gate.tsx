"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { refreshAccessToken } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { useAuth } from "@/lib/session";

/**
 * Wraps pages that need a logged-in user.
 * On a fresh page load the access token is gone (it is kept in memory only),
 * so we try the refresh cookie first, then load the user.
 */
export function SessionGate({
  requireStore,
  children,
}: {
  requireStore: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const token = useAuth((s) => s.accessToken);
  const me = useMe();

  useEffect(() => {
    if (token) return;
    let cancelled = false;
    refreshAccessToken().then((t) => {
      if (!cancelled && !t) router.replace("/login");
    });
    return () => {
      cancelled = true;
    };
  }, [token, router]);

  const noStores = me.data && me.data.stores.length === 0;

  useEffect(() => {
    if (me.isError) router.replace("/login");
    else if (requireStore && noStores) router.replace("/onboarding");
  }, [me.isError, requireStore, noStores, router]);

  const ready = !!token && !!me.data && !(requireStore && noStores);

  return (
    <>
      {!ready && (
        <div className="flex flex-1 items-center justify-center" aria-busy="true">
          <div className="flex items-center gap-3 text-sm text-muted">
            <span className="size-4 animate-spin rounded-full border-2 border-line-strong border-t-brand" />
            Loading your shop…
          </div>
        </div>
      )}
      <div className={ready ? "contents" : "hidden"} aria-hidden={!ready || undefined}>
        {children}
      </div>
    </>
  );
}
