import React, { useMemo } from "react";
import { FamilyOtpApp, type AppRoute } from "../app/FamilyOtpApp";
import { createSeededAdultVault, createSeededChildVault } from "../state/demoSeeds";
import { MemoryVaultAdapter, type StoredMetadata } from "../storage/vault";

/**
 * Puts the real app on screen at a given route, with real codes. Stories use this instead of a
 * mock-up of a screen, so what you approve in Storybook is what ships.
 */
export function Live({
  route,
  phone = "adult",
  change,
  auth = "authenticated"
}: {
  route?: AppRoute;
  phone?: "adult" | "child" | "new";
  /** Adjust the saved data before the app starts */
  change?: (m: StoredMetadata) => StoredMetadata;
  auth?: React.ComponentProps<typeof FamilyOtpApp>["mockAuthResult"];
}) {
  const vault = useMemo(() => {
    const v = phone === "adult" ? createSeededAdultVault() : phone === "child" ? createSeededChildVault() : new MemoryVaultAdapter();
    if (!change) return v;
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
    return v;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone]);
  return <FamilyOtpApp vault={vault} initialRoute={route} mockAuthResult={auth} />;
}
