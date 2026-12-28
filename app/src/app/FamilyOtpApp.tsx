/** The app: one route at a time, over the vault. Screens live in ./views. */

import React, { useEffect, useState } from "react";
import { BackHandler } from "react-native";
import { Tone, type AppTheme } from "../design/theme";
import { FirstTimeSetupFlow, type FirstTimeSetupResult } from "../screens/FirstTimeSetupFlow";
import { LookContext, Say, StillContext } from "../ui";
import { FamilyOtpProvider, useFamilyOtp } from "../state/store";
import type { DeviceAuthResult } from "../storage/deviceAuth";
import type { VaultAdapter } from "../storage/vault";
import { HomeView } from "./views/HomeView";
import { LiveBackupView, LiveMessagesView } from "./views/MessagesAndBackupViews";
import {
  LiveApplyUpdateQrView,
  LiveCreateView,
  LiveInviteSlotView,
  LiveJoinQrView,
  LiveMovePhoneView,
  LiveReceiveMoveView,
  LiveRemoteSwapView,
  LiveShowQrView,
  LiveUpdateQrView
} from "./views/PairingViews";
import {
  LiveFoldersView,
  LiveKidSafetyView,
  LivePinGateView,
  LivePrivacyView,
  LiveScopeSettingsView,
  LiveSetPinView,
  LiveSettingsView
} from "./views/SettingsViews";
import { getScopeTitle } from "../design/formatters";
import { LivePickMemberView } from "./views/PickMemberView";
import { LeftBehindView, LiveAddMenuView, OpeningView, StillHereView } from "./views/StartViews";
import { lookFor } from "./views/twins";
import type { AppRoute, StorybookBridge } from "./views/types";
import {
  LiveCheckView,
  LiveMyCodeView,
  LiveOutcomeView,
  LivePracticeDrillView
} from "./views/VerificationViews";

export type { AppRoute, StorybookBridge };

export function FamilyOtpApp({
  vault,
  initialRoute,
  mockAuthResult,
  bridge,
  onThemePrefsChange
}: {
  vault: VaultAdapter;
  initialRoute?: AppRoute;
  /** Optional mock auth outcome ONLY for automated tests / Storybook previews. */
  mockAuthResult?: DeviceAuthResult;
  /** Optional Storybook-only dual-phone QR handoff bridge. */
  bridge?: StorybookBridge;
  /** Optional listener so App.tsx syncs ThemeProvider & StatusBar with saved preferences. */
  onThemePrefsChange?: (prefs: { appearance: AppTheme }) => void;
}) {
  return (
    <FamilyOtpProvider vault={vault}>
      <FamilyOtpRouter
        initialRoute={initialRoute}
        mockAuthResult={mockAuthResult}
        bridge={bridge}
        onThemePrefsChange={onThemePrefsChange}
      />
    </FamilyOtpProvider>
  );
}

function FamilyOtpRouter(props: React.ComponentProps<typeof Routes>) {
  const { meta } = useFamilyOtp();
  return (
    <StillContext.Provider value={Boolean(meta.reduceMotion)}>
      <Routes {...props} />
    </StillContext.Provider>
  );
}

interface RoutesProps {
  initialRoute?: AppRoute;
  mockAuthResult?: DeviceAuthResult;
  bridge?: StorybookBridge;
  onThemePrefsChange?: (prefs: { appearance: AppTheme }) => void;
}

function Routes(props: RoutesProps) {
  const { meta } = useFamilyOtp();
  const [route, setRoute] = useState<AppRoute>(props.initialRoute ?? { name: "home" });
  const look = lookFor("scopeId" in route ? route.scopeId : undefined, meta.scopes);
  return (
    <LookContext.Provider value={look}>
      <RouteScreen {...props} route={route} setRoute={setRoute} />
    </LookContext.Provider>
  );
}

