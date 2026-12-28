import React, { useEffect, useState } from "react";
import { BackHandler } from "react-native";
import { getAcceptedLiveCounters, getSecondsRemaining, type LivePresetId, type RefreshPeriod } from "../../core/otp";
import { Block, Screen, T } from "../../ui";
import { useFamilyOtp, type ScopeMeta } from "../../state/store";
import { failedLately, forgetFailure, isLocked, missedLately, refuseEntry, rememberFailure, rememberMiss } from "./checking/failures";
import { CheckScreen } from "./checking/CheckScreen";
import { MyCodeScreen } from "./checking/MyCodeScreen";
import { Matched, Mismatch, type Heard } from "./checking/Outcomes";
import { Reopened, type ReopenedStep } from "./checking/Reopened";
import { PracticeScreen } from "./checking/Practice";
import { MAX_TRIES_PER_WINDOW } from "../../state/storeHelpers";
import { LivePrivacyView } from "./SettingsViews";
import type { AppRoute } from "./types";

type Go = (r: AppRoute) => void;

/** Android's own Back closes what is open on top before it leaves the screen underneath. */
function useBackCloses(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => sub.remove();
    // The closers only set state, so the first one stays good for as long as it is open.
  }, [open]);
}

function Gone({ onGo }: { onGo: Go }) {
  const home = () => onGo({ name: "home" });
  return (
    <Screen tone="sheet" onBack={home} foot={<Block label="Go back" big onPress={home} />}>
      <T size="title">That person or group isn’t on this phone any more.</T>
    </Screen>
  );
}

/**
 * What was tapped in when a check matched, handed to the next screen so it can lay the pieces out.
 * Memory only, only ever a match, only ever what the person entered, and dropped as soon as it is read.
 */
let justMatched: (Heard & { scopeId: string; speakerId: string }) | null = null;

export function LiveCheckView({ scopeId, speakerId, onGo }: { scopeId: string; speakerId: string; onGo: Go }) {
  const { meta } = useFamilyOtp();
  const scope = meta.scopes.find((s) => s.id === scopeId);
  const known = scope?.members.some((m) => m.memberId === speakerId);
  if (!scope || !known) return <Gone onGo={onGo} />;
  return <CheckSomeone key={`${scopeId}:${speakerId}`} scope={scope} speakerId={speakerId} onGo={onGo} />;
}

function CheckSomeone({ scope, speakerId, onGo }: { scope: ScopeMeta; speakerId: string; onGo: Go }) {
  const { meta, nowSec, verifyCode, getLiveCode, getRetriesLeft, markMemberPaired } = useFamilyOtp();
  const member = scope.members.find((m) => m.memberId === speakerId)!;
  const presetId = member.presetId as LivePresetId;
  const kid = Boolean(meta.childMode);
  const covered = presetId === "w_2@v1" || presetId === "w_3@v1" || (!kid && meta.checkMode === "show-expected");

  const [round, setRound] = useState(0);
  const [clocks, setClocks] = useState(false);
  useBackCloses(clocks, () => setClocks(false));
  const turn = Math.floor(nowSec / scope.periodSeconds);
  const who = `${scope.id}:${speakerId}`;
  const tries = getRetriesLeft(scope.id, speakerId);
  const locked = isLocked(who, turn, tries);
  // Decided once, on the way in: somebody by this name failed a moment ago, here or in another group, so ask which
  // call this is before anything else. Time passing does not answer that question.
  const [step, setStep] = useState<ReopenedStep | "check">(() => (locked || failedLately(member.name, nowSec) ? "which" : "check"));
  useBackCloses(!kid && step !== "which" && step !== "check", () => setStep("which"));
  useEffect(() => {
    if (step === "wait" && !locked) setStep("check");
  }, [step, locked]);

  const finish = (matched: boolean) => {
    if (matched) {
      forgetFailure(member.name);
    } else {
      refuseEntry(who, turn);
      rememberFailure(member.name, nowSec);
    }
    onGo({ name: "outcome", matched, scopeId: scope.id, speakerId });
  };
  const check = (canonical: string) => {
    const res = verifyCode(scope.id, speakerId, canonical);
    if (res.status === "matched") {
      void markMemberPaired(scope.id, speakerId);
      justMatched = { scopeId: scope.id, speakerId, presetId, canonical };
      finish(true);
    } else if (res.status === "retry" && rememberMiss(member.name, nowSec) === "one-left") {
      setRound((r) => r + 1);
    } else {
      finish(false);
    }
  };

  if (clocks) return <Clocks onBack={() => setClocks(false)} />;
  const myName = scope.members.find((m) => m.memberId === scope.myMemberId)?.name ?? "Me";
  const left = getSecondsRemaining(nowSec, scope.periodSeconds);
  const here: AppRoute = { name: "check", scopeId: scope.id, speakerId };
  const backup = (back: AppRoute) => (!kid && scope.kind === "pair" ? () => onGo({ name: "backup", scopeId: scope.id, speakerId, back }) : undefined);
  if (step !== "check") {
    return (
      <Reopened
        name={member.name}
        myName={myName}
        kid={kid}
        step={step}
        onStep={setStep}
        left={left}
        total={scope.periodSeconds}
        onBack={() => onGo({ name: "home" })}
        onBackup={backup({ name: "outcome", matched: false, hungUp: true, scopeId: scope.id, speakerId })}
        onClocks={() => setClocks(true)}
      />
    );
  }
  return (
    <CheckScreen
      turn={turn}
      lastCodeStillGood={getAcceptedLiveCounters(nowSec, scope.periodSeconds as RefreshPeriod).includes(turn - 1)}
      myName={myName}
      round={round}
      name={member.name}
      group={scope.kind === "group" ? scope.sharedName : undefined}
      localName={scope.kind === "group" && scope.localName?.trim() && scope.localName.trim() !== scope.sharedName ? scope.localName.trim() : undefined}
      presetId={presetId}
      kid={kid}
      big={meta.extraLargeCodes}
      left={left}
      total={scope.periodSeconds}
      triesLeft={missedLately(member.name, nowSec) ? 1 : Math.max(1, tries)}
      // Neither leaving, nor another group, nor a new code hides that one try is gone.
      missed={tries < MAX_TRIES_PER_WINDOW || missedLately(member.name, nowSec)}
      onHangUp={() => finish(false)}
      covered={covered}
      expected={covered ? getLiveCode(scope.id, speakerId) : null}
      mayNeedUpdate={scope.needsRepair}
      onCheck={check}
      onAnswer={finish}
      onBack={() => onGo({ name: "home" })}
      onBackup={backup(here)}
    />
  );
}

