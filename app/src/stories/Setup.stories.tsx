import React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { LivePresetId } from "../core/otp";
import { EXAMPLES, HowOften, HowTheySayIt } from "../screens/setup/saying";
import { Everyone, GroupName as NameTheGroup, HowMany, OtherPhone, TheirName as NameThem, Welcome, WhoseHands, YourName as NameYourself } from "../screens/setup/people";
import { Practice, PracticeCheck, PracticeDifferent, PracticeSame, YourTurn } from "../screens/setup/Practice";
import { Table, type Seat } from "../screens/setup/shared";
import { Live } from "./live";

export default { title: "Setting up" } satisfies Meta;

const no = () => {};
const story = (node: React.ReactNode): StoryObj => ({ render: () => <Table>{node}</Table> });

const ALEX: Seat = { name: "Alex", presetId: "n_4@v1" };
const MAYA: Seat = { name: "Maya", presetId: "cs_kid_3@v1" };
const SAM: Seat = { name: "Uncle Sam", presetId: "w_2@v1" };
const LONG = "Bartholomew Featherstonehaugh-Smythe III";
const GROUP: Seat[] = [ALEX, MAYA, SAM, { name: "Priya", presetId: "n_6@v1" }, { name: LONG, presetId: "s_only_5@v1" }];

export const TheWholeThing: StoryObj = { name: "The whole thing, live", render: () => <Live phone="new" route={{ name: "onboarding" }} /> };

export const WelcomeScreen: StoryObj = { ...story(<Welcome onStart={no} onJoin={no} onPractice={no} onSkip={no} />), name: "Welcome" };

const naming = { onChange: no, onNext: no, onBack: no, action: "That\u2019s me" };
const mine = {
  ...naming,
  title: "What do they call you?",
  label: "Your name",
  placeholder: "Grandpa, Mom, Alex",
  hint: "This is you. You’ll look the same on everyone’s phone."
};
export const YourNameEmpty: StoryObj = { ...story(<NameYourself {...mine} value="" />), name: "Your name, before typing" };
export const YourName: StoryObj = { ...story(<NameYourself {...mine} value="Alex" />), name: "Your name, typed" };
export const YourNameProblem: StoryObj = {
  ...story(<NameYourself {...mine} value="Me" error={"Please use a real name your family knows, not \u201CMe\u201D."} />),
  name: "Your name, not accepted"
};
export const WhoIsItFor: StoryObj = { ...story(<HowMany me="Alex" onPick={no} onBack={no} />), name: "Two of you, or a group" };
export const TheirName: StoryObj = {
  ...story(
    <NameThem {...naming} title="Who is the other person?" label="Their name" hint="Use the name you’d say on the phone." value="Maya" seated={["Alex"]} action="Add Maya" />
  ),
  name: "Their name"
};

const says = (presetId: LivePresetId, name: string): StoryObj => ({
  ...story(<HowTheySayIt seat={{ ...MAYA, presetId }} onPick={no} onNext={no} onBack={no} />),
  name: `How Maya says it, ${name}`
});
export const SaysEasyPieces = says("cs_kid_3@v1", "easy set");
export const SaysPieces = says("cs_std_3@v1", "bigger set");
export const SaysFourNumbers = says("n_4@v1", "four numbers");
export const SaysSixNumbers = says("n_6@v1", "six numbers");
export const SaysTwoWords = says("w_2@v1", "two words");
export const SaysThreeWords = says("w_3@v1", "three words");
export const SaysShapes = says("s_only_5@v1", "only shapes");
export const SaysColors = says("c_only_5@v1", "only colors");
export const ChangeSomeone: StoryObj = {
  ...story(<HowTheySayIt seat={{ name: LONG, presetId: "n_4@v1" }} onPick={no} onNext={no} onBack={no} onRename={no} onRemove={no} />),
  name: "Changing someone already there"
};