function RouteScreen({
  initialRoute,
  mockAuthResult,
  bridge,
  onThemePrefsChange,
  route,
  setRoute
}: RoutesProps & { route: AppRoute; setRoute: (r: AppRoute) => void }) {
  const { ready, startupMismatch, meta, resolveGhostKeychainKeep, wipeEverything } = useFamilyOtp();

  useEffect(() => {
    if (ready && onThemePrefsChange) {
      const appPref = meta.appearance === "dark" || meta.appearance === "high-contrast" ? meta.appearance : "light";
      onThemePrefsChange({ appearance: appPref });
    }
  }, [ready, meta.appearance, onThemePrefsChange]);

  useEffect(() => {
    if (
      ready &&
      !initialRoute &&
      // The old phone still has to say "This phone is empty".
      route.name !== "move-phone" &&
      // Joining from the welcome screen: setup is only over once they are in.
      route.name !== "join-qr" &&
      startupMismatch === "ok" &&
      !meta.onboarded &&
      meta.scopes.length === 0
    ) {
      setRoute({ name: "onboarding" });
    }
  }, [ready, initialRoute, route.name, startupMismatch, meta.onboarded, meta.scopes.length]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (route.name === "home" || route.name === "onboarding") {
        return false;
      }
      if ("back" in route && route.back) {
        setRoute(route.back);
        return true;
      }
      setRoute({ name: "home" });
      return true;
    });
    return () => sub.remove();
  }, [route]);

  if (!ready) return <OpeningView />;

  // Startup sentinel mismatch recovery (PLAN.md §3.1 — BOTH states handled cleanly!)
  const startFresh = () => {
    void wipeEverything().then(() => setRoute({ name: "onboarding" }));
  };
  if (startupMismatch === "ghost-keychain") {
    return (
      <StillHereView
        onKeep={() => {
          void resolveGhostKeychainKeep().then(() => setRoute({ name: "home" }));
        }}
        onErase={startFresh}
      />
    );
  }

  if (startupMismatch === "missing-keys" && route.name !== "receive-move") {
    return (
      <LeftBehindView
        names={meta.scopes.map(getScopeTitle)}
        // The missing-keys marker stays until a move really brings keys in.
        onMove={() => setRoute({ name: "receive-move" })}
        onErase={startFresh}
      />
    );
  }

  switch (route.name) {
    case "onboarding":
      return <LiveOnboardingView onGo={setRoute} />;
    case "home":
      return <HomeView onGo={setRoute} start={route.at} />;
    case "add-menu":
      return <LiveAddMenuView onGo={setRoute} />;
    case "pick-member":
      return <LivePickMemberView scopeId={route.scopeId} onGo={setRoute} />;
    case "check":
      return <LiveCheckView scopeId={route.scopeId} speakerId={route.speakerId} onGo={setRoute} />;
    case "outcome":
      return (
        <LiveOutcomeView
          matched={route.matched}
          hungUp={route.hungUp}
          scopeId={route.scopeId}
          speakerId={route.speakerId}
          onGo={setRoute}
        />
      );
    case "my-code":
      {
      const back = route.back;
      return <LiveMyCodeView scopeId={route.scopeId} onGo={setRoute} onBack={back ? () => setRoute(back) : undefined} />;
    }
    case "scope-settings":
      return (
        <LiveScopeSettingsView
          scopeId={route.scopeId}
          onGo={setRoute}
          mockAuthResult={mockAuthResult}
        />
      );
    case "create":
      return <LiveCreateView onGo={setRoute} />;
    case "invite-slot":
      return (
        <LiveInviteSlotView
          scopeId={route.scopeId}
          onGo={setRoute}
          mockAuthResult={mockAuthResult}
        />
      );
    case "show-qr":
      return (
        <LiveShowQrView
          qr={route.qr}
          label={route.label}
          onGo={setRoute}
          mockAuthResult={mockAuthResult}
          bridge={bridge}
        />
      );
    case "update-qr":
      return (
        <LiveUpdateQrView
          scopeId={route.scopeId}
          onGo={setRoute}
          mockAuthResult={mockAuthResult}
        />
      );
    case "apply-update-qr":
      return <LiveApplyUpdateQrView scopeId={route.scopeId} onGo={setRoute} />;
    case "join-qr":
      return <LiveJoinQrView back={route.back} onGo={setRoute} bridge={bridge} />;
    case "remote-swap":
      return <LiveRemoteSwapView prefill={route.prefill} replaces={route.replaces} onGo={setRoute} bridge={bridge} />;
    case "move-phone":
      return (
        <LiveMovePhoneView
          onGo={setRoute}
          mockAuthResult={mockAuthResult}
          bridge={bridge}
        />
      );
    case "receive-move":
      return <LiveReceiveMoveView onGo={setRoute} bridge={bridge} />;
    case "messages":
      return <LiveMessagesView onGo={setRoute} />;
    case "backup":
      return (
        <LiveBackupView
          scopeId={route.scopeId}
          speakerId={route.speakerId}
          back={route.back}
          onGo={setRoute}
          mockAuthResult={mockAuthResult}
        />
      );
    case "settings":
      return <LiveSettingsView onGo={setRoute} mockAuthResult={mockAuthResult} />;
    case "set-pin":
      return <LiveSetPinView after={route.after} back={route.back} onGo={setRoute} />;
    case "pin-gate":
      return <LivePinGateView next={route.next} onGo={setRoute} />;
    case "folders":
      return <LiveFoldersView back={route.back} onGo={setRoute} />;
    case "privacy":
      return <LivePrivacyView back={route.back} onGo={setRoute} />;
    case "practice-drill":
      return <LivePracticeDrillView onGo={setRoute} />;
    case "kid-safety":
      return <LiveKidSafetyView onGo={setRoute} />;
  }
}

