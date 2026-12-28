import React, { useEffect, useRef, useState } from "react";
import { AppState, BackHandler, Linking } from "react-native";
import { extractGroupInviteToken } from "../core/groupInvite";
import { getScopeTitle } from "../design/formatters";
import { type AppearanceSetting } from "../design/theme";
import { FamilyOtpProvider, useFamilyOtp } from "../state/store";
import type { DeviceAuthResult } from "../storage/deviceAuth";
import { CURRENT_TERMS_VERSION, type VaultAdapter } from "../storage/vault";
import { failedLately } from "../app/views/checking/failures";
import { AddPersonView } from "./AddPersonView";
import { BackupView } from "./BackupView";
import { CheckView, WhoMadeThisCallView } from "./CheckView";
import { ChildModeView } from "./ChildModeView";
import { GroupDetailView, GroupEditorView, JoinGroupView } from "./GroupView";
import { HomeView } from "./HomeView";
import { LostPhoneBlockedView, LostPhoneConfirmView, LostPhoneSureView } from "./LostPhoneView";
import { MessagesView } from "./MessagesView";
import { MoveNewPhoneView, MoveOldPhoneView } from "./MoveView";
import { MyCodesListView, MySingleCodeView } from "./MyCodeView";
import { PersonView } from "./PersonView";
import { PracticeView } from "./PracticeView";
import {
  ClockCheckView,
  KidSafetyGuideView,
  ParentPinGateView,
  PrivacyInfoView,
  SettingsView,
  SetParentPinView,
  TermsView
} from "./SettingsView";
import type { V2Route } from "./types";
import { AppLockGate, GhostKeychainScreen, HowItWorksView, MissingKeysScreen, OpeningScreen, StorageErrorScreen, WelcomeView } from "./WelcomeAndRecovery";

export function FamilyOtpV2App({
  vault,
  initialRoute,
  mockAuthResult,
  onAppearanceChange
}: {
  vault: VaultAdapter;
  initialRoute?: V2Route;
  mockAuthResult?: DeviceAuthResult;
  onAppearanceChange?: (pref: AppearanceSetting) => void;
}) {
  return (
    <FamilyOtpProvider vault={vault}>
      <Router
        initialRoute={initialRoute}
        mockAuthResult={mockAuthResult}
        onAppearanceChange={onAppearanceChange}
      />
    </FamilyOtpProvider>
  );
}

