import React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { LiveCodeValue, LivePresetId } from "../core/otp";
import { CheckScreen, type CheckScreenProps } from "../app/views/checking/CheckScreen";
import { MyCodeScreen } from "../app/views/checking/MyCodeScreen";
import { Matched, Mismatch } from "../app/views/checking/Outcomes";
import { Reopened } from "../app/views/checking/Reopened";
import { PracticeScreen } from "../app/views/checking/Practice";
import { DEMO_IDS } from "../state/demoSeeds";
import type { StoredMetadata } from "../storage/vault";
import { Live } from "./live";

const meta: Meta = { title: "Checking someone" };
export default meta;
type S = StoryObj;

const LONG = "Bartholomew Featherstonehaugh-Smythe III";
const { mayaPairScope, sarahPairScope, smithsScope, friends1Scope, sarahId, momId, mayaId, alexId, grandpaId } = DEMO_IDS;
const no = () => undefined;

/** Everybody in the group says their code this way */
const sayIt = (presetId: LivePresetId) => (m: StoredMetadata): StoredMetadata => ({
  ...m,
  scopes: m.scopes.map((s) => ({ ...s, members: s.members.map((x) => ({ ...x, presetId })) }))
});

/* ---- Checking, in the real app ---- */
const maya = { name: "check", scopeId: mayaPairScope, speakerId: mayaId } as const;
export const SimpleColorsAndShapes: S = { render: () => <Live route={maya} /> };
export const SixColorsAndShapes: S = { render: () => <Live route={maya} change={sayIt("cs_std_3@v1")} /> };
export const FiveColors: S = { render: () => <Live route={maya} change={sayIt("c_only_5@v1")} /> };
export const FiveShapes: S = { render: () => <Live route={maya} change={sayIt("s_only_5@v1")} /> };
export const FourDigits: S = { render: () => <Live route={{ name: "check", scopeId: sarahPairScope, speakerId: sarahId }} change={sayIt("n_4@v1")} /> };
export const SixDigits: S = { render: () => <Live route={{ name: "check", scopeId: smithsScope, speakerId: sarahId }} /> };
export const TwoWords: S = { render: () => <Live route={{ name: "check", scopeId: friends1Scope, speakerId: alexId }} /> };
export const ThreeWords: S = { render: () => <Live route={{ name: "check", scopeId: smithsScope, speakerId: momId }} change={sayIt("w_3@v1")} /> };
export const ShowMeSetting: S = { render: () => <Live route={maya} change={(m) => ({ ...m, checkMode: "show-expected" })} /> };
export const PhoneMayNeedAnUpdate: S = {
  render: () => <Live route={maya} change={(m) => ({ ...m, scopes: m.scopes.map((s) => ({ ...s, needsRepair: true })) })} />
};
export const PersonNoLongerHere: S = { render: () => <Live route={{ name: "check", scopeId: "gone", speakerId: "gone" }} /> };

/* ---- Later moments, held still ---- */
const still: CheckScreenProps = {
  name: "Maya",
  presetId: "cs_kid_3@v1",
  left: 84,
  total: 120,
  triesLeft: 2,
  onCheck: no,
  onAnswer: no,
  onBack: no,
  onBackup: no,
  onHangUp: no
};
const words3: LiveCodeValue = { presetId: "w_3@v1", words: ["window", "beet", "lantern"], canonical: "window beet lantern", spoken: "" };
const words2: LiveCodeValue = { presetId: "w_2@v1", words: ["canopy", "bridge"], canonical: "canopy bridge", spoken: "" };
const std: LiveCodeValue = {
  presetId: "cs_std_3@v1",
  colorShapes: [{ color: "orange", shape: "heart" }, { color: "black", shape: "diamond" }, { color: "red", shape: "star" }],
  canonical: "orange:heart|black:diamond|red:star",
  spoken: ""
};
const simple: LiveCodeValue = {
  presetId: "cs_kid_3@v1",
  colorShapes: [{ color: "blue", shape: "square" }, { color: "green", shape: "triangle" }, { color: "yellow", shape: "star" }],
  canonical: "blue:square|green:triangle|yellow:star",
  spoken: ""
};
const colors: LiveCodeValue = { presetId: "c_only_5@v1", colors: ["green", "black", "yellow", "orange", "blue"], canonical: "green|black|yellow|orange|blue", spoken: "" };
const shapes: LiveCodeValue = { presetId: "s_only_5@v1", shapes: ["triangle", "heart", "circle", "diamond", "star"], canonical: "triangle|heart|circle|diamond|star", spoken: "" };
const digits4: LiveCodeValue = { presetId: "n_4@v1", digits: "4827", canonical: "4827", spoken: "" };
const digits6: LiveCodeValue = { presetId: "n_6@v1", digits: "482190", canonical: "482190", spoken: "" };