function LiveOnboardingView({ onGo }: { onGo: (r: AppRoute) => void }) {
  const { meta, createScope, setDefaultDisplayName, completeOnboarding, hasParentPin, setChildMode } =
    useFamilyOtp();
  const [setupError, setSetupError] = React.useState<string | null>(null);

  const handleFinish = async (res: FirstTimeSetupResult) => {
    try {
      setSetupError(null);
      if (res.myName.trim()) {
        await setDefaultDisplayName(res.myName.trim());
      }

      let nextRoute: AppRoute = { name: "home" };

      if (res.openPairingAfter && res.pairMode === "remote" && res.kind === "pair") {
        // Preserve every FTUE choice by prefilling the real 10-min X25519 swap!
        nextRoute = {
          name: "remote-swap",
          prefill: {
            myName: res.myName.trim(),
            peerName: res.otherMembers[0]?.name,
            myPresetId: res.myPresetId,
            theirPresetId: res.otherMembers[0]?.presetId,
            periodSeconds: res.periodSeconds
          }
        };
      } else if (res.otherMembers.length > 0 && (res.openPairingAfter || meta.scopes.length === 0)) {
        const created = await createScope({
          kind: res.kind,
          sharedName: res.sharedName,
          periodSeconds: res.periodSeconds,
          myName: res.myName.trim() || "Me",
          myPresetId: res.myPresetId,
          otherMembers: res.otherMembers
        });
        if (res.openPairingAfter) {
          nextRoute =
            res.kind === "group"
              ? { name: "invite-slot", scopeId: created.scopeId }
              : {
                  name: "show-qr",
                  scopeId: created.scopeId,
                  qr: created.pairingQr,
                  label: res.otherMembers[0]?.name
                };
        }
      }

      await completeOnboarding();

      if (res.enableChildMode) {
        if (hasParentPin) {
          await setChildMode(true);
        } else {
          // Finish pairing first so Back never traps the user inside Child Mode Home mid-setup!
          onGo({ name: "set-pin", after: nextRoute, back: nextRoute });
          return;
        }
      }

      onGo(nextRoute);
    } catch (e) {
      setSetupError(
        e instanceof Error
          ? e.message
          : "That didn’t save. Check the names and try again."
      );
    }
  };

  return (
    <Tone tone="board" style={{ flex: 1 }}>
      <FirstTimeSetupFlow
        mode="live"
        defaultName={meta.defaultDisplayName ?? ""}
        onComplete={(res) => {
          void handleFinish(res);
        }}
        onJoinQr={() => {
          onGo({ name: "join-qr", back: { name: "onboarding" } });
        }}
        onPracticeDrill={() => {
          void completeOnboarding();
          onGo({ name: "practice-drill" });
        }}
        onSkipToHome={() => {
          void completeOnboarding();
          onGo({ name: "home" });
        }}
      />
      {setupError ? <Say kind="alert">{setupError}</Say> : null}
    </Tone>
  );
}
