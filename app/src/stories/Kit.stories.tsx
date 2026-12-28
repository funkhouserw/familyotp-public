import React, { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { View } from "react-native";
import { OTP_COLORS, OTP_SHAPES } from "../design/palette";
import {
  Block, Digits, Field, Keypad, Pair, People, Person, Pick, Piece, PieceRow, Place, Plain, Row, Say, Section,
  Switch, T, Tone, Track, type TypeSize
} from "../ui";

export default { title: "Kit", parameters: { canvas: "wide" } } satisfies Meta;

const Grounds = ({ children }: { children: () => React.ReactNode }) => (
  <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
    {(["board", "sheet"] as const).map((tone) => (
      <Tone key={tone} tone={tone} style={{ width: 430, padding: 20, gap: 24 }}>
        {children()}
      </Tone>
    ))}
  </View>
);

export const Pieces: StoryObj = {
  render: () => (
    <Tone tone="board" style={{ padding: 24, gap: 28 }}>
      {OTP_COLORS.map((c) => (
        <PieceRow key={c.id} size={112} gap={20} items={OTP_SHAPES.map((s) => ({ color: c.id, shape: s.id }))} />
      ))}
      <View style={{ flexDirection: "row", gap: 20 }}>
        <Place size={112} />
        <Place size={112} color="yellow" />
        <Place size={112} color="black" />
        <Piece shape="heart" size={112} />
        <Piece color="orange" size={112} />
      </View>
    </Tone>
  )
};

const NAMES = ["Sarah", "Maya", "Uncle Sam", "Priya", "Jo", "Helen", "Marcus", "Dee", "Tomasz", "Ana", "Wes", "Leo", "王秀英", "نور", "J", "Dad"];

export const Everyone: StoryObj = {
  render: () => (
    <Grounds>
      {() => (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 20 }}>
            {NAMES.map((n) => (
              <View key={n} style={{ alignItems: "center", gap: 4 }}>
                <Person name={n} height={120} />
                <T bold>{n}</T>
              </View>
            ))}
          </View>
          <People names={NAMES.slice(0, 6)} height={72} fallen={["Jo"]} />
        </>
      )}
    </Grounds>
  )
};

export const Words: StoryObj = {
  render: () => (
    <Grounds>
      {() => (["shout", "title", "name", "lead", "body", "small"] as TypeSize[]).map((s) => <T key={s} size={s}>{s} Hang up 0123</T>)}
    </Grounds>
  )
};

function Controls() {
  const [p, setP] = useState(60);
  const [on, setOn] = useState(true);
  const [d, setD] = useState("48");
  return (
    <>
      <View style={{ marginHorizontal: -20, gap: 12 }}>
        <Block big label="Call Sarah" />
        <Block kind="second" label="Check a texted code" />
        <Block kind="alert" label="Erase everything" />
        <Block disabled label="Two more to go" />
        <Pair><Plain label="Use our backup phrase" /><Plain label="Check the clocks" /></Pair>
      </View>
      <Pick label="How often" value={p} onChange={setP} options={[{ value: 30, label: "30 sec" }, { value: 60, label: "1 min" }, { value: 120, label: "2 min" }, { value: 300, label: "5 min" }]} />
      <Section title="People" note="Four in this group">
        <Row title="Sarah" note="Says six numbers" left={<Person name="Sarah" height={64} />} />
        <Row title="Leo" note="Needs the update" left={<Person name="Leo" height={64} fallen />} />
      </Section>
      <Switch title="Kid mode" note="Bigger pieces, fewer words" value={on} onChange={setOn} />
      <Switch title="Bigger codes" value={!on} onChange={(v) => setOn(!v)} />
      <Field label="Your name" defaultValue="Arthur" hint="This is what your family sees" />
      <Say kind="alert" title="That didn't match">Ask Maya to read it once more.</Say>
      <Say>Only read your code to someone you called yourself.</Say>
      <Track left={41} total={60} />
      <Digits value={d} length={6} />
      <Keypad onDigit={(x) => setD((v) => (v + x).slice(0, 6))} onDelete={() => setD((v) => v.slice(0, -1))} onClear={() => setD("")} />
    </>
  );
}
export const Parts: StoryObj = { render: () => <Grounds>{() => <Controls />}</Grounds> };
