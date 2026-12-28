import React, { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, Platform, useWindowDimensions, View, type LayoutChangeEvent, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import type { RefreshPeriod } from "../../../core/otp";
import { requireDeviceAuth, type DeviceAuthResult } from "../../../storage/deviceAuth";
import { Block, Digits, Field, fitSize, GUTTER, Land, Person, Screen, T, Tap, useAppTheme } from "../../../ui";

/** Room between the gutters. Starts at an ordinary phone and corrects itself once measured. */
export function useRoom(start = 350): [number, (e: LayoutChangeEvent) => void] {
  const [w, setW] = useState(start);
  return [w, (e) => setW(Math.floor(e.nativeEvent.layout.width))];
}

/** Figures give way before words do: 1 on an ordinary phone, smaller on a short one. */
export function useStature(): number {
  const { height } = useWindowDimensions();
  return Math.max(0.4, Math.min(1, (height - 400) / 300));
}

export function Pad({ children, gap = 12 }: { children: React.ReactNode; gap?: number }) {
  return <View style={{ paddingHorizontal: GUTTER, gap }}>{children}</View>;
}

/** Pushes to the bottom of a `Screen` and stands right on the foot, with no gap. */
export function Floor({ children, flush }: { children: React.ReactNode; /** The screen already has side margins */ flush?: boolean }) {
  return <View style={{ marginTop: "auto", marginBottom: -32, paddingHorizontal: flush ? 0 : GUTTER }}>{children}</View>;
}

/** An edge-to-edge warning. */
export function Strip({ title, children }: { title?: string; children?: React.ReactNode }) {
  const t = useAppTheme();
  return (
    <View accessibilityRole="alert" style={{ backgroundColor: t.cautionSoft, paddingHorizontal: GUTTER, paddingVertical: 12, borderTopWidth: t.isHighContrast ? 6 : 0, borderTopColor: t.caution, borderBottomWidth: t.isHighContrast ? 6 : 0, borderBottomColor: t.caution }}>
      {title ? (
        <T size="lead" bold color={t.caution}>
          {title}
        </T>
      ) : null}
      {children ? <T color={t.caution}>{children}</T> : null}
    </View>
  );
}

/** Long names stay whole under their figure; inside a sentence the first word is enough. */
export function short(name: string): string {
  const n = name.trim();
  return n.length > 14 ? n.split(/\s+/)[0].slice(0, 16) : n;
}

export function listNames(names: string[], max = 3): string {
  const n = names.map(short);
  if (n.length > max) return `${n.slice(0, max - 1).join(", ")} and ${n.length - max + 1} more`;
  return n.length < 2 ? (n[0] ?? "") : `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`;
}

export function Shout({ children, max = 64 }: { children: string; max?: number }) {
  const [room, onLayout] = useRoom();
  return (
    <T onLayout={onLayout} size={fitSize(children, room, max, 24)} bold accessibilityRole="header">
      {children}
    </T>
  );
}

/** The thick line things stand on. */
export function Shelf({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const t = useAppTheme();
  return <View style={[{ borderBottomWidth: 6, borderBottomColor: t.surfaceMuted }, style]}>{children}</View>;
}

/**
 * Everyone on one line, edge to edge and shoulder to shoulder, as tall as the width allows.
 * Give it a full-bleed spot.
 */
export function Across({ names, fallen = [], tall = 380 }: { names: string[]; fallen?: string[]; tall?: number }) {
  const [width, onLayout] = useRoom(0);
  const stature = useStature();
  const shown = names.slice(0, 6);
  const wide = shown.reduce((sum, n) => sum + (fallen.includes(n) ? 1 : 0.6), 0);
  const h = Math.min(Math.round(tall * stature), Math.floor(width / wide));
  return (
    <View onLayout={onLayout} style={{ minHeight: 40, flexDirection: "row", alignItems: "flex-end", justifyContent: "center" }}>
      {(h > 0 ? shown : []).map((n, i) => (
        <Land key={`${n}-${i}`} delay={i * 70}>
          <Person name={n} height={h} fallen={fallen.includes(n)} />
        </Land>
      ))}
    </View>
  );
}

/** They have each other now. The figures fill the width and the words stand under them. */
export function Together({ names, title, children, foot }: { names: string[]; title: string; children?: React.ReactNode; foot: React.ReactNode }) {
  const isShort = useStature() < 0.9;
  // The words say what to do next, so on a short phone it is the figures that shrink.
  return (
    <Screen tone="board" bleed gap={isShort ? 8 : 18} foot={foot}>
      <View style={{ flexGrow: 1, justifyContent: "flex-end" }}>
        <Shelf>
          <Across names={names} tall={isShort ? 170 : 380} />
        </Shelf>
      </View>
      <Pad gap={6}>
        <Shout max={isShort ? 32 : 56}>{title}</Shout>
        {children}
      </Pad>
    </Screen>
  );
}

/** A phone, seen from the front. */
export function PhoneShape({ children, width = 128, height = 218 }: { children?: React.ReactNode; width?: number; height?: number }) {
  const t = useAppTheme();
  return (
    <View style={{ width, height, borderWidth: 8, borderBottomWidth: 22, borderColor: t.ink, justifyContent: "flex-end", alignItems: "center", overflow: "hidden" }}>
      {children}
    </View>
  );
}

/** One person on their own shelf, big enough to tap while holding a phone out. */
export function PersonShelf({
  name,
  note,
  fallen,
  height,
  onPress
}: {
  name: string;
  note?: string;
  fallen?: boolean;
  height: number;
  onPress?: () => void;
}) {
  const t = useAppTheme();
  // A very long surname needs the room more than the figure does.
  const longest = Math.max(...name.split(/[\s-]+/).map((w) => w.length));
  const h = longest > 12 ? Math.min(height, 88) : height;
  const body = (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-end",
        gap: 12,
        minHeight: height + 16,
        borderBottomWidth: 6,
        borderBottomColor: t.surfaceMuted,
        paddingHorizontal: GUTTER,
        paddingTop: 12
      }}
    >
      <View style={{ flex: 1, minWidth: 0, paddingBottom: 12 }}>
        <T size={fitSize(name, 210, height > 90 ? 36 : 28, 20)} bold>
          {name}
        </T>
        {note ? <T quiet>{note}</T> : null}
      </View>
      <Land key={String(fallen)}>
        <Person name={name} height={h} fallen={fallen} />
      </Land>
    </View>
  );
  return onPress ? (
    <Tap label={note ? `${name}, ${note}` : name} onPress={onPress}>
      {body}
    </Tap>
  ) : (
    body
  );
}

