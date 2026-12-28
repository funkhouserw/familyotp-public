import React, { useEffect, useState } from "react";
import { BackHandler, useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import { useAppTheme } from "../../design/theme";
import { getScopeTitle } from "../../design/formatters";
import { useFamilyOtp, type ScopeMeta } from "../../state/store";
import { Block, callName, Land, Pair, People, Person, Plain, Screen, T, Tap } from "../../ui";
import { farAwayRoute, isWaitingPair } from "./pairing/far";
import type { AppRoute } from "./types";

/* ------------------------------------------------- People standing on lines */

export interface Stander {
  key: string;
  /** The big word */
  name: string;
  note?: string;
  /** Who is drawn. One name for a person, several for a group. */
  figures: string[];
  fallen?: string[];
  label: string;
  onPress: () => void;
}

export function useBox(width: number, height: number) {
  const [box, setBox] = useState({ width, height });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (w > 0 && h > 0) setBox((b) => (Math.abs(b.width - w) < 1 && Math.abs(b.height - h) < 1 ? b : { width: w, height: h }));
  };
  return { ...box, onLayout };
}

/** The phone's text size. `big` is where names stop sharing a line. */
export function useTextScale() {
  const { fontScale } = useWindowDimensions();
  const scale = fontScale || 1;
  return { scale, big: scale >= 1.25 };
}

