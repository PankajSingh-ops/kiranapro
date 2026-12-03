import { Suspense } from "react";
import { AppShell } from "@/components/app/app-shell";
import { PrintHost } from "@/components/app/receipt";
import { SessionGate } from "@/components/app/session-gate";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionGate requireStore>
      <AppShell>
        {/* Pages here read the clock (today's sales, dates) and the user's
            data, so they render in the browser, not at build time */}
        <Suspense fallback={null}>{children}</Suspense>
      </AppShell>
      <PrintHost />
    </SessionGate>
  );
}