/* ------------------------------------------------------- How often */

export const everySo: Record<RefreshPeriod, string> = {
  30: "every 30 seconds",
  60: "every minute",
  120: "every 2 minutes",
  300: "every 5 minutes"
};

/* -------------------------------------------------------- Scanning extras */

/** Stands in for the camera on a computer. Never on a phone: nobody there has a QR code as text. */
export function PasteCode({
  value,
  onChange,
  onUse,
  action = "Use this QR code"
}: {
  value: string;
  onChange: (v: string) => void;
  onUse: () => void;
  action?: string;
}) {
  if (Platform.OS !== "web") return null;
  return (
    <View style={{ gap: 12 }}>
      <Pad>
        <Field
          label="Only on a computer: paste the QR code’s text"
          value={value}
          onChangeText={onChange}
          autoCapitalize="none"
          autoCorrect={false}
          numberOfLines={1}
        />
      </Pad>
      <Block label={action} kind="second" disabled={!value.trim()} onPress={onUse} />
    </View>
  );
}

/** Turns the store's precise complaints into something you could say out loud. */
export function sayError(e: unknown, fallback = "That didn’t work. Try again."): string {
  const m = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  const plain: Array<[RegExp, string]> = [
    [/expired|expiry|valid timestamps/i, "That picture is more than 10 minutes old. Ask for a new one."],
    [/in the future/i, "The clocks on the two phones don’t agree. Set both to automatic time, then try again."],
    [/already used/i, "That picture was used already. Start again with a new one."],
    [/not newer than local/i, "This phone already has that change."],
    [/update QR does not match|signature is invalid/i, "That QR code is for a different group, or it is too old. Ask them to pair with you again."],
    [/no longer includes your member/i, "You’re not in this group any more. Ask whoever runs it to add you again."],
    [/group or pair type|Not a valid Update/i, "That QR code isn’t for this group."],
    [/Not a valid in-person/i, "That isn’t a Family OTP QR code. Ask them to open Family OTP and show you theirs."],
    [/remote connect QR #1/i, "That isn’t the first picture. Ask for the one Family OTP made."],
    [/reply QR #2 does not match/i, "That picture answers a different one. Ask them to use the newest picture you sent."],
    [/remote connect reply|reply QR #2/i, "That isn’t the picture they sent back. Ask them for the second one."],
    [/different transfer|different phone move/i, "That part is from another move. Start over and scan them all again."],
    [/checksum failed/i, "Something got lost on the way. Start over and scan them all again."],
    [/Not a valid Move|Move bundle part|Move QR part/i, "That isn’t one of the QR codes from your old phone."],
    [/can't both be|Both people can't/i, "You can’t both have the same name. Add a last initial or a nickname."],
    [/too large \(/i, "There’s too much here to move in one go. Remove groups you no longer use, or join them again on the new phone."],
    [/member is not part/i, "That person isn’t in this group."],
    [/JSON|base64|Unexpected|Unsupported|payload|Invalid/i, "That QR code couldn’t be read. Try scanning it again."]
  ];
  for (const [re, say] of plain) if (re.test(m)) return say;
  return m || fallback;
}

/** Android's back button goes one step back while `on`, instead of dropping the whole flow. */
export function useStepBack(on: boolean, back: () => void) {
  const latest = useRef(back);
  latest.current = back;
  useEffect(() => {
    if (!on || Platform.OS === "web") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      latest.current();
      return true;
    });
    return () => sub.remove();
  }, [on]);
}

/* ------------------------------------------------------------ Phone lock */

export type Unlock = DeviceAuthResult | "pending";

/** Asks for the phone's own lock as soon as the screen opens, and again when told to. */
export function useUnlock(reason: string, mock?: DeviceAuthResult, off = false): [Unlock, () => void] {
  const [state, setState] = useState<Unlock>("pending");
  const ask = useCallback(() => {
    if (!off) void requireDeviceAuth(reason, mock).then(setState);
  }, [reason, mock, off]);
  useEffect(ask, [ask]);
  return [state, ask];
}

/** The QR code's own place, still blank. It fills in right here once the phone is unlocked. */
export function Blank({ state, who, height = 390 }: { state: Unlock; who: string; height?: number }) {
  return (
    <View style={{ backgroundColor: "#FFFFFF", minHeight: height, justifyContent: "flex-end", padding: GUTTER }}>
      <T size={height < 300 ? 34 : 44} bold color="#2B0319">
        {state === "pending"
          ? "Unlock this phone to show it."
          : state === "error"
            ? "The phone lock didn’t answer."
            : `Still hidden from ${who}.`}
      </T>
    </View>
  );
}

/** How big a QR code can be when `taken` is spoken for by the words and buttons around it. */
export function useQrSide(taken: number): [number, (e: LayoutChangeEvent) => void] {
  const { height } = useWindowDimensions();
  const [width, onLayout] = useRoom(320);
  return [Math.min(width, 520, Math.max(220, height - taken)), onLayout];
}

export function NeedsPhoneLock({ onBack, onRetry }: { onBack: () => void; onRetry: () => void }) {
  const stature = useStature();
  return (
    <Screen onBack={onBack} foot={<Block label="I turned it on" onPress={onRetry} />}>
      {/* A phone coming down from the top, with its lock still empty */}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ marginTop: -12, height: 230 * stature, overflow: "hidden", justifyContent: "flex-end" }}>
        <PhoneShape width={236} height={340}>
          <View style={{ alignSelf: "stretch", padding: 18, paddingBottom: 60 * stature }}>
            <Digits value="" length={4} size={44} />
          </View>
        </PhoneShape>
      </View>
      <Shout max={48}>Put a lock on this phone first</Shout>
      <T size="lead">Family OTP only lets people in from a phone with a passcode, fingerprint or face lock. Turn one on in your phone’s Settings, then come back.</T>
      <T quiet>You can still join someone else’s group and check codes without one.</T>
    </Screen>
  );
}