export const OnePieceIn: S = { render: () => <CheckScreen {...still} startWith="red:circle" /> };
export const AllPiecesIn: S = { render: () => <CheckScreen {...still} startWith="red:circle|yellow:star|green:square" /> };
export const AllColorsIn: S = { render: () => <CheckScreen {...still} presetId="c_only_5@v1" startWith={colors.canonical} /> };
export const AllShapesIn: S = { render: () => <CheckScreen {...still} presetId="s_only_5@v1" startWith={shapes.canonical} /> };
export const AllDigitsIn: S = { render: () => <CheckScreen {...still} name="Sarah" group="Smiths" presetId="n_6@v1" startWith="482190" /> };
export const OneTryLeft: S = { render: () => <CheckScreen {...still} missed triesLeft={1} /> };
export const OneTryLeftWithSixColors: S = { render: () => <CheckScreen {...still} presetId="cs_std_3@v1" missed triesLeft={1} /> };
export const OneTryLeftWithDigits: S = { render: () => <CheckScreen {...still} name="Sarah" group="Smiths" presetId="n_6@v1" missed triesLeft={1} /> };
/** Something half entered when the code changes */
function Turning(p: Partial<React.ComponentProps<typeof CheckScreen>>) {
  const [turn, setTurn] = React.useState(1);
  React.useEffect(() => {
    const later = setTimeout(() => setTurn(2), 500);
    return () => clearTimeout(later);
  }, []);
  return <CheckScreen {...still} {...p} turn={turn} />;
}
export const CodeChangedHalfway: S = { render: () => <Turning startWith="red:circle|yellow:star" /> };
export const CodeChangedHalfwayDigits: S = { render: () => <Turning name="Sarah" group="Smiths" presetId="n_6@v1" startWith="123" /> };
export const ChildCodeChangedHalfway: S = { render: () => <Turning kid name="Mom" startWith="red:circle|yellow:star" /> };
export const CodeChangedAfterAMiss: S = { render: () => <Turning missed triesLeft={1} startWith="red:circle" /> };
export const WordsAfterHearingThem: S = { render: () => <CheckScreen {...still} name="Mom" group="Smiths" presetId="w_3@v1" covered expected={words3} startUncovered /> };
export const PiecesAfterHearingThem: S = { render: () => <CheckScreen {...still} presetId="cs_std_3@v1" covered expected={std} startUncovered /> };
export const WordsChangedWhileWaiting: S = { render: () => <CheckScreen {...still} name="Mom" group="Smiths" presetId="w_2@v1" covered expected={words2} justChanged /> };
export const VeryLongName: S = { render: () => <CheckScreen {...still} name={LONG} group="Johnson and Johnson Family" presetId="cs_std_3@v1" /> };
export const VeryLongNameHeard: S = { render: () => <CheckScreen {...still} name={LONG} group="Johnson and Johnson Family" startWith="red:circle|yellow:star|green:square" /> };

/* ---- Child Mode ---- */
const mom = { name: "check", scopeId: mayaPairScope, speakerId: momId } as const;
export const ChildCheck: S = { render: () => <Live phone="child" route={mom} /> };
export const ChildSixColors: S = { render: () => <Live phone="child" route={mom} change={sayIt("cs_std_3@v1")} /> };
export const ChildDigits: S = { render: () => <Live phone="child" route={mom} change={sayIt("n_4@v1")} /> };
export const ChildWords: S = { render: () => <Live phone="child" route={mom} change={sayIt("w_2@v1")} /> };
export const ChildAllPiecesIn: S = { render: () => <CheckScreen {...still} kid name="Mom" startWith="red:circle|yellow:star|green:square" /> };
export const ChildOneTryLeft: S = { render: () => <CheckScreen {...still} kid name="Mom" missed triesLeft={1} /> };

