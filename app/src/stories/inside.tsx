import React, { useMemo, useState } from "react";
import { FamilyOtpApp, type AppRoute } from "../app/FamilyOtpApp";
import { createSeededAdultVault } from "../state/demoSeeds";
import { FamilyOtpProvider, useFamilyOtp } from "../state/store";
import type { StoredMetadata } from "../storage/vault";

/**
 * Real app data around one page that the router cannot open directly (a page inside a view).
 * Leaving the page carries on in the real app with the same saved data.
 */
export function Inside({ change, children }: { change?: (m: StoredMetadata) => StoredMetadata; children: (onGo: (r: AppRoute) => void) => React.ReactNode }) {
  const [route, setRoute] = useState<AppRoute | null>(null);
  const vault = useMemo(() => {
    const v = createSeededAdultVault();
    if (change) {
      const load = v.loadMetadata.bind(v);
      let first = true;
      v.loadMetadata = async () => {
        const m = await load();
        if (!m || !first) return m;
        first = false;
        const next = change(m);
        await v.saveMetadata(next);
        return next;
      };
    }
    return v;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (route) return <FamilyOtpApp vault={vault} initialRoute={route} mockAuthResult="authenticated" />;
  return (
    <FamilyOtpProvider vault={vault}>
      <Ready>{children(setRoute)}</Ready>
    </FamilyOtpProvider>
  );
}

function Ready({ children }: { children: React.ReactNode }) {
  return useFamilyOtp().ready ? <>{children}</> : null;
}