function Router({
  initialRoute,
  mockAuthResult,
  onAppearanceChange
}: {
  initialRoute?: V2Route;
  mockAuthResult?: DeviceAuthResult;
  onAppearanceChange?: (pref: AppearanceSetting) => void;
}) {
  const {
    ready,
    startupMismatch,
    storageError,
    retryHydrate,
    meta,
    people,
    groups,
    nowSec,
    hasParentPin,
    setChildMode,
    completeOnboarding,
    acceptTerms,
    blockLostPhone,
    removePerson,
    resolveGhostKeychainKeep,
    wipeEverything
  } = useFamilyOtp();

  const [route, setRoute] = useState<V2Route>(initialRoute ?? { name: "home" });
  // Start unlocked if user toggles App Lock ON inside Settings; lock automatically on cold start when already enabled!
  const [unlocked, setUnlocked] = useState(false);
  const [showAllCodes, setShowAllCodes] = useState(false);
  const [myCodesUnlocked, setMyCodesUnlocked] = useState(false);
  const prevLockEnabledRef = useRef<boolean | null>(null);

  useEffect(() => {
    if (!ready) return;
    if (prevLockEnabledRef.current === null) {
      prevLockEnabledRef.current = Boolean(meta.appLockEnabled);
      return;
    }
    if (!prevLockEnabledRef.current && meta.appLockEnabled) {
      // User just turned App Lock ON inside Settings — keep them in Settings until next background/relaunch.
      setUnlocked(true);
    }
    prevLockEnabledRef.current = Boolean(meta.appLockEnabled);
  }, [ready, meta.appLockEnabled]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "background" || next === "inactive") {
        setShowAllCodes(false);
        setMyCodesUnlocked(false);
      }
      if (next === "background") {
        setUnlocked(false);
        if (meta.childMode) {
          setRoute({ name: "child" });
        }
      }
    });
    return () => sub.remove();
  }, [meta.childMode]);

  useEffect(() => {
    if (ready && onAppearanceChange) {
      onAppearanceChange((meta.appearance ?? "system") as AppearanceSetting);
    }
  }, [ready, meta.appearance, onAppearanceChange]);

  // Offline familyotp:// deep-link handler for 10-min shared group invites
  const initialUrlCheckedRef = useRef(false);
  const routeNameRef = useRef(route.name);
  routeNameRef.current = route.name;
  const childModeRef = useRef(meta.childMode);
  childModeRef.current = meta.childMode;

  useEffect(() => {
    if (!ready) return;
    const handleUrl = (url: string | null | undefined) => {
      if (!url || !/^familyotp:\/\//i.test(url)) return;
      if (childModeRef.current) return;
      // Never interrupt active pairing, transfer, or PIN flows
      const cur = routeNameRef.current;
      if (
        cur === "add" ||
        cur === "move-old" ||
        cur === "move-new" ||
        cur === "set-pin" ||
        cur === "pin-gate"
      ) {
        return;
      }
      try {
        if (!extractGroupInviteToken(url)) return;
      } catch {
        // Still route to JoinGroupView so user sees the friendly ambiguity error
      }
      setRoute({ name: "join-group", initialRaw: url });
    };
    if (!initialUrlCheckedRef.current) {
      initialUrlCheckedRef.current = true;
      void Linking.getInitialURL().then(handleUrl).catch(() => undefined);
    }
    const sub = Linking.addEventListener("url", (event) => handleUrl(event.url));
    return () => sub.remove();
  }, [ready]);

  useEffect(() => {
    if (
      ready &&
      !initialRoute &&
      startupMismatch === "ok" &&
      meta.termsAcceptedVersion !== CURRENT_TERMS_VERSION &&
      route.name !== "welcome" &&
      route.name !== "terms" &&
      route.name !== "privacy"
    ) {
      const hasExisting = Boolean(meta.onboarded || people.length > 0);
      setRoute({ name: "welcome", initialStep: hasExisting ? 4 : 0 });
    }
  }, [ready, initialRoute, startupMismatch, meta.termsAcceptedVersion, meta.onboarded, people.length, route.name]);

  const appLocked = Boolean(meta.appLockEnabled && !unlocked && !meta.childMode);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (appLocked) return true;
      if (route.name === "home" || route.name === "welcome" || route.name === "child") {
        return false;
      }
      if (route.name === "edit-group" || route.name === "new-group") {
        setRoute(
          meta.childMode
            ? { name: "settings" }
            : route.name === "edit-group"
              ? { name: "group", groupId: route.groupId }
              : { name: "home" }
        );
      } else if (
        route.name === "who-called" ||
        route.name === "check" ||
        route.name === "lost-confirm" ||
        route.name === "backup"
      ) {
        setRoute({ name: "person", personId: route.personId });
      } else if (route.name === "messages") {
        if (route.personId) setRoute({ name: "person", personId: route.personId });
        else if (route.groupId) setRoute({ name: "group", groupId: route.groupId });
        else setRoute(meta.childMode ? { name: "child" } : { name: "home" });
      } else if (route.name === "my-code") {
        setRoute(route.back ?? { name: "my-codes" });
      } else if (route.name === "clock") {
        setRoute(route.back ?? { name: "settings" });
      } else if (
        route.name === "move-old" ||
        route.name === "how-it-works" ||
        route.name === "kid-safety"
      ) {
        setRoute({ name: "settings" });
      } else if (route.name === "terms" || route.name === "privacy") {
        setRoute(route.back ?? { name: "settings" });
      } else if (route.name === "set-pin" || route.name === "pin-gate") {
        setRoute(route.back);
      } else {
        setRoute(meta.childMode ? { name: "child" } : { name: "home" });
      }
      return true;
    });
    return () => sub.remove();
  }, [route, meta.childMode, appLocked]);

  if (!ready) return <OpeningScreen />;

  const startFresh = () => {
    void wipeEverything().then(() => setRoute({ name: "welcome" }));
  };

  if (storageError) {
    return (
      <StorageErrorScreen
        message={storageError}
        onRetry={retryHydrate}
        onErase={startFresh}
      />
    );
  }

  if (startupMismatch === "ghost-keychain") {
    return (
      <GhostKeychainScreen
        onKeep={() => void resolveGhostKeychainKeep().then(() => setRoute({ name: "home" }))}
        onErase={startFresh}
      />
    );
  }
  if (startupMismatch === "missing-keys" && route.name !== "move-new") {
    const names = [
      ...people.map((p) => p.name),
      ...groups.filter((g) => g.sharedCodeEnabled).map((g) => `${g.name} (group)`),
      ...meta.scopes.map(getScopeTitle)
    ];
    return (
      <MissingKeysScreen
        names={names}
        onMove={() => setRoute({ name: "move-new" })}
        onErase={startFresh}
      />
    );
  }

  if (meta.appLockEnabled && !unlocked && !meta.childMode) {
    return <AppLockGate mockAuthResult={mockAuthResult} onUnlocked={() => setUnlocked(true)} />;
  }

  const goHome = () => setRoute(meta.childMode ? { name: "child" } : { name: "home" });
  const renderHome = () => (
    <HomeView
      showAllCodes={showAllCodes}
      onSetShowAllCodes={setShowAllCodes}
      mockAuthResult={mockAuthResult}
      onOpenPerson={(p) =>
        setRoute(
          p.status === "blocked"
            ? { name: "lost-sure", personId: p.id }
            : { name: "person", personId: p.id }
        )
      }
      onOpenGroup={(g) => setRoute({ name: "group", groupId: g.id })}
      onOpenMyCodes={() => setRoute({ name: "my-codes" })}
      onAddSomeone={() => setRoute({ name: "add", initialTab: "mine" })}
      onMoveOldPhone={() => setRoute({ name: "move-new" })}
      onPractice={() => setRoute({ name: "practice" })}
      onNewGroup={() => setRoute({ name: "new-group" })}
      onJoinGroup={() => setRoute({ name: "join-group" })}
      onOpenSettings={() => setRoute({ name: "settings" })}
    />
  );

  // Child Mode overrides home route cleanly
  if (meta.childMode && route.name === "home") {
    return (
      <ChildModeView
        onOpenSettings={() =>
          setRoute({ name: "pin-gate", next: { name: "settings" }, back: { name: "child" } })
        }
      />
    );
  }

  switch (route.name) {
    case "welcome":
      return (
        <WelcomeView
          initialStep={route.initialStep ?? 0}
          isTermsUpdate={Boolean(meta.termsAcceptedVersion && meta.termsAcceptedVersion !== CURRENT_TERMS_VERSION)}
          onAcceptTerms={() => {
            void acceptTerms()
              .then(() => completeOnboarding())
              .then(() => setRoute(meta.childMode ? { name: "child" } : { name: "home" }));
          }}
          onPractice={() => setRoute({ name: "practice" })}
          onOpenTerms={() => setRoute({ name: "terms", back: { name: "welcome", initialStep: 4 } })}
          onOpenPrivacy={() => setRoute({ name: "privacy", back: { name: "welcome", initialStep: 4 } })}
        />
      );
    case "how-it-works":
      return (
        <HowItWorksView
          onBack={() => setRoute({ name: "settings" })}
          onPractice={() => setRoute({ name: "practice" })}
        />
      );
    case "home":
      return renderHome();
    case "child":
      return (
        <ChildModeView
          onOpenSettings={() =>
            setRoute({ name: "pin-gate", next: { name: "settings" }, back: { name: "child" } })
          }
        />
      );
    case "person": {
      const p = people.find((x) => x.id === route.personId);
      if (!p) return renderHome();
      return (
        <PersonView
          key={p.id}
          person={p}
          myCodesUnlocked={myCodesUnlocked}
          onBack={goHome}
          onCheck={() =>
            setRoute(
              failedLately(p.name, nowSec, p.id)
                ? { name: "who-called", personId: p.id }
                : { name: "check", personId: p.id }
            )
          }
          onProveItsMe={() => setRoute({ name: "my-code", personId: p.id, back: { name: "person", personId: p.id } })}
          onChangePasscode={() =>
            setRoute({
              name: "add",
              initialTab: "mine",
              replacePersonId: p.id,
              replaceName: p.name
            })
          }
          onStampText={() => setRoute({ name: "messages", personId: p.id })}
          onBackup={() => setRoute({ name: "backup", personId: p.id })}
          onLostPhone={() => setRoute({ name: "lost-confirm", personId: p.id })}
          onOpenGroup={(groupId) => setRoute({ name: "group", groupId })}
          onRemoved={goHome}
        />
      );
    }
    case "group": {
      const g = groups.find((x) => x.id === route.groupId);
      if (!g) return renderHome();
      return (
        <GroupDetailView
          group={g}
          showAllCodes={showAllCodes}
          onSetShowAllCodes={setShowAllCodes}
          mockAuthResult={mockAuthResult}
          onBack={goHome}
          onEdit={() => setRoute({ name: "edit-group", groupId: g.id })}
          onOpenPerson={(p) =>
            setRoute(
              p.status === "blocked"
                ? { name: "lost-sure", personId: p.id }
                : { name: "person", personId: p.id }
            )
          }
          onCheckOlderCode={() => setRoute({ name: "messages", groupId: g.id })}
        />
      );
    }
    case "join-group":
      return (
        <JoinGroupView
          initialRaw={route.initialRaw}
          onBack={goHome}
          onJoined={(g) => setRoute({ name: "group", groupId: g.id })}
        />
      );
    case "new-group":
      return (
        <GroupEditorView
          onBack={() => setRoute(meta.childMode ? { name: "settings" } : { name: "home" })}
          onSaved={(g) => setRoute(meta.childMode ? { name: "settings" } : { name: "group", groupId: g.id })}
        />
      );
    case "edit-group": {
      const g = groups.find((x) => x.id === route.groupId);
      if (!g) return renderHome();
      return (
        <GroupEditorView
          existing={g}
          onBack={() => setRoute(meta.childMode ? { name: "settings" } : { name: "group", groupId: g.id })}
          onSaved={(next) => setRoute(meta.childMode ? { name: "settings" } : { name: "group", groupId: next.id })}
          onDeleted={() => setRoute(meta.childMode ? { name: "settings" } : { name: "home" })}
        />
      );
    }
    case "add":
      return (
        <AddPersonView
          initialTab={route.initialTab}
          replacePersonId={route.replacePersonId}
          replaceName={route.replaceName}
          onBack={goHome}
          onDone={goHome}
          onTryCheckNow={(person) => setRoute({ name: "check", personId: person.id })}
          onShowMyCode={(person) =>
            setRoute({ name: "my-code", personId: person.id, back: { name: "person", personId: person.id } })
          }
        />
      );
    case "who-called": {
      const p = people.find((x) => x.id === route.personId);
      if (!p) return renderHome();
      return (
        <WhoMadeThisCallView
          person={p}
          onBack={() => setRoute({ name: "person", personId: p.id })}
          onTheyCalled={goHome}
          onICalled={() => {
            // Proceeding after confirming "I called them myself" does NOT erase failure history; only a match does.
            setRoute({ name: "check", personId: p.id });
          }}
        />
      );
    }
    case "check": {
      const p = people.find((x) => x.id === route.personId);
      if (!p) return renderHome();
      return (
        <CheckView
          key={p.id}
          person={p}
          onBack={() => setRoute({ name: "person", personId: p.id })}
          onDone={goHome}
          onOpenClock={() => setRoute({ name: "clock", back: { name: "person", personId: p.id } })}
          onOpenBackup={() => setRoute({ name: "backup", personId: p.id })}
          onCheckOther={(other) =>
            setRoute(
              failedLately(other.name, nowSec, other.id)
                ? { name: "who-called", personId: other.id }
                : { name: "check", personId: other.id }
            )
          }
          onProveItsMe={() =>
            setRoute({ name: "my-code", personId: p.id, back: { name: "person", personId: p.id } })
          }
        />
      );
    }
    case "my-codes":
      return (
        <MyCodesListView
          unlocked={myCodesUnlocked}
          onUnlocked={() => setMyCodesUnlocked(true)}
          onLock={() => setMyCodesUnlocked(false)}
          mockAuthResult={mockAuthResult}
          onBack={goHome}
          onSelectPerson={(p) => setRoute({ name: "my-code", personId: p.id, back: { name: "my-codes" } })}
          onSelectGroup={(g) => setRoute({ name: "group", groupId: g.id })}
        />
      );
    case "my-code": {
      const p = people.find((x) => x.id === route.personId);
      if (!p) return renderHome();
      return (
        <MySingleCodeView
          key={p.id}
          person={p}
          unlocked={myCodesUnlocked}
          onUnlocked={() => setMyCodesUnlocked(true)}
          mockAuthResult={mockAuthResult}
          onBack={() => setRoute(route.back ?? { name: "my-codes" })}
          onDone={goHome}
          onCheckTheirCode={() =>
            setRoute(
              failedLately(p.name, nowSec, p.id)
                ? { name: "who-called", personId: p.id }
                : { name: "check", personId: p.id }
            )
          }
        />
      );
    }
    case "lost-confirm": {
      const p = people.find((x) => x.id === route.personId);
      if (!p) return renderHome();
      const sharedGroupNames = groups
        .filter((g) => g.sharedCodeEnabled && g.memberIds.includes(p.id))
        .map((g) => g.name);
      return (
        <LostPhoneConfirmView
          person={p}
          sharedGroupNames={sharedGroupNames}
          onBlock={() => {
            void blockLostPhone(p.id).then(() =>
              setRoute({ name: "lost-blocked", personId: p.id })
            );
          }}
          onCancel={() => setRoute({ name: "person", personId: p.id })}
        />
      );
    }
    case "lost-blocked": {
      const p = people.find((x) => x.id === route.personId);
      if (!p) return renderHome();
      const sharedGroupNames = groups
        .filter((g) => g.sharedCodeEnabled && g.memberIds.includes(p.id))
        .map((g) => g.name);
      // C18: strictly NO "Set them up again" button here!
      return <LostPhoneBlockedView person={p} sharedGroupNames={sharedGroupNames} onDone={goHome} />;
    }
    case "lost-sure": {
      const p = people.find((x) => x.id === route.personId);
      if (!p) return renderHome();
      return (
        <LostPhoneSureView
          person={p}
          onSure={() =>
            setRoute({
              name: "add",
              initialTab: "mine",
              replacePersonId: p.id,
              replaceName: p.name
            })
          }
          onNotYet={goHome}
          onRemove={() => {
            void removePerson(p.id).then(goHome);
          }}
        />
      );
    }
    case "messages":
      return (
        <MessagesView
          initialPersonId={route.personId}
          initialGroupId={route.groupId}
          onBack={() => {
            if (route.personId) setRoute({ name: "person", personId: route.personId });
            else if (route.groupId) setRoute({ name: "group", groupId: route.groupId });
            else goHome();
          }}
        />
      );
    case "backup": {
      const p = people.find((x) => x.id === route.personId);
      if (!p) return renderHome();
      return (
        <BackupView
          key={p.id}
          person={p}
          mockAuthResult={mockAuthResult}
          onBack={() => setRoute({ name: "person", personId: p.id })}
        />
      );
    }
    case "move-old":
      return (
        <MoveOldPhoneView
          mockAuthResult={mockAuthResult}
          onBack={() => setRoute({ name: "settings" })}
          onWiped={() => setRoute({ name: "welcome" })}
        />
      );
    case "move-new":
      return <MoveNewPhoneView onBack={goHome} onDone={goHome} />;
    case "practice":
      return <PracticeView onDone={goHome} />;
    case "clock":
      return <ClockCheckView onBack={() => setRoute(route.back ?? { name: "settings" })} />;
    case "kid-safety":
      return <KidSafetyGuideView onBack={() => setRoute({ name: "settings" })} />;
    case "privacy":
      return <PrivacyInfoView onBack={() => setRoute(route.back ?? { name: "settings" })} />;
    case "terms":
      return <TermsView onBack={() => setRoute(route.back ?? { name: "settings" })} />;
    case "settings":
      return (
        <SettingsView
          mockAuthResult={mockAuthResult}
          onBack={goHome}
          onEnableChildMode={() => {
            if (hasParentPin) {
              void setChildMode(true).then(() => setRoute({ name: "child" }));
            } else {
              setRoute({
                name: "set-pin",
                after: { name: "child" },
                back: { name: "settings" },
                enableChildModeAfter: true
              });
            }
          }}
          onChangeParentPin={() =>
            setRoute({
              name: "pin-gate",
              next: {
                name: "set-pin",
                after: { name: "settings" },
                back: { name: "settings" },
                enableChildModeAfter: false
              },
              back: { name: "settings" }
            })
          }
          onMoveOldPhone={() => setRoute({ name: "move-old" })}
          onMoveNewPhone={() => setRoute({ name: "move-new" })}
          onHowItWorks={() => setRoute({ name: "how-it-works" })}
          onClockCheck={() => setRoute({ name: "clock" })}
          onPractice={() => setRoute({ name: "practice" })}
          onKidSafety={() => setRoute({ name: "kid-safety" })}
          onPrivacy={() => setRoute({ name: "privacy" })}
          onTerms={() => setRoute({ name: "terms", back: { name: "settings" } })}
          onOpenNewGroup={() => setRoute({ name: "new-group" })}
          onEditGroup={(groupId) => setRoute({ name: "edit-group", groupId })}
          onWiped={() => setRoute({ name: "welcome" })}
        />
      );
    case "set-pin":
      return (
        <SetParentPinView
          enableChildModeAfter={route.enableChildModeAfter !== false}
          onSaved={() => setRoute(route.after)}
          onBack={() => setRoute(route.back)}
        />
      );
    case "pin-gate":
      return (
        <ParentPinGateView
          mockAuthResult={mockAuthResult}
          onUnlocked={() => setRoute(route.next)}
          onBack={() => setRoute(route.back)}
        />
      );
  }
}
