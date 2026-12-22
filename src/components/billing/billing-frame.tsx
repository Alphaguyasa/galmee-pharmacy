"use client";

import { useState } from "react";
import { createBillingStore, type FeatureMap } from "@/lib/galmee/billing";
import { BillingProvider } from "@/lib/galmee/use-billing";
import { createClient } from "@/lib/supabase/client";

/** Nothing is on the Plus plan only yet. */
const FEATURES: FeatureMap = {};

/** The pharmacy's subscription state for every signed-in screen, with its last known copy kept on this device. */
export function BillingFrame({ tenantId, children }: { tenantId: string; children: React.ReactNode }) {
  const [store] = useState(() => {
    let storage: Storage | null = null;
    try {
      storage = typeof window === "undefined" ? null : window.localStorage;
    } catch {
      // Private mode or blocked storage: the state is read from the server each time.
    }
    return createBillingStore({ fetchStatus: async () => createClient().rpc("billing_status"), storage, storageKey: `galmee.billing.${tenantId}` });
  });
  return (
    <BillingProvider store={store} features={FEATURES}>
      {children}
    </BillingProvider>
  );
}
