import React, { useState } from "react";
import { View } from "react-native";
import type { LivePresetId, RefreshPeriod } from "../../../core/otp";
import { MAX_CIRCLE_MEMBERS } from "../../../core/pairing";
import { getLifespanRecommendation, isKidOrAccessiblePreset } from "../../../design/formatters";
import { Everyone, GroupName, HowMany, TheirName, YourName } from "../../../screens/setup/people";
import { HowOften, HowTheySayIt } from "../../../screens/setup/saying";
import { call, Table, type Seat } from "../../../screens/setup/shared";
import { useFamilyOtp } from "../../../state/store";
import { findDuplicateMemberName, validateMemberName } from "../../../state/storeHelpers";
import type { AppRoute } from "../types";
import { sayError, Strip, useStepBack } from "./parts";

type Step =
  | { at: "me" | "kind" | "table" | "often" }
  /** `last`: the name is the only thing still missing, so saving it makes the group */
  | { at: "group-name"; last?: boolean }
  | { at: "name" | "says"; seat: number };

/** Adding someone later is the same job as first-time setup, so it is the same screens with the same starting points. */
export function LiveCreateView({ onGo }: { onGo: (r: AppRoute) => void }) {
  const { meta, createScope } = useFamilyOtp();
  const known = meta.defaultDisplayName?.trim() ?? "";
  const [trail, setTrail] = useState<Step[]>([{ at: known ? "kind" : "me" }]);
  const step = trail[trail.length - 1];
  const [kind, setKind] = useState<"pair" | "group">("pair");
  const [me, setMe] = useState<Seat>({ name: known, presetId: "n_4@v1" });
  const [all, setAll] = useState<Seat[]>([]);
  const [typed, setTyped] = useState<Record<number, string>>({ 0: known });
  const [groupName, setGroupName] = useState("");
  const [period, setPeriod] = useState<RefreshPeriod>(120);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const group = kind === "group";
  const others = group ? all : all.slice(0, 1);
  const seats = [me, ...others];
  const go = (next: Step) => {
    setError(null);
    setTrail((t) => [...t, next]);
  };
  const back = () => {
    setError(null);
    if (trail.length > 1) setTrail((t) => t.slice(0, -1));
    else onGo({ name: "home" });
  };
  const toTable = () => {
    setError(null);
    setTrail((t) => {
      const i = t.findIndex((x) => x.at === "table");
      return i < 0 ? [...t, { at: "table" }] : t.slice(0, i + 1);
    });
  };
  const fromTable = trail.some((x) => x.at === "table");
  useStepBack(trail.length > 1, back);

  const wrong = (raw: string, rest: string[]) =>
    validateMemberName(raw) ??
    (findDuplicateMemberName([...rest, raw]) ? `${call(raw)} is already here. Add a last initial or use a nickname.` : null);
  const twice = findDuplicateMemberName(seats.map((s) => s.name));

  const setWay = (seat: number, presetId: LivePresetId) => {
    if (seat === 0) setMe((m) => ({ ...m, presetId }));
    else setAll((o) => o.map((s, i) => (i === seat - 1 ? { ...s, presetId } : s)));
    if (getLifespanRecommendation([presetId], period)?.recommended === false) setPeriod(120);
  };

  const make = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await createScope({
        kind,
        sharedName: group ? groupName.trim() : "Just us two",
        periodSeconds: period,
        myName: me.name.trim(),
        myPresetId: me.presetId,
        otherMembers: others
      });
      if (group) onGo({ name: "invite-slot", scopeId: res.scopeId });
      else onGo({ name: "show-qr", scopeId: res.scopeId, qr: res.pairingQr, label: others[0].name });
    } catch (e) {
      setError(sayError(e, "That didn’t save. Try again."));
      setBusy(false);
    }
  };

  const screen = () => {
    switch (step.at) {
      case "me":
        return (
          <YourName
            title="What do they call you?"
            label="Your name"
            placeholder="Grandpa, Mom, Alex"
            hint="This is you. You’ll look the same on everyone’s phone."
            value={typed[0] ?? ""}
            error={error}
            action={fromTable ? "Save" : "That’s me"}
            onChange={(v) => {
              setError(null);
              setTyped((x) => ({ ...x, 0: v }));
            }}
            onNext={() => {
              const name = (typed[0] ?? "").trim();
              const bad = wrong(name, others.map((s) => s.name));
              if (bad) return setError(bad);
              setMe((m) => ({ ...m, name }));
              if (fromTable) toTable();
              else go({ at: "kind" });
            }}
            onBack={back}
          />
        );
      case "kind":
        return (
          <HowMany
            me={me.name}
            onPick={(k) => {
              setKind(k);
              go({ at: "name", seat: 1 });
            }}
            onBack={back}
          />
        );
      case "name": {
        const i = step.seat;
        const had = all[i - 1];
        const rest = seats.filter((_, n) => n !== i).map((s) => s.name);
        const value = typed[i] ?? had?.name ?? "";
        return (
          <TheirName
            key={i}
            title={group ? (i === 1 ? "Who is first?" : "Who is next?") : "Who is the other person?"}
            label="Their name"
            placeholder={i === 1 ? "Maya, Grandma, Dad" : "Uncle Sam, Priya, Jo"}
            hint="Use the name you’d say on the phone."
            value={value}
            error={error}
            seated={rest.slice(-3)}
            action={had && fromTable ? "Save" : `Add ${value.trim() ? call(value) : "them"}`}
            onChange={(v) => {
              setError(null);
              setTyped((x) => ({ ...x, [i]: v }));
            }}
            onNext={() => {
              const name = value.trim();
              const bad = wrong(name, rest);
              if (bad) return setError(bad);
              if (had) setAll((o) => o.map((s, n) => (n === i - 1 ? { ...s, name } : s)));
              else setAll((o) => [...o, { name, presetId: "cs_kid_3@v1" }]);
              if (had && fromTable) toTable();
              else go({ at: "says", seat: i });
            }}
            onBack={back}
          />
        );
      }
      case "says": {
        const i = step.seat;
        const editing = trail[trail.length - 2]?.at === "table";
        return (
          <HowTheySayIt
            seat={seats[i] ?? me}
            isMe={i === 0}
            onPick={(p) => setWay(i, p)}
            onNext={toTable}
            onRename={editing ? () => go(i === 0 ? { at: "me" } : { at: "name", seat: i }) : undefined}
            onRemove={
              editing && group && i > 0 && others.length > 1
                ? () => {
                    setAll((o) => o.filter((_, n) => n !== i - 1));
                    setTyped((x) => ({ 0: x[0] }));
                    toTable();
                  }
                : undefined
            }
            onBack={back}
          />
        );
      }
      case "table":
        return (
          <Everyone
            kind={kind}
            groupName={groupName.trim() || "Your group"}
            seats={seats}
            period={period}
            problem={twice ? `Two people are called ${call(twice)}. Tap one to change the name.` : null}
            canAdd={group && seats.length < MAX_CIRCLE_MEMBERS}
            onSeat={(seat) => go({ at: "says", seat })}
            onAdd={() => go({ at: "name", seat: all.length + 1 })}
            onPeriod={() => go({ at: "often" })}
            onGroupName={() => go({ at: "group-name" })}
            onNext={() => (group && !groupName.trim() ? go({ at: "group-name", last: true }) : void make())}
            onBack={back}
          />
        );
      case "often": {
        const slow = seats.find((s) => isKidOrAccessiblePreset(s.presetId));
        return (
          <HowOften
            period={period}
            slowReader={slow ? (slow === me ? "you" : call(slow.name)) : undefined}
            onPick={setPeriod}
            onDone={toTable}
            onBack={back}
          />
        );
      }
      case "group-name":
        return (
          <GroupName
            title="What is this group called?"
            label="Group name"
            placeholder="Our family"
            hint="Everyone in it sees this name."
            value={groupName}
            names={seats.map((s) => s.name)}
            action={step.last ? "Make the group" : "Save"}
            onChange={setGroupName}
            onNext={step.last ? () => void make() : toTable}
            onBack={back}
          />
        );
    }
  };
  const saveFailed = error && (step.at === "table" || step.at === "group-name");
  return (
    <View style={{ flex: 1 }}>
      <Table>{screen()}</Table>
      {saveFailed ? <Strip>{error}</Strip> : null}
    </View>
  );
}
