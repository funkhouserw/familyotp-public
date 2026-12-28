import React, { useState } from "react";
import { View } from "react-native";
import { useAppTheme } from "../../design/theme";
import { useFamilyOtp } from "../../state/store";
import { Block, Land, Pair, People, Person, Plain, Screen, T, Tone } from "../../ui";
import { useBox } from "./PickMemberView";
import type { AppRoute } from "./types";

export function OpeningView() {
  return (
    <Tone tone="board" fill>
      <View style={{ flex: 1, justifyContent: "flex-end", padding: 20, paddingBottom: 48 }}>
        <T size="title">One moment</T>
      </View>
    </Tone>
  );
}

/* -------------------------------------------------------------------- Add */

/** Two figures on a line. How far apart they stand is the whole question on this screen. */
function Distance({ left, right, far }: { left: string; right: string; far?: boolean }) {
  const t = useAppTheme();
  return (
    <View style={{ marginHorizontal: -20, borderBottomWidth: 6, borderBottomColor: t.surfaceMuted }}>
      <View style={{ flexDirection: "row", justifyContent: far ? "space-between" : "flex-start", gap: 4, paddingHorizontal: 20 }}>
        <Land>
          <Person name={left} height={96} />
        </Land>
        <Land delay={120} turn={-6}>
          <Person name={right} height={96} />
        </Land>
      </View>
    </View>
  );
}

export function LiveAddMenuView({ onGo }: { onGo: (r: AppRoute) => void }) {
  const { meta } = useFamilyOtp();
  const me = meta.defaultDisplayName?.trim() || "You";
  return (
    <Screen title="Where are they?" onBack={() => onGo({ name: "home" })} gap={0}>
      <Distance left={me} right="Someone new" />
      <T size="name" style={{ paddingTop: 10 }}>Right next to me</T>
      <T quiet>One phone shows a QR code, the other scans it.</T>
      <View style={{ marginHorizontal: -20, gap: 10, paddingTop: 14, paddingBottom: 28 }}>
        <Block label="They scan mine" onPress={() => onGo({ name: "create" })} />
        <Block kind="second" label="I scan theirs" onPress={() => onGo({ name: "join-qr", back: { name: "add-menu" } })} />
      </View>
      <Distance left={me} right="Someone new" far />
      <T size="name" style={{ paddingTop: 10 }}>Far away</T>
      <T quiet>Text each other a picture, then call. You have 10 minutes. It only works for two people, not groups.</T>
      <View style={{ marginHorizontal: -20, paddingTop: 14 }}>
        <Block kind="second" label="Swap pictures" onPress={() => onGo({ name: "remote-swap" })} />
      </View>
      <View style={{ marginHorizontal: -20, marginTop: 20 }}>
        <Pair>
          <Plain label="Bring everyone from my old phone" onPress={() => onGo({ name: "receive-move" })} />
          <Plain label="Folders" onPress={() => onGo({ name: "folders" })} />
        </Pair>
      </View>
    </Screen>
  );
}

/* --------------------------------------------------- Something odd at startup */

/** The app was deleted and put back, and the phone still holds the old keys. */
export function StillHereView({ onKeep, onErase }: { onKeep: () => void; onErase: () => void }) {
  const [sure, setSure] = useState(false);
  if (sure) {
    return (
      <Screen
        onBack={() => setSure(false)}
        foot={
          <>
            <Block big kind="alert" label="Erase it all" onPress={onErase} />
            <Pair>
              <Plain label="No, keep everyone" onPress={onKeep} />
            </Pair>
          </>
        }
      >
        <T size="shout">Erase everyone?</T>
        <T size="lead">You’d have to pair with each person again. You can’t undo this.</T>
      </Screen>
    );
  }
  return (
    <Screen
      foot={
        <>
          <Block big label="Keep everyone" onPress={onKeep} />
          <Pair>
            <Plain label="Erase and start fresh" onPress={() => setSure(true)} />
          </Pair>
        </>
      }
    >
      <View style={{ height: 12 }} />
      <T size="shout">You’ve been here before</T>
      <T size="lead">Family OTP was on this phone once, and the people you paired with are still saved.</T>
      <T size="lead">If this phone used to belong to someone else, erase them.</T>
      <View style={{ flex: 1, justifyContent: "flex-end", marginBottom: -32, minHeight: 130 }}>
        {/* Nobody in particular: their names are not known until they are kept. */}
        <Land>
          <People names={["Ana", "Dee", "Jo", "Wes"]} height={136} />
        </Land>
      </View>
    </Screen>
  );
}

function Lying({ name, height, last, order }: { name: string; height: number; last: boolean; order: number }) {
  const t = useAppTheme();
  return (
    <View style={{ marginHorizontal: -20, paddingHorizontal: 20, flexDirection: "row", alignItems: "flex-end", gap: 16, borderBottomWidth: last ? 0 : 6, borderBottomColor: t.surfaceMuted, paddingTop: 10 }}>
      <Land delay={order * 80}>
        <Person name={name} height={height} fallen />
      </Land>
      <View style={{ flex: 1, paddingBottom: 10 }}>
        <T size="name">{name}</T>
      </View>
    </View>
  );
}

/** Names came over in the phone's own backup. Keys never do. */
export function LeftBehindView({ names, onMove, onErase }: { names: string[]; onMove: () => void; onErase: () => void }) {
  const box = useBox(390, 844);
  const [sure, setSure] = useState(false);
  if (sure) {
    return (
      <Screen
        onBack={() => setSure(false)}
        foot={
          <>
            <Block big kind="alert" label="Erase the names" onPress={onErase} />
            <Pair>
              <Plain label="Go back" onPress={() => setSure(false)} />
            </Pair>
          </>
        }
      >
        <T size="shout">Start over with nobody?</T>
        <T size="lead">You’d have to pair with each person again. You can’t undo this.</T>
      </Screen>
    );
  }
  const shown = names.slice(0, 3);
  const lying = Math.min(150, (box.width - 40) / 1.6);
  return (
    <View style={{ flex: 1 }} onLayout={box.onLayout}>
      <Screen
        tone="board"
        foot={
          <>
            <Block big label="I have my old phone" onPress={onMove} />
            <Pair>
              <Plain label="I don’t, start fresh" onPress={() => setSure(true)} />
            </Pair>
          </>
        }
      >
        <View style={{ height: 4 }} />
        <T size={52} bold accessibilityRole="header">
          Only the names came over.
        </T>
        <T size="lead">The codes are still on your old phone. You can’t check anyone here until you move them.</T>
        <View style={{ flex: 1, justifyContent: "flex-end", marginBottom: -32 }}>
          {shown.map((n, i) => (
            <Lying key={n} name={n} order={i} last={i === shown.length - 1} height={shown.length > 2 ? 118 : lying} />
          ))}
        </View>
      </Screen>
    </View>
  );
}