const em = (c: string) =>
  /[mwMW@]/.test(c) ? 0.9 : /[iljtfrI1.,'’]/.test(c) ? 0.4 : /[A-Z]/.test(c) ? 0.68 : c.codePointAt(0)! > 0x2e7f ? 1.05 : 0.6;
export const ems = (text: string) => [...text].reduce((n, c) => n + em(c), 0);
/** Width of the longest unbreakable part, in ems. */
export const longestEm = (text: string) => Math.max(0.6, ...text.replace(/-/g, "- ").split(/\s+/).map(ems));

/** Type size that keeps every word whole. All measures are what lands on the screen, so the phone's own scaling is taken back out. */
export function fitWords(text: string, width: number, scale: number, max: number, min = 18): number {
  return Math.max(min, Math.min(max, Math.floor(width / longestEm(text)))) / scale;
}

/** The tallest a row of figures can be and still fit side by side. */
export function crowdHeight(count: number, lying: number, width: number, max: number): number {
  const units = (count - lying) * 0.6 + lying;
  return Math.floor(Math.min(max, (width - 3 * (count - 1)) / units));
}

/** One line each: the figure, and the name standing next to it as large as it will go. */
export function Lines({ items, width, height }: { items: Stander[]; width: number; height: number }) {
  const t = useAppTheme();
  const { scale, big } = useTextScale();
  const alone = items.length === 1;
  const row = big ? 104 : Math.max(108, Math.min(alone ? 440 : 290, Math.floor(height / Math.max(1, items.length))));
  return (
    <View>
      {items.map((p, i) => {
        const shown = Math.min(6, p.figures.length);
        const lying = Math.min(shown, p.fallen?.length ?? 0);
        // At large text sizes a group, or anyone with a very long name, stands under the words. Beside them there is no room for both.
        const under = big && (shown > 1 || (width * 0.73 - 56) / longestEm(p.name) < 30);
        // The only person here, lying down: right across the shelf, with the words beneath.
        const over = alone && shown === 1 && lying === 1 && !big;
        const share = over ? 0.86 : under ? (shown > 1 ? 0.8 : 0.27) : big ? 0.27 : shown > 1 || alone ? 0.5 : 0.36;
        const tall = crowdHeight(shown, lying, width * share, big ? 120 : over ? (row - 110) / 0.6 : row - 22);
        const taken = under || over ? 0 : tall * ((shown - lying) * 0.6 + lying) + 3 * (shown - 1) + 16;
        const words = (
          <View style={{ flex: under || over ? undefined : 1, minWidth: 0, paddingBottom: under ? 0 : 14, paddingTop: 8 }}>
            <T bold size={fitWords(p.name, width - 40 - taken, scale, big ? 56 : row > 160 ? 46 : 34)}>
              {p.name}
            </T>
            {p.note ? <T>{p.note}</T> : null}
          </View>
        );
        return (
          <Tap key={p.key} label={p.label} onPress={p.onPress}>
            <View
              style={{
                minHeight: row,
                paddingHorizontal: 20,
                flexDirection: under || over ? "column" : "row",
                justifyContent: over ? "flex-end" : undefined,
                alignItems: under || over ? "stretch" : "flex-end",
                gap: under ? 8 : 16,
                borderBottomWidth: 6,
                borderBottomColor: t.surfaceMuted
              }}
            >
              {under ? words : null}
              <Land key={String(lying)} delay={i * 70} turn={i % 2 ? -5 : 5}>
                <People names={p.figures} height={tall} fallen={p.fallen} />
              </Land>
              {under ? null : words}
            </View>
          </Tap>
        );
      })}
    </View>
  );
}

/** Two to a line with names underneath, for when there are too many to give each their own. */
export function Pairs({ items, width, height }: { items: Stander[]; width: number; height: number }) {
  const t = useAppTheme();
  const { scale } = useTextScale();
  const rows: Stander[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  const col = (width - 40) / 2;
  const row = Math.max(168, Math.min(250, Math.floor(height / rows.length)));
  return (
    <View>
      {rows.map((r, ri) => (
        <View key={r[0].key} style={{ minHeight: row }}>
          <View style={{ position: "absolute", left: 0, right: 0, top: row - 60, height: 6, backgroundColor: t.surfaceMuted }} />
          <View style={{ flexDirection: "row", paddingHorizontal: 20 }}>
            {r.map((p, i) => {
              const shown = Math.min(6, p.figures.length);
              const lying = Math.min(shown, p.fallen?.length ?? 0);
              const tall = crowdHeight(shown, lying, col - 20, row - 62);
              return (
                <Tap key={p.key} label={p.label} onPress={p.onPress} style={{ width: col }}>
                  <View style={{ height: row - 54, paddingBottom: 6, alignItems: "center", justifyContent: "flex-end" }}>
                    <Land delay={(ri * 2 + i) * 50} turn={i ? -5 : 5}>
                      <People names={p.figures} height={tall} fallen={p.fallen} />
                    </Land>
                  </View>
                  <View style={{ paddingTop: 6, paddingBottom: 10, paddingHorizontal: 4 }}>
                    <T bold center size={fitWords(p.name, col - 8, scale, 28, 16)}>
                      {p.name}
                    </T>
                    {p.note ? (
                      <T size="small" center>
                        {p.note}
                      </T>
                    ) : null}
                  </View>
                </Tap>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

export function Standing(props: { items: Stander[]; width: number; height: number }) {
  const { big } = useTextScale();
  const tight = props.items.some((p) => longestEm(p.name) * 17 > (props.width - 40) / 2 - 8);
  return props.items.length <= 4 || big || tight ? <Lines {...props} /> : <Pairs {...props} />;
}

/* --------------------------------------------------------- What a group is called */

export const othersIn = (s: ScopeMeta) => s.members.filter((m) => m.memberId !== s.myMemberId);

/**
 * Why someone is lying down.
 *   new     their phone has never scanned this key
 *   again   the key changed here and theirs is the old one
 *   update  the key is fine, their phone just doesn't have the latest list yet
 * With `new` and `again` a check cannot pass, so it is never offered.
 */
export type Trouble = "new" | "again" | "update";

export function troubleOf(s: ScopeMeta, memberId: string): Trouble | undefined {
  if (s.unpairedMemberIds?.includes(memberId)) return "new";
  const others = othersIn(s);
  const listed = others.some((m) => s.updatePendingMemberIds.includes(m.memberId));
  const pending = listed ? s.updatePendingMemberIds.includes(memberId) : Boolean(s.needsRepair || s.pendingPairUpdate);
  return pending ? (s.needsRepair ? "again" : "update") : undefined;
}

export const cannotPass = (s: ScopeMeta, memberId: string) => ["new", "again"].includes(troubleOf(s, memberId) ?? "");

export const TROUBLE: Record<Trouble, string> = {
  new: "Not paired yet",
  again: "Needs to pair again",
  update: "Needs to scan a new QR code"
};

/** People lying down, worst first. */
export function waiting(s: ScopeMeta): Array<{ id: string; name: string; why: Trouble }> {
  const all = othersIn(s).flatMap((m) => {
    const why = troubleOf(s, m.memberId);
    return why ? [{ id: m.memberId, name: m.name, why }] : [];
  });
  const rank: Trouble[] = ["new", "again", "update"];
  return all.sort((a, b) => rank.indexOf(a.why) - rank.indexOf(b.why));
}

export function waitingWords(s: ScopeMeta): string | undefined {
  const all = waiting(s);
  if (all.length === 0) return undefined;
  const { why } = all[0];
  if (s.kind === "pair") return TROUBLE[why];
  const same = all.filter((w) => w.why === why);
  if (same.length > 1) {
    const who = same.length === othersIn(s).length ? "Nobody" : `${same.length}`;
    if (why === "new") return who === "Nobody" ? "Nobody is paired yet" : `${who} aren’t paired yet`;
    return `${same.length} ${why === "again" ? "need to pair again" : "need to scan a new QR code"}`;
  }
  const n = callName(same[0].name);
  return why === "new" ? `${n} isn’t paired yet` : `${n} ${why === "again" ? "needs to pair again" : "needs to scan a new QR code"}`;
}

/* ---------------------------------------------------------------- The screens */

/** For a child there is nothing to do here but fetch someone, so the picture says that. */
export function AskGrownUp({ name, onBack }: { name: string; onBack: () => void }) {
  const { width, height, onLayout } = useBox(390, 844);
  const { scale } = useTextScale();
  const tall = Math.max(150, Math.min(height * (height < 700 ? 0.48 : 0.58), width * 1.2));
  return (
    <View style={{ flex: 1 }} onLayout={onLayout}>
      <Screen tone="board" onBack={onBack} bleed gap={0}>
        <View style={{ height: tall, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", overflow: "hidden" }}>
          <Land style={{ marginLeft: 20 }}>
            <Person name={name} height={width * 0.42} fallen />
          </Land>
          <Land delay={140} turn={-4} style={{ marginBottom: -tall * 0.12, marginRight: -12 }}>
            <Person name="A grown-up" height={tall * 1.1} />
          </Land>
        </View>
        <Ledge />
        <View style={{ paddingHorizontal: 20, paddingTop: 18, gap: 8 }}>
          <T bold accessibilityRole="header" size={fitWords("grownup.w", width - 40, scale, 68)}>
            {"Get a\ngrown-up"}
          </T>
          <T size="lead">{callName(name)} isn’t ready yet.</T>
        </View>
      </Screen>
    </View>
  );
}

function Ledge() {
  const t = useAppTheme();
  return <View style={{ height: 6, backgroundColor: t.surfaceMuted }} />;
}

/** Someone whose phone does not have this key. A check would fail for the wrong reason, so this comes instead. */
export function CannotCheckYet({
  name,
  myName,
  why,
  group,
  theirWord,
  canFix,
  onBack,
  onPair,
  onFar,
  onDone
}: {
  name: string;
  myName: string;
  why: "new" | "again";
  /** What this phone calls it, when it is about a group */
  group?: string;
  /** What their phone shows once it is paired: your name, or the group's shared name */
  theirWord: string;
  canFix: boolean;
  onBack: () => void;
  onPair: () => void;
  /** Only for two people. Groups have to meet. */
  onFar?: () => void;
  onDone: () => void;
}) {
  const { width, height, onLayout } = useBox(390, 844);
  const { scale, big } = useTextScale();
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setAsking(false);
      return true;
    });
    return () => sub.remove();
  }, [asking]);
  const n = callName(name);
  const low = height < 700 || big;
  const wide = Math.min(width * 1.02, big ? 200 : (height - 480) / 0.6, 420);

  if (asking) {
    const tall = low ? 104 : 270;
    const question = why === "new" ? `Does ${n}’s phone show ${group ? theirWord : "your name"}?` : `Did ${n}’s phone scan the new QR code?`;
    return (
      <View style={{ flex: 1 }} onLayout={onLayout}>
        <Screen
          tone="board"
          onBack={() => setAsking(false)}
          bleed
          gap={0}
          foot={
            <>
              <Block label="No, or I’m not sure" onPress={() => setAsking(false)} />
              <Block kind="second" label={why === "new" ? "Yes, it does" : "Yes, I saw it"} onPress={onDone} />
            </>
          }
        >
          {/* Them, and what should be on the phone they are holding */}
          <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 12, marginTop: low ? -12 : 0 }}>
            <Person name={name} height={tall} />
            <TheirPhone word={theirWord} figure={myName} tall={tall * 0.9} />
          </View>
          <Ledge />
          <View style={{ paddingHorizontal: 20, paddingTop: 16, gap: 10 }}>
            <T bold accessibilityRole="header" size={fitWords(question, width - 40, scale, low ? 30 : 42)}>
              {question}
            </T>
            <T size="lead">
              {why === "new"
                ? `Look at their phone, or ask them. If it doesn’t, the real ${n}’s code won’t match.`
                : `It already showed ${theirWord} before. Only say yes if you saw it scan.`}
            </T>
          </View>
        </Screen>
      </View>
    );
  }

  const done = <Plain label="They already scanned it" onPress={() => setAsking(true)} />;
  const far = onFar ? <Plain label={`${n} is far away`} onPress={onFar} /> : null;
  const title = why === "new" ? `${n} isn’t paired yet` : `You and ${n} need to pair again`;
  return (
    <View style={{ flex: 1 }} onLayout={onLayout}>
      <Screen
        tone="board"
        onBack={onBack}
        bleed
        gap={0}
        foot={
          canFix ? (
            <>
              <Block big={!low} label="Show the QR code" onPress={onPair} />
              {big ? null : (
                <Pair>
                  {far}
                  {done}
                </Pair>
              )}
            </>
          ) : undefined
        }
      >
        {/* Lying right across the screen, feet off the edge */}
        <View style={{ alignItems: "flex-end", overflow: "hidden", marginTop: -12 }}>
          <Land turn={3} style={{ marginRight: why === "new" ? -width * 0.07 : width * 0.08 }}>
            <Person name={name} height={Math.max(low ? 110 : 130, wide)} fallen />
          </Land>
        </View>
        <Ledge />
        <View style={{ paddingHorizontal: 20, paddingTop: 16, gap: 10 }}>
          <T bold accessibilityRole="header" size={fitWords(title, width - 40, scale, 42)}>
            {title}
          </T>
          <T size="lead">
            {why === "new"
              ? `Their phone hasn’t scanned your ${group ? `QR code for ${group}` : "QR code"}, so their code won’t match yet.`
              : group
                ? `Somebody was taken out of ${group}, or lost a phone, so this phone stopped using the old codes. ${n}’s phone still has them. Until it scans a new QR code from you, you can’t check each other.`
                : `You said a phone was lost, so the old codes with ${n} don’t work on this phone anymore. You can’t check each other until you set ${n} up again.`}
          </T>
          {canFix ? (why === "new" ? null : <T>First, make sure it’s really {n}. Talk about things only the two of you know, and take your time.</T>) : <T>Whoever set this group up has to let them in.</T>}
          {/* At large text sizes the foot has room for one thing only */}
          {big && canFix ? far : null}
          {big && canFix ? done : null}
        </View>
      </Screen>
    </View>
  );
}

function TheirPhone({ word, figure, tall }: { word: string; figure: string; tall: number }) {
  const t = useAppTheme();
  const { scale } = useTextScale();
  const wide = tall * 0.62;
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ width: wide, height: tall, borderWidth: 6, borderBottomWidth: 14, borderColor: t.ink, borderRadius: 14, marginBottom: 6, backgroundColor: t.surface, alignItems: "center", justifyContent: "flex-end", paddingBottom: 6, gap: 4 }}
    >
      <Person name={figure} height={tall * (wide > 100 ? 0.48 : 0.66)} />
      {/* Too small a phone to write on: the figure says it */}
      {wide > 100 ? (
        <T bold center size={fitWords(word, wide - 20, scale, 24, 16)}>
          {word}
        </T>
      ) : null}
    </View>
  );
}

export function LivePickMemberView({ scopeId, onGo }: { scopeId: string; onGo: (r: AppRoute) => void }) {
  const { meta, markJoinScanned, getPairingQrForScope } = useFamilyOtp();
  const { scale, big } = useTextScale();
  const box = useBox(390, 844);
  const [stuckId, setStuckId] = useState<string | null>(null);
  const home = () => onGo({ name: "home" });
  const scope = meta.scopes.find((s) => s.id === scopeId);

  if (!scope) {
    return (
      <Screen tone="board" onBack={home} foot={<Block big label="Back to everyone" onPress={home} />}>
        <T size="title">They’re not on this phone any more</T>
      </Screen>
    );
  }

  const others = othersIn(scope);
  const down = waiting(scope);
  const canFix = scope.kind === "pair" || scope.isAdmin;
  const stuck = others.find((m) => (scope.kind === "pair" || m.memberId === stuckId) && cannotPass(scope, m.memberId));

  if (stuck) {
    const name = scope.kind === "pair" ? getScopeTitle(scope) : stuck.name;
    const why = troubleOf(scope, stuck.memberId) === "new" ? "new" : "again";
    const me = scope.members.find((m) => m.memberId === scope.myMemberId)?.name || "You";
    const back = () => (scope.kind === "pair" ? home() : setStuckId(null));
    if (meta.childMode) return <AskGrownUp name={name} onBack={back} />;
    const showCode = async () => {
      const qr = await getPairingQrForScope(scopeId, stuck.memberId).catch(() => null);
      onGo(qr ? { name: "show-qr", scopeId, qr, label: stuck.name } : { name: "invite-slot", scopeId });
    };
    return (
      <CannotCheckYet
        name={name}
        myName={me}
        why={why}
        theirWord={scope.kind === "group" ? scope.sharedName : me}
        onFar={isWaitingPair(scope) ? () => onGo(farAwayRoute(scope)) : undefined}
        group={scope.kind === "group" ? getScopeTitle(scope) : undefined}
        canFix={canFix}
        onBack={back}
        onPair={() => void showCode()}
        // Back to where they now stand up with everyone else.
        onDone={() => void markJoinScanned(scopeId, stuck.memberId).then(back)}
      />
    );
  }

  const items: Stander[] = others.map((m) => {
    const why = troubleOf(scope, m.memberId);
    const blocked = why === "new" || why === "again";
    const note = why && (blocked || !meta.childMode) ? TROUBLE[why] : undefined;
    return {
      key: m.memberId,
      name: m.name,
      note,
      figures: [m.name],
      fallen: note ? [m.name] : [],
      label: [blocked ? m.name : `Check ${m.name}`, note].filter(Boolean).join(". "),
      onPress: () => (blocked ? setStuckId(m.memberId) : onGo({ name: "check", scopeId, speakerId: m.memberId }))
    };
  });
  const title = `Who in ${getScopeTitle(scope)} is calling?`;
  // Pairing starts by tapping whoever is lying down. The update is one QR code for everyone, so it goes here.
  const update = canFix && down.length > 0 && down.every((d) => d.why === "update");
  const low = box.height < 700 || big;
  const mine = () => onGo({ name: "my-code", scopeId });
  const headRoom = 64 + 38 * Math.ceil((title.length * 17) / (box.width - 100)) - 38;

  return (
    <View style={{ flex: 1 }} onLayout={box.onLayout}>
      <Screen
        tone="board"
        title={big ? undefined : title}
        onBack={home}
        bleed
        foot={
          meta.childMode ? undefined : (
            <>
              {low ? null : <Block kind="second" label="Show my code" onPress={mine} />}
              <Pair>
                {low ? <Plain label="Show my code" onPress={mine} /> : null}
                {update ? <Plain label="Show the new QR code" onPress={() => onGo({ name: "update-qr", scopeId })} /> : null}
                <Plain label="Edit group" onPress={() => onGo({ name: "scope-settings", scopeId })} />
              </Pair>
            </>
          )
        }
      >
        {big ? (
          <View style={{ paddingHorizontal: 20 }}>
            <T bold accessibilityRole="header" size={fitWords(title, box.width - 40, scale, 48)}>
              {title}
            </T>
          </View>
        ) : null}
        <Standing items={items} width={box.width} height={box.height - headRoom - 24 - (meta.childMode ? 20 : low ? 88 : 164)} />
      </Screen>
    </View>
  );
}
