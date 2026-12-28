import React, { useEffect, useRef, useState } from "react";
import { BackHandler } from "react-native";
import type { LivePresetId, RefreshPeriod } from "../core/otp";
import { MAX_CIRCLE_MEMBERS } from "../core/pairing";
import { getLifespanRecommendation, isKidOrAccessiblePreset } from "../design/formatters";
import { findDuplicateMemberName, validateMemberName } from "../state/storeHelpers";
import { Practice } from "./setup/Practice";
import { Everyone, GroupName, HowMany, OtherPhone, TheirName, Welcome, WhoseHands, YourName } from "./setup/people";
import { HowOften, HowTheySayIt } from "./setup/saying";
import { Table, call, type Seat } from "./setup/shared";

export interface FirstTimeSetupResult {
  myName: string;
  kind: "pair" | "group";
  sharedName: string;
  periodSeconds: RefreshPeriod;
  myPresetId: LivePresetId;
  otherMembers: Array<{ name: string; presetId: LivePresetId }>;
  enableChildMode: boolean;
  pairMode: "in-person" | "remote";
  openPairingAfter: boolean;
}

export interface FirstTimeSetupFlowProps {
  mode?: "prototype" | "live";
  /** Where to open: 1 welcome, 2 your name, 3 how many, 4 who else, 5 their phone, 6 practice, 7 their phone */
  initialStep?: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  defaultName?: string;
  onComplete?: (result: FirstTimeSetupResult) => void;
  onJoinQr?: () => void;
  onPracticeDrill?: () => void;
  onSkipToHome?: () => void;
}

type Step =
  | { at: "welcome" | "me" | "how-many" | "table" | "often" | "group-name" | "child" | "practice" | "phone" }
  | { at: "name" | "says"; seat: number };

const START: Record<number, Step> = {
  2: { at: "me" },
  3: { at: "how-many" },
  4: { at: "name", seat: 1 },
  5: { at: "phone" },
  6: { at: "practice" },
  7: { at: "phone" }
};

const FIRST_WAY: LivePresetId = "cs_kid_3@v1";
const NOBODY_YET: Seat = { name: "Maya", presetId: FIRST_WAY };

/**
 * Setting up for the first time: you put your people on the table, one at a time.
 * Everything typed stays put when you go back. `trail` is the path taken so far.
 */