/** The clock page, opened on top of whatever asked for it, so that Back is simply back. */
function Clocks({ onBack }: { onBack: () => void }) {
  return <LivePrivacyView only="clock" onGo={onBack} />;
}

export function LiveOutcomeView({ matched, hungUp = false, scopeId, speakerId, onGo }: { matched: boolean; /** Coming back to "Now call them" */ hungUp?: boolean; scopeId: string; speakerId: string; onGo: Go }) {
  const { meta } = useFamilyOtp();
  const [heard] = useState(() =>
    matched && justMatched?.scopeId === scopeId && justMatched.speakerId === speakerId ? justMatched : undefined
  );
  useEffect(() => {
    justMatched = null;
  }, []);

  // Both of these open on top of the answer, which is still here when they close.
  const [over, setOver] = useState<"mine" | "clocks" | null>(null);
  const [told, setTold] = useState(hungUp);
  useBackCloses(over !== null, () => setOver(null));

  const scope = meta.scopes.find((s) => s.id === scopeId);
  const name = scope?.members.find((m) => m.memberId === speakerId)?.name ?? "them";
  const myName = scope?.members.find((m) => m.memberId === scope.myMemberId)?.name ?? "Me";
  const kid = Boolean(meta.childMode);
  const home = () => onGo({ name: "home" });

  if (over === "mine") return <LiveMyCodeView scopeId={scopeId} to={name} onGo={onGo} onBack={() => setOver(null)} />;
  if (over === "clocks") return <Clocks onBack={() => setOver(null)} />;

  return matched ? (
    <Matched name={name} myName={myName} heard={heard} kid={kid} onBack={home} onDone={home} onShowMine={() => setOver("mine")} />
  ) : (
    <Mismatch
      name={name}
      myName={myName}
      kid={kid}
      onBack={home}
      onDone={home}
      onBackup={!kid && scope?.kind === "pair" ? () => onGo({ name: "backup", scopeId, speakerId, back: { name: "outcome", matched: false, hungUp: true, scopeId, speakerId } }) : undefined}
      onClocks={kid ? undefined : () => setOver("clocks")}
      startAfter={told}
      onHungUp={() => setTold(true)}
    />
  );
}

export function LiveMyCodeView({ scopeId, to, onGo, onBack }: { scopeId: string; to?: string; onGo: Go; onBack?: () => void }) {
  const { meta, nowSec, getLiveCode } = useFamilyOtp();
  const scope = meta.scopes.find((s) => s.id === scopeId);
  if (!scope) return <Gone onGo={onGo} />;
  return (
    <MyCodeScreen
      other={scope.kind === "pair" ? scope.members.find((m) => m.memberId !== scope.myMemberId)?.name : undefined}
      group={scope.kind === "group" ? scope.sharedName : undefined}
      localName={scope.kind === "group" ? scope.localName : undefined}
      code={getLiveCode(scope.id, scope.myMemberId)}
      kid={Boolean(meta.childMode)}
      to={to}
      left={getSecondsRemaining(nowSec, scope.periodSeconds)}
      total={scope.periodSeconds}
      onBack={onBack ?? (() => onGo({ name: "home" }))}
    />
  );
}

export function LivePracticeDrillView({ onGo }: { onGo: Go }) {
  const { nowSec, meta } = useFamilyOtp();
  return (
    <PracticeScreen
      nowSec={nowSec}
      kid={Boolean(meta.childMode)}
      big={meta.extraLargeCodes}
      myName={meta.defaultDisplayName?.trim() || "Me"}
      onLeave={() => onGo({ name: "home" })}
    />
  );
}
