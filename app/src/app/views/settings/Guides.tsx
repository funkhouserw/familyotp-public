import React, { useState } from "react";
import { View } from "react-native";
import { useFamilyOtp } from "../../../state/store";
import { GUTTER, Person, Plain, Say, Screen, Section, T, Tone } from "../../../ui";
import { FONT_LICENSE } from "../../../ui/fontLicense";
import type { AppRoute } from "../types";
import { Bleed, Crowd, everyoneElse, Split, useBoard, useFit, useWidth } from "./bits";

const two = (n: number) => String(n).padStart(2, "0");

/** Big enough to hold next to another phone. */
export function ClockFace({ nowSec }: { nowSec: number }) {
  const [w, onLayout] = useWidth();
  const { fs, big } = useFit();
  const now = new Date(nowSec * 1000);
  const off = -now.getTimezoneOffset();
  const abs = Math.abs(off);
  const h12 = now.getHours() % 12 || 12;
  const time = `${h12}:${two(now.getMinutes())}`;
  return (
    <View onLayout={onLayout} style={{ gap: 4 }}>
      <View style={{ flexDirection: big ? "column" : "row", alignItems: big ? "flex-start" : "flex-end", gap: big ? 0 : 10 }}>
        <T size={Math.floor(Math.min(132, w / (big ? 2.4 : 2.95)) / fs)} bold tabular style={{ letterSpacing: -4 }}>
          {time}
        </T>
        <View style={big ? { flexDirection: "row", gap: 10 } : { paddingBottom: 14 }}>
          <T size="name" tabular>
            {two(now.getSeconds())}
          </T>
          <T size="name">{now.getHours() < 12 ? "am" : "pm"}</T>
        </View>
      </View>
      <T quiet>
        {now.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
        {"\n"}Time zone {off >= 0 ? "+" : "-"}
        {two(Math.floor(abs / 60))}:{two(abs % 60)}
      </T>
    </View>
  );
}

export function LivePrivacyView({ back, onGo, only }: { back?: AppRoute; onGo: (r: AppRoute) => void; only?: "clock" | "limits" }) {
  const { nowSec } = useFamilyOtp();
  const [tech, setTech] = useState(false);
  const [font, setFont] = useState(false);
  const leave = () => onGo(back ?? { name: "settings" });

  if (only === "clock") {
    return (
      <Screen tone="board" title="Is this phone’s clock right?" onBack={leave}>
        <View style={{ flexGrow: 1, justifyContent: "space-between", gap: 32, paddingTop: 20 }}>
          <HangUpFirst />
          <ClockFace nowSec={nowSec} />
          <View style={{ gap: 20 }}>
            <T size="title">Together? Hold it next to the other phone.</T>
            <T size="name">Even 20 seconds apart can stop codes matching.</T>
            <T size="lead">On both phones, open the phone’s own settings, find Date & Time, and turn on Set Automatically.</T>
          </View>
        </View>
      </Screen>
    );
  }

  const limits = (
    <>
      <Section title="What leaves this phone">
        <T>
          Nothing. There’s no account, nobody’s tracking you, and the app works with no signal. On Android it doesn’t even have permission to use the internet, the
          microphone or your contacts. It only changes when you update it yourself.
        </T>
      </Section>
      <View>
        <Plain label={tech ? "Hide the technical version" : "Read the technical version"} onPress={() => setTech((v) => !v)} />
        {tech ? (
          <T quiet>
            Codes are HMAC-SHA256, one direction per speaker, with separate domains (familyotp:v1:live, async, upd, backup). QR codes carry FOTP1 payloads, not web links. Pairing from far
            away uses X25519 keys that last 10 minutes, plus 6 words you both read out. Keys live in this phone’s own keychain (WHEN_UNLOCKED_THIS_DEVICE_ONLY) and are picked with
            unbiased rejection sampling.
          </T>
        ) : null}
        <Plain label={font ? "Hide the font license" : "Font license"} onPress={() => setFont((v) => !v)} />
        {font ? <T quiet>{`The letters are Gabarito, by Naipe Foundry.\n\n${FONT_LICENSE}`}</T> : null}
      </View>
    </>
  );

  if (only === "limits") {
    return (
      <Split title="What this can’t do" onBack={leave} top={<Limits />}>
        {limits}
      </Split>
    );
  }

  return (
    <Split
      title="Check the clocks"
      onBack={leave}
      gap={28}
      top={
        <View style={{ paddingHorizontal: GUTTER, paddingBottom: 28, gap: 16 }}>
          <HangUpFirst />
          <ClockFace nowSec={nowSec} />
          <T size="lead">When you’re together, hold it next to the other phone. Even 20 seconds apart can stop codes matching. On both phones, go to Date & Time in the phone’s own settings and turn on Set Automatically.</T>
        </View>
      }
    >
      <T size="title" accessibilityRole="header">
        What this can’t do
      </T>
      <Bleed>
        <Limits />
      </Bleed>
      {limits}
    </Split>
  );
}

/** "My clock must be off" is what a scammer would say, so this comes before any clock. */
function HangUpFirst() {
  return (
    <View>
      <T size="lead">Codes don’t match on a call?</T>
      <T size="title">Hang up and call them yourself.</T>
    </View>
  );
}

/** Each thing it can't do, with a picture of it happening. Grounds take turns so it reads as a strip of scenes. */
function Limits() {
  const { meta } = useFamilyOtp();
  const { pic } = useFit();
  const [w, onLayout] = useWidth(390);
  const board = useBoard();
  const names = everyoneElse(meta.scopes);
  const them = names[0] ?? "Sarah";
  const me = meta.scopes.flatMap((s) => s.members.filter((m) => m.memberId === s.myMemberId))[0]?.name ?? "Me";
  const h = pic(130);
  const room = w - 2 * GUTTER;
  const scenes: Array<{ say: string; more: string; picture: React.ReactNode }> = [
    {
      say: "A scammer can call you both at once.",
      more: "They ask the real person for a code and read it out to you, so it matches. If the call feels wrong, hang up and call back yourself.",
      picture: (
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" }}>
          <Person name={me} height={h} />
          {/* Nobody you know: a blank one, no colors of their own. */}
          <View style={{ width: h * 0.4, height: h * 1.12, backgroundColor: board.ink, borderTopLeftRadius: h * 0.2, borderTopRightRadius: h * 0.2 }} />
          <Person name={them} height={h} />
        </View>
      )
    },
    {
      say: "In a group, anyone’s phone can make everyone’s codes.",
      more: "If you’d send them money, set up just the two of you.",
      picture: <Crowd names={(names.length > 2 ? names : ["Sarah", "Mom", "Leo", "Maya"]).slice(0, 5)} width={room} max={h} />
    },
    {
      say: "Taking someone out isn’t instant.",
      more: "Their phone can keep making codes for the group until everybody else has scanned a new QR code.",
      picture: <Person name={names[1] ?? "Mom"} height={h} fallen />
    },
    {
      say: "A stamp can’t tell if the words were changed.",
      more: "Somebody could copy it onto a different message. Check the time on it, and be careful if the text came much later.",
      picture: (
        <T size="title" tabular>
          482 913, 3:18 pm
        </T>
      )
    },
    {
      say: "It’s not for strangers at the door.",
      more: "Use it for phone calls, video calls and messages, with people you already know.",
      picture: <View style={{ alignSelf: "flex-end", width: h * 0.62, height: h, borderWidth: 8, borderBottomWidth: 0, borderColor: board.ink }} />
    }
  ];
  return (
    <View onLayout={onLayout}>
      {scenes.map((s, i) => (
        <Tone key={s.say} tone={i % 2 ? "sheet" : "board"}>
          <View style={{ paddingHorizontal: GUTTER, paddingTop: 24, paddingBottom: i === 0 || i === 4 ? 0 : 28, gap: 16, flexDirection: i === 0 || i === 4 ? "column" : "column-reverse" }}>
            <View style={{ gap: 6 }}>
              <T size="title" accessibilityRole="header">
                {s.say}
              </T>
              <T size="lead">{s.more}</T>
            </View>
            {s.picture}
          </View>
        </Tone>
      ))}
    </View>
  );
}

export function LiveKidSafetyView({ onGo }: { onGo: (r: AppRoute) => void }) {
  const { meta } = useFamilyOtp();
  const kid = meta.scopes.flatMap((s) => s.members).find((m) => m.presetId === "cs_kid_3@v1")?.name ?? "Maya";
  return (
    <Split
      title="Read this with your child"
      onBack={() => onGo({ name: "settings" })}
      top={
        <View style={{ paddingLeft: GUTTER, paddingRight: GUTTER, gap: 28 }}>
          <Rule say="Is somebody scared or in a hurry?" more="That’s when you check who it is." />
          <Rule say="They say their code first." more="Tap what you hear. Don’t read yours out before they do." />
          <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
            <View style={{ flex: 1, paddingBottom: 24 }}>
              <Rule say="It doesn’t match?" more="Hang up and go find a grown-up. You didn’t do anything wrong." />
            </View>
            <Person name={kid} height={150} />
          </View>
        </View>
      }
    >
      <Say kind="alert" title="Not for people at the door">
        Never use codes for a stranger in person or for school pickup. Teach them to find a grown-up they trust who is right there.
      </Say>
      <Section title="For you" gap={16}>
        <T>
          <T bold>Slow the codes down.</T> 2 or 5 minutes means the code won’t change halfway through a sentence.
        </T>
        <T>
          <T bold>Turn on Child Mode.</T> They see who’s calling and nothing else, and Settings needs your PIN.
        </T>
        <T>
          <T bold>Practice every few months.</T> Do it when nothing’s wrong, so everyone remembers how.
        </T>
      </Section>
    </Split>
  );
}

function Rule({ say, more }: { say: string; more: string }) {
  return (
    <View style={{ gap: 4 }}>
      <T size="title">
        {say}
      </T>
      <T size="lead">{more}</T>
    </View>
  );
}