/* ---- My code ---- */
const mine = { group: "Smiths", left: 41, total: 60, onBack: no };
export const MyCodeLive: S = { render: () => <Live route={{ name: "my-code", scopeId: smithsScope }} /> };
export const MyCodePieces: S = { render: () => <MyCodeScreen {...mine} code={simple} /> };
export const MyCodeOwnNameForGroup: S = { render: () => <MyCodeScreen {...mine} localName="My People" code={simple} /> };
export const MyCodeSixColors: S = { render: () => <MyCodeScreen {...mine} code={std} /> };
export const MyCodeColors: S = { render: () => <MyCodeScreen {...mine} code={colors} /> };
export const MyCodeShapes: S = { render: () => <MyCodeScreen {...mine} code={shapes} /> };
export const MyCodeFourDigits: S = { render: () => <MyCodeScreen {...mine} code={digits4} /> };
export const MyCodeSixDigits: S = { render: () => <MyCodeScreen {...mine} code={digits6} /> };
export const MyCodeTwoWords: S = { render: () => <MyCodeScreen {...mine} code={words2} /> };
export const MyCodeThreeWords: S = { render: () => <MyCodeScreen {...mine} code={words3} /> };
export const MyCodeAboutToChange: S = { render: () => <MyCodeScreen {...mine} code={digits6} left={4} /> };
export const ChildMyCode: S = { render: () => <MyCodeScreen {...mine} kid code={simple} left={92} total={120} /> };
export const ChildMyCodeAfterACheck: S = { render: () => <MyCodeScreen {...mine} kid to="Mom" code={simple} left={92} total={120} /> };
export const ChildMyCodeAboutToChange: S = { render: () => <MyCodeScreen {...mine} kid code={simple} left={3} total={120} /> };

/* ---- The answer ---- */
const answer = { name: "Maya", myName: "Grandpa", onBack: no, onDone: no };
const extras = { onBackup: no, onClocks: no };
export const SameCode: S = { render: () => <Matched {...answer} heard={simple} onShowMine={no} /> };
export const SameCodeFiveShapes: S = { render: () => <Matched {...answer} heard={shapes} onShowMine={no} /> };
export const SameCodeDigits: S = { render: () => <Matched {...answer} name="Sarah" heard={digits6} onShowMine={no} /> };
export const SameCodeWords: S = {
  render: () => <Live route={{ name: "outcome", matched: true, scopeId: friends1Scope, speakerId: alexId }} />
};
export const SameCodeLongName: S = { render: () => <Matched {...answer} name={LONG} heard={simple} onShowMine={no} /> };
export const HangUp: S = { render: () => <Live route={{ name: "outcome", matched: false, scopeId: sarahPairScope, speakerId: sarahId }} /> };
export const HungUpNowCall: S = { render: () => <Mismatch {...answer} {...extras} name="Sarah" startAfter /> };
export const HungUpLongName: S = { render: () => <Mismatch {...answer} {...extras} name={LONG} startAfter /> };
const back = { name: "Maya", myName: "Grandpa", left: 133, total: 300, onStep: no, onBack: no, onClocks: no, onBackup: no };
export const ReopenedWhichCall: S = { render: () => <Reopened {...back} step="which" /> };
export const ReopenedCalledThemMyself: S = { render: () => <Reopened {...back} step="wait" /> };
export const ReopenedLongName: S = { render: () => <Reopened {...back} name={LONG} step="wait" /> };
export const ReopenedChild: S = { render: () => <Reopened {...back} name="Mom" myName="Maya" kid step="which" /> };
const child = { name: "Mom", myName: "Maya", onBack: no, onDone: no, kid: true };
export const ChildSameCode: S = { render: () => <Matched {...child} heard={simple} onShowMine={no} /> };
export const ChildSameCodeWithoutPieces: S = {
  render: () => <Live phone="child" route={{ name: "outcome", matched: true, scopeId: smithsScope, speakerId: grandpaId }} />
};
export const ChildHangUp: S = { render: () => <Mismatch {...child} /> };

/* ---- Practice ---- */
const drill = { nowSec: 1_800_000_000, myName: "Grandpa", onLeave: no };
export const Practice: S = { render: () => <Live route={{ name: "practice-drill" }} /> };
export const PracticeFirstCall: S = { render: () => <PracticeScreen {...drill} startAt="call-1" /> };
export const PracticeFirstCheck: S = { render: () => <PracticeScreen {...drill} startAt="check-1" /> };
export const PracticeSecondCall: S = { render: () => <PracticeScreen {...drill} startAt="call-2" /> };
export const PracticeEnd: S = { render: () => <PracticeScreen {...drill} startAt="end" /> };
