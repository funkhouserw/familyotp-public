import React, { useEffect, useMemo, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { View } from "react-native";
import { FamilyOtpApp, type StorybookBridge } from "../app/FamilyOtpApp";
import { deriveLiveCode, getSecondsRemaining, type LivePresetId } from "../core/otp";
import { createSeededAdultVault, createSeededChildVault, DEMO_IDS, DEMO_PARENT_PIN, DEMO_SECRETS } from "../state/demoSeeds";
import { MemoryVaultAdapter, type VaultAdapter } from "../storage/vault";
import { Block, Person, PieceRow, T, Tone, Track, sayTime } from "../ui";

/** The whole working app, next to whoever is on the other end of the call. Codes are real. */
export default { title: "The app", parameters: { canvas: "wide" } } satisfies Meta;

function useNow() {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const Table = ({ children }: { children: React.ReactNode }) => (
  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 32, padding: 32, justifyContent: "center" }}>{children}</View>
);

function Phone({ whose, ...app }: { whose: string } & React.ComponentProps<typeof FamilyOtpApp>) {
  return (
    <View style={{ gap: 8 }}>
      <T bold color="#FFFFFF">{whose}</T>
      <View style={{ width: 390, height: 844, overflow: "hidden" }}>
        <FamilyOtpApp mockAuthResult="authenticated" {...app} />
      </View>
    </View>
  );
}

const Aside = ({ children }: { children: React.ReactNode }) => (
  <Tone tone="board" style={{ width: 340, padding: 20, gap: 20, alignSelf: "flex-start", marginTop: 32 }}>{children}</Tone>
);

function Caller({ name, where, secret, scopeId, speakerId, presetId, period }: {
  name: string; where: string; secret: Uint8Array; scopeId: string; speakerId: string; presetId: LivePresetId; period: 60 | 120;
}) {
  const now = useNow();
  const code = deriveLiveCode({ secret, scopeId, speakerId, periodSeconds: period, presetId, counter: Math.floor(now / period) });
  const left = getSecondsRemaining(now, period);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 12 }}>
        <Person name={name} height={72} />
        <View style={{ flex: 1 }}>
          <T size="name">{name}</T>
          <T quiet>{where}</T>
        </View>
      </View>
      {code.colorShapes ? <PieceRow items={code.colorShapes} size={92} /> : <T size={56} bold tabular>{`${code.digits?.slice(0, 3)} ${code.digits?.slice(3)}`}</T>}
      <T>{sayTime(left)} left</T>
      <Track left={left} total={period} />
    </View>
  );
}

const sarahInSmiths = { name: "Sarah", where: "Their code for Smiths", secret: DEMO_SECRETS.smiths, scopeId: DEMO_IDS.smithsScope, speakerId: DEMO_IDS.sarahId, presetId: "n_6@v1", period: 60 } as const;
const sarahPair = { ...sarahInSmiths, where: "Their code for just the two of you", secret: DEMO_SECRETS.sarahPair, scopeId: DEMO_IDS.sarahPairScope } as const;
const maya = { name: "Maya", where: "Just the two of you", secret: DEMO_SECRETS.mayaPair, scopeId: DEMO_IDS.mayaPairScope, speakerId: DEMO_IDS.mayaId, presetId: "cs_kid_3@v1", period: 120 } as const;

export const GrandpasPhone: StoryObj = {
  render: function Render() {
    const vault = useMemo(() => createSeededAdultVault(), []);
    return (
      <Table>
        <Phone whose="Grandpa's phone" vault={vault} initialRoute={{ name: "home" }} />
        <Aside>
          <T size="name">Pretend they’re calling you</T>
          <T>On the phone, tap who’s calling. Then enter their code from this list. Try getting it wrong too.</T>
          <Caller {...maya} />
          <Caller {...sarahPair} />
          <Caller {...sarahInSmiths} />
        </Aside>
      </Table>
    );
  }
};

export const MayasPhone: StoryObj = {
  render: function Render() {
    const vault = useMemo(() => createSeededChildVault(), []);
    return (
      <Table>
        <Phone whose="Maya’s phone (she’s five)" vault={vault} initialRoute={{ name: "home" }} />
        <Aside>
          <Caller {...maya} name="Mom" where="Calling Maya" speakerId={DEMO_IDS.momId} />
          <T>Settings needs a grown-up’s PIN. It’s {DEMO_PARENT_PIN}.</T>
        </Aside>
      </Table>
    );
  }
};

export const StartingFromNothing: StoryObj = {
  render: function Render() {
    const vault = useMemo(() => new MemoryVaultAdapter(), []);
    return (
      <Table>
        <Phone whose="A new phone" vault={vault} />
      </Table>
    );
  }
};