export function FirstTimeSetupFlow({
  initialStep = 1,
  defaultName = "",
  onComplete,
  onJoinQr,
  onPracticeDrill,
  onSkipToHome
}: FirstTimeSetupFlowProps) {
  const [trail, setTrail] = useState<Step[]>([{ at: "welcome" }, ...(START[initialStep] ? [START[initialStep]] : [])]);
  const step = trail[trail.length - 1];

  const [me, setMe] = useState<Seat>({ name: defaultName, presetId: "n_4@v1" });
  /** Name as typed for each seat. Seat 0 is you, and it only counts once Next is pressed. */
  const [typed, setTyped] = useState<Record<number, string>>({ 0: defaultName });
  const [others, setOthers] = useState<Seat[]>([]);
  const [kind, setKind] = useState<"pair" | "group">();
  const [groupName, setGroupName] = useState("Our family");
  const [period, setPeriod] = useState<RefreshPeriod>(120);
  const [child, setChild] = useState(false);
  const [chosen, setChosen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const back = () => {
    setError(null);
    setTrail((s) => (s.length > 1 ? s.slice(0, -1) : s));
  };
  const go = (next: Step) => {
    setError(null);
    setTrail((s) => [...s, next]);
  };
  /** Back to the table if we came from it, otherwise on to it. */
  const toTable = () => {
    setError(null);
    setTrail((s) => {
      const i = s.findIndex((x) => x.at === "table");
      return i < 0 ? [...s, { at: "table" }] : s.slice(0, i + 1);
    });
  };
  const fromTable = trail.some((s) => s.at === "table");

  const deep = trail.length > 1;
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!deep) return false;
      setError(null);
      setTrail((s) => s.slice(0, -1));
      return true;
    });
    return () => sub.remove();
  }, [deep]);

  // The app does the saving. If it reports a problem this screen stays, so let the buttons work again.
  const wait = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(wait.current), []);

  const group = kind === "group";
  const here = others.length ? (group ? others : others.slice(0, 1)) : [];
  const seats = [me, ...here];
  const names = seats.map((s) => s.name);
  const first = here[0] ?? NOBODY_YET;

  const nameProblem = (raw: string, rest: string[]): string | null => {
    const bad = validateMemberName(raw);
    if (bad) return bad;
    return findDuplicateMemberName([...rest, raw])
      ? `You already have someone called ${call(raw)}. Add a last initial or use a nickname.`
      : null;
  };
  const twice = findDuplicateMemberName(names);

  const setWay = (seat: number, presetId: LivePresetId) => {
    if (seat === 0) {
      setChosen(true);
      setMe((m) => ({ ...m, presetId }));
    }
    else setOthers((o) => o.map((s, i) => (i === seat - 1 ? { ...s, presetId } : s)));
    if (getLifespanRecommendation([presetId], period)?.recommended === false) setPeriod(120);
  };


  const finish = (pairMode: "in-person" | "remote", openPairingAfter: boolean) => {
    if (busy) return;
    setBusy(true);
    wait.current = setTimeout(() => setBusy(false), 2500);
    onComplete?.({
      myName: me.name.trim(),
      kind: group ? "group" : "pair",
      sharedName: group ? groupName.trim() || "Our family" : "Just us two",
      periodSeconds: period,
      myPresetId: me.presetId,
      otherMembers: here.map((s) => ({ name: s.name.trim(), presetId: s.presetId })),
      enableChildMode: child,
      pairMode,
      openPairingAfter
    });
  };

  const screen = () => {
    switch (step.at) {
      case "welcome":
        return (
          <Welcome
            onStart={() => go({ at: "me" })}
            onJoin={onJoinQr}
            onPractice={onPracticeDrill}
            onSkip={onSkipToHome}
          />
        );

      case "me":
        return (
          <YourName
            key="me"
            title="What do they call you?"
            label="Your name"
            placeholder="Grandpa, Mom, Alex"
            hint="This is you. You’ll look the same on everyone’s phone."
            value={typed[0] ?? ""}
            error={error}
            action={fromTable ? "Save" : "That\u2019s me"}
            onChange={(v) => {
              setError(null);
              setTyped((x) => ({ ...x, 0: v }));
            }}
            onNext={() => {
              const raw = typed[0] ?? "";
              const bad = nameProblem(raw, here.map((s) => s.name));
              if (bad) return setError(bad);
              setMe((m) => ({ ...m, name: raw.trim() }));
              if (fromTable) toTable();
              else go({ at: "child" });
            }}
            onBack={back}
          />
        );

      case "how-many":
        return (
          <HowMany
            me={me.name}
            kind={kind}
            onPick={(k) => {
              setKind(k);
              go({ at: "name", seat: 1 });
            }}
            onBack={back}
          />
        );

      case "name": {
        const i = step.seat;
        const known = others[i - 1];
        const rest = seats.filter((_, n) => n !== i).map((s) => s.name);
        const value = typed[i] ?? known?.name ?? "";
        return (
          <TheirName
            key={`name-${i}`}
            title={group ? (i === 1 ? "Who is first?" : "Who is next?") : "Who is the other person?"}
            label="Their name"
            placeholder={i === 1 ? "Maya, Grandma, Dad" : "Uncle Sam, Priya, Jo"}
            hint="Use the name you’d say on the phone."
            value={value}
            error={error}
            seated={rest.slice(-3)}
            action={known && fromTable ? "Save" : `Add ${value.trim() ? call(value) : "them"}`}
            onChange={(v) => {
              setError(null);
              setTyped((x) => ({ ...x, [i]: v }));
            }}
            onNext={() => {
              const bad = nameProblem(value, rest);
              if (bad) return setError(bad);
              const name = value.trim();
              if (known) setOthers((o) => o.map((s, n) => (n === i - 1 ? { ...s, name } : s)));
              else setOthers((o) => [...o, { name, presetId: FIRST_WAY }]);
              if (known && fromTable) toTable();
              else go({ at: "says", seat: i });
            }}
            onBack={back}
          />
        );
      }

      case "says": {
        const i = step.seat;
        const editing = fromTable && trail[trail.length - 2]?.at === "table";
        return (
          <HowTheySayIt
            seat={seats[i] ?? NOBODY_YET}
            isMe={i === 0}
            onPick={(p) => setWay(i, p)}
            onNext={toTable}
            onRename={editing ? () => go(i === 0 ? { at: "me" } : { at: "name", seat: i }) : undefined}
            onRemove={
              editing && group && i > 0 && others.length > 1
                ? () => {
                    setOthers((o) => o.filter((_, n) => n !== i - 1));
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
            kind={group ? "group" : "pair"}
            groupName={groupName.trim() || "Our family"}
            seats={seats}
            period={period}
            problem={twice ? `Two people are called ${call(twice)}. Tap one to change the name.` : null}
            canAdd={group && seats.length < MAX_CIRCLE_MEMBERS}
            onSeat={(seat) => go({ at: "says", seat })}
            onAdd={() => go({ at: "name", seat: others.length + 1 })}
            onPeriod={() => go({ at: "often" })}
            onGroupName={() => go({ at: "group-name" })}
            onNext={() => go({ at: "practice" })}
            onBack={back}
          />
        );

      case "often": {
        const slow = seats.find((s) => isKidOrAccessiblePreset(s.presetId));
        return (
          <HowOften
            period={period}
            group={group}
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
            key="group"
            title="What is this group called?"
            label="Group name"
            placeholder="Our family"
            hint="Everyone in it sees this name."
            value={groupName}
            names={names}
            action="Save"
            onChange={setGroupName}
            onNext={toTable}
            onBack={back}
          />
        );

      case "child":
        return (
          <WhoseHands
            me={me.name}
            child={child}
            onPick={(c) => {
              setChild(c);
              // A first suggestion only. Once somebody has chosen a way for you, it stays.
              if (!chosen) setMe((m) => ({ ...m, presetId: c ? FIRST_WAY : "n_4@v1" }));
              go({ at: "how-many" });
            }}
            onBack={back}
          />
        );

      case "practice":
        return <Practice me={me.name} mine={me.presetId} caller={first} period={period} onDone={() => go({ at: "phone" })} onBack={back} />;

      case "phone":
        return (
          <OtherPhone
            kind={group ? "group" : "pair"}
            others={here.length ? here.map((s) => s.name) : [NOBODY_YET.name]}
            busy={busy}
            onTogether={() => finish("in-person", true)}
            onApart={() => finish("remote", true)}
            onLater={() => finish("in-person", false)}
            onBack={back}
          />
        );
    }
  };

  return <Table>{screen()}</Table>;
}