const table = { groupName: "Our family", onGroupName: no, period: 120 as const, onSeat: no, onAdd: no, onPeriod: no, onNext: no, onBack: no };
export const TheTwoOfYou: StoryObj = { ...story(<Everyone {...table} kind="pair" seats={[ALEX, MAYA]} canAdd={false} />), name: "The two of you" };
export const GroupOfThree: StoryObj = { ...story(<Everyone {...table} kind="group" seats={[ALEX, MAYA, SAM]} canAdd />), name: "A group of three" };
export const GroupOfFive: StoryObj = { ...story(<Everyone {...table} kind="group" seats={GROUP} canAdd />), name: "A bigger group" };
export const SameNameTwice: StoryObj = {
  ...story(<Everyone {...table} kind="group" seats={[ALEX, MAYA, { ...SAM, name: "Maya" }]} canAdd problem="Two people are called Maya. Tap one to change the name." />),
  name: "Two people with one name"
};
export const HowLong: StoryObj = { ...story(<HowOften period={120} onPick={no} onDone={no} onBack={no} />), name: "How long a code lasts" };
export const HowLongTooShort: StoryObj = {
  ...story(<HowOften period={30} slowReader="Maya" onPick={no} onDone={no} onBack={no} />),
  name: "How long a code lasts, too short for Maya"
};
export const NextInGroup: StoryObj = {
  ...story(<NameThem {...naming} title="Who is next?" label="Their name" placeholder="Uncle Sam, Priya, Jo" hint="Use the name you’d say on the phone." value="" seated={["Alex", "Maya"]} action="Add them" />),
  name: "The next person"
};
export const GroupName: StoryObj = {
  ...story(
    <NameTheGroup {...naming} title="What is this group called?" label="Group name" hint="Everyone in it sees this name." value="Our family" names={GROUP.map((s) => s.name)} action="Save" />
  ),
  name: "Naming the group"
};
export const ChildsPhone: StoryObj = { ...story(<WhoseHands me="Alex" child={false} onPick={no} onBack={no} />), name: "Is it a child\u2019s phone" };

const EASY = { presetId: "cs_kid_3@v1" as const, canonical: "blue:square|green:triangle|yellow:star", spoken: "Blue Square, Green Triangle, Yellow Star", ...EXAMPLES["cs_kid_3@v1"] };
export const PracticeLive: StoryObj = { ...story(<Practice me="Alex" caller={MAYA} period={120} onDone={no} onBack={no} />), name: "Practice, try it" };

const code = (presetId: LivePresetId, spoken: string, canonical: string) => ({ presetId, canonical, spoken, ...EXAMPLES[presetId] });
const check = (name: string, props: Partial<React.ComponentProps<typeof PracticeCheck>>): StoryObj => ({
  ...story(<PracticeCheck caller={MAYA} code={EASY} onAnswer={no} onSkip={no} onBack={no} {...props} />),
  name
});
const WORDS = code("w_2@v1", "maple, lantern", "maple|lantern");
export const PracticeHalfway = check("Practice, halfway", { startWith: "blue:square" });
export const PracticeAgain = check("Practice, one more try", { missed: true });
export const PracticeAllPieces = check("Practice, bigger set", {
  code: code("cs_std_3@v1", "Red Heart, Orange Diamond, Black Circle", "red:heart|orange:diamond|black:circle"),
  startWith: "red:heart"
});
export const PracticeNumbers = check("Practice, numbers", { code: code("n_6@v1", "482917", "482917"), startWith: "48" });
export const PracticeShapes = check("Practice, shapes", {
  code: code("s_only_5@v1", "Circle, Square, Triangle, Star, Heart", "circle|square|triangle|star|heart"),
  startWith: "circle"
});
export const PracticeColors = check("Practice, colors", {
  code: code("c_only_5@v1", "Red, Blue, Yellow, Green, Orange", "red|blue|yellow|green|orange"),
  startWith: "red"
});
export const PracticeWords = check("Practice, words", { caller: SAM, code: WORDS });
export const PracticeWordsShown = check("Practice, words shown", { caller: SAM, code: WORDS, startUncovered: true });
export const PracticeMatched: StoryObj = { ...story(<PracticeSame name="Maya" myName="Alex" code={EASY} onNext={no} onBack={no} />), name: "Practice, same code" };
export const PracticeYourTurn: StoryObj = {
  ...story(<YourTurn name="Maya" code={code("n_4@v1", "4729", "4729")} onNext={no} onBack={no} />),
  name: "Practice, when you are the caller"
};
export const PracticeMissed: StoryObj = { ...story(<PracticeDifferent name="Maya" myName="Alex" onNext={no} onBack={no} />), name: "Practice, different code" };

const phone = { onTogether: no, onApart: no, onLater: no, onBack: no };
export const TheirPhone: StoryObj = { ...story(<OtherPhone {...phone} kind="pair" others={["Maya"]} />), name: "Their phone" };
export const TheirPhones: StoryObj = {
  ...story(<OtherPhone {...phone} kind="group" others={GROUP.slice(1).map((s) => s.name)} />),
  name: "Everyone else\u2019s phones"
};