function Two({ left, right, children }: {
  left: { whose: string; vault: VaultAdapter; route: React.ComponentProps<typeof FamilyOtpApp>["initialRoute"]; bridge: StorybookBridge };
  right: { whose: string; vault: VaultAdapter; route: React.ComponentProps<typeof FamilyOtpApp>["initialRoute"]; bridge: StorybookBridge };
  children: React.ReactNode;
}) {
  return (
    <Table>
      <Phone whose={left.whose} vault={left.vault} initialRoute={left.route} bridge={left.bridge} />
      <Aside>{children}</Aside>
      <Phone whose={right.whose} vault={right.vault} initialRoute={right.route} bridge={right.bridge} />
    </Table>
  );
}

const Carry = ({ ready, label, waiting, onPress }: { ready: boolean; label: string; waiting: string; onPress: () => void }) => (
  <Block label={ready ? label : waiting} disabled={!ready} onPress={onPress} style={{ marginLeft: -20, marginRight: 0 }} />
);

export const PairingInTheSameRoom: StoryObj = {
  render: function Render() {
    const a = useMemo(() => createSeededAdultVault(), []);
    const b = useMemo(() => new MemoryVaultAdapter(), []);
    const [qr, setQr] = useState("");
    const [sent, setSent] = useState<string>();
    const bridgeA = useMemo<StorybookBridge>(() => ({ onEmitQr: setQr }), []);
    const bridgeB = useMemo<StorybookBridge>(() => ({ incomingQr: sent }), [sent]);
    return (
      <Two
        left={{ whose: "Grandpa’s phone", vault: a, route: { name: "invite-slot", scopeId: DEMO_IDS.smithsScope }, bridge: bridgeA }}
        right={{ whose: "The new person’s phone", vault: b, route: { name: "join-qr" }, bridge: bridgeB }}
      >
        <T size="name">The camera</T>
        <T>On Grandpa’s phone, pick who’s joining. Then tap here instead of using a camera.</T>
        <Carry ready={Boolean(qr)} label="Scan the QR code" waiting="No QR code yet" onPress={() => setSent(qr)} />
      </Two>
    );
  }
};

export const PairingFarApart: StoryObj = {
  render: function Render() {
    const a = useMemo(() => createSeededAdultVault(), []);
    const b = useMemo(() => new MemoryVaultAdapter(), []);
    const [q1, setQ1] = useState("");
    const [q2, setQ2] = useState("");
    const [toA, setToA] = useState<string>();
    const [toB, setToB] = useState<string>();
    const bridgeA = useMemo<StorybookBridge>(() => ({ onEmitQr: (q) => q.startsWith("FOTP1R1.") && setQ1(q), incomingQr: toA }), [toA]);
    const bridgeB = useMemo<StorybookBridge>(() => ({ onEmitQr: (q) => q.startsWith("FOTP1R2.") && setQ2(q), incomingQr: toB }), [toB]);
    return (
      <Two
        left={{ whose: "The person inviting", vault: a, route: { name: "remote-swap" }, bridge: bridgeA }}
        right={{ whose: "The person far away", vault: b, route: { name: "remote-swap" }, bridge: bridgeB }}
      >
        <T size="name">Your texts</T>
        <T>Start on the left phone. When it shows a picture, tap here to text it to the other one.</T>
        <Carry ready={Boolean(q1)} label="Send the first picture" waiting="No picture yet" onPress={() => setToB(q1)} />
        <Carry ready={Boolean(q2)} label="Send one back" waiting="Nothing to send back yet" onPress={() => setToA(q2)} />
      </Two>
    );
  }
};

export const MovingToANewPhone: StoryObj = {
  render: function Render() {
    const a = useMemo(() => createSeededAdultVault(), []);
    const b = useMemo(() => new MemoryVaultAdapter(), []);
    const [parts, setParts] = useState<string[]>([]);
    const [sent, setSent] = useState<string[]>();
    const [code, setCode] = useState<string>();
    const bridgeA = useMemo<StorybookBridge>(() => ({ onEmitMoveParts: setParts }), []);
    const bridgeB = useMemo<StorybookBridge>(() => ({ incomingMoveParts: sent, onEmitConfirmCode: setCode }), [sent]);
    return (
      <Two
        left={{ whose: "The old phone", vault: a, route: { name: "move-phone" }, bridge: bridgeA }}
        right={{ whose: "The new phone", vault: b, route: { name: "receive-move" }, bridge: bridgeB }}
      >
        <T size="name">The camera</T>
        <T>Tap here instead of holding the new phone over the old one.</T>
        <Carry ready={parts.length > 0} label={`Scan all ${parts.length}`} waiting="Nothing to scan yet" onPress={() => setSent(parts)} />
        {code ? <T size="name">The new phone says {code}</T> : null}
      </Two>
    );
  }
};
