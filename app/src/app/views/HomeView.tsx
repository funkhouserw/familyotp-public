import React, { useEffect, useMemo, useState } from "react";
import { BackHandler, ScrollView, TextInput, useWindowDimensions, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { getScopeTitle, searchScopesAndPeople } from "../../design/formatters";
import { Tone, useAppTheme } from "../../design/theme";
import { useFamilyOtp, type ScopeMeta } from "../../state/store";
import { Block, Head, Pair, Land, People, Person, Plain, Row, Screen, T, Tap } from "../../ui";
import { FONT_BODY } from "../../ui/fonts";
import {
  AskGrownUp, cannotPass, crowdHeight, ems, fitWords, Lines, longestEm, othersIn, Standing, TROUBLE, troubleOf, useBox, useTextScale,
  waiting, waitingWords, type Stander
} from "./PickMemberView";
import { pairFigure } from "./twins";
import type { AppRoute } from "./types";

type Go = (r: AppRoute) => void;

const HOW: Record<string, string> = {
  "cs_kid_3@v1": "3 colors and shapes",
  "cs_std_3@v1": "3 colors and shapes",
  "s_only_5@v1": "5 shapes",
  "c_only_5@v1": "5 colors",
  "n_4@v1": "4 numbers",
  "n_6@v1": "6 numbers",
  "w_2@v1": "2 words",
  "w_3@v1": "3 words"
};

function open(s: ScopeMeta, onGo: Go) {
  const others = othersIn(s);
  // Whoever has no key, or an old one, goes to the page that explains it instead of a check that cannot pass.
  if (others.length === 1 && !cannotPass(s, others[0].memberId)) onGo({ name: "check", scopeId: s.id, speakerId: others[0].memberId });
  else onGo({ name: "pick-member", scopeId: s.id });
}

type Meta = ReturnType<typeof useFamilyOtp>["meta"];
const same = (a: ScopeMeta, b: ScopeMeta) => getScopeTitle(a).toLocaleLowerCase() === getScopeTitle(b).toLocaleLowerCase();
const twinsOf = (s: ScopeMeta, meta: Meta) => (s.kind === "pair" ? meta.scopes.filter((o) => o.kind === "pair" && o.id !== s.id && same(o, s)) : []);

/** Something that is true of this Sarah and not the other one. If there is nothing, their figures still differ, so say nothing. */
function tellApart(s: ScopeMeta, meta: Meta): string | undefined {
  const others = twinsOf(s, meta);
  const facts: Array<(o: ScopeMeta) => string | undefined> = [
    (o) => (["", "Just us two"].includes(o.sharedName.trim()) ? undefined : o.sharedName.trim()),
    (o) => meta.folders.find((f) => f.id === o.folderId)?.name,
    (o) => (HOW[othersIn(o)[0]?.presetId ?? ""] ? `Says ${HOW[othersIn(o)[0]!.presetId]}` : undefined)
  ];
  return others.length ? facts.find((f) => f(s) && others.every((o) => f(o) !== f(s)))?.(s) : undefined;
}

function noteFor(s: ScopeMeta, meta: Meta): string {
  const need = waitingWords(s);
  if (need) return need;
  if (s.kind === "pair") return tellApart(s, meta) ?? "Just the two of you";
  const n = othersIn(s).length;
  return `You and ${n} ${n === 1 ? "other" : "others"}`;
}

const myNameIn = (meta: Meta) => meta.defaultDisplayName?.trim() || meta.scopes.flatMap((s) => s.members.filter((m) => m.memberId === s.myMemberId))[0]?.name || "You";

/** A pair is drawn from the other person's name, as it is on every other screen; a group from everyone else in it. */
function figuresOf(s: ScopeMeta, all: ScopeMeta[]): { figures: string[]; fallen: string[] } {
  if (s.kind === "pair") {
    const n = pairFigure(s, all);
    return { figures: [n], fallen: waiting(s).length ? [n] : [] };
  }
  const down = waiting(s);
  return {
    figures: othersIn(s).map((m) => m.name),
    fallen: down.map((d) => d.name)
  };
}

/** "Check" is only promised to someone who can be checked. */
const sayWho = (s: ScopeMeta, name: string, note?: string) => {
  const stuck = othersIn(s).every((m) => cannotPass(s, m.memberId));
  return `${stuck ? "" : "Check "}${name}${note ? `. ${note}` : ""}`;
};

/* ------------------------------------------------------------------ The shelf */

/** Short names such as Uncle Sam should stay on one line if they possibly can. */
const nameWidth = (name: string, size: number, whole: boolean) => (whole && [...name].length <= 10 ? ems(name) : longestEm(name)) * size + 10;
const linesOf = (text: string, width: number, size: number) => Math.max(1, Math.ceil((ems(text) * size) / Math.max(1, width)));

/** At most this many of a group stand on the shelf; its note says how many there are. */
const CROWD = 4;
/** How wide someone stands, as a share of how tall. Lying down they are as long as they were tall. */
const unitsOf = (p: Stander) => {
  const shown = Math.min(CROWD, p.figures.length);
  const lying = Math.min(shown, p.fallen?.length ?? 0);
  return (shown - lying) * 0.62 + lying;
};

/** Column widths for one row, with a clear gap around a group so its people are not taken for their neighbor, or null when somebody would have to be drawn smaller or have a name cut. */
function columns(items: Stander[], width: number, tall: number, size: number, whole: boolean): number[] | null {
  const cols = items.map((p) => Math.max(nameWidth(p.name, size, whole), unitsOf(p) * tall + (items.length < 2 ? 0 : p.figures.length > 1 ? 36 : 10)));
  let left = width - cols.reduce((a, b) => a + b, 0);
  if (left < 0) return null;
  // Level the columns up from the narrowest, so short names are not squeezed by one long one.
  while (left > 0.5) {
    const low = Math.min(...cols);
    const lows = cols.filter((c) => c - low < 0.5).length;
    const next = Math.min(...cols.filter((c) => c - low >= 0.5), Infinity);
    const add = Math.min(left / lows, next - low);
    cols.forEach((c, i) => {
      if (c - low < 0.5) cols[i] = c + add;
    });
    left -= add * lows;
  }
  return cols;
}

interface Shelf {
  rows: Array<{ items: Stander[]; cols: number[] }>;
  tall: number;
  size: number;
  height: number;
}

/**
 * How the pinned people stand. Everyone on the shelf is the same height, a person or one of a group, and nobody's name
 * is cut. Of all the ways to split them into rows, take the one where they are big, their names are big, and it fits.
 */
function composeShelf(items: Stander[], width: number, room: number, scale: number): Shelf | null {
  // People first, groups after, so a crowd ends up in a row of its own when it needs one.
  const order = [...items].sort((a, b) => Number(a.figures.length > 1) - Number(b.figures.length > 1));
  let best: Shelf | null = null;
  let bestScore = -Infinity;
  for (let cuts = 0; cuts < 1 << (order.length - 1); cuts++) {
    const rows: Stander[][] = [[]];
    order.forEach((p, i) => {
      rows[rows.length - 1].push(p);
      if (i < order.length - 1 && cuts & (1 << i)) rows.push([]);
    });
    const units = rows.map((r) => r.reduce((n, p) => n + unitsOf(p), 0));
    const orphans = rows.filter((r) => r.length === 1 && r[0].figures.length === 1).length;
    for (const size of [30, 26, 23, 20, 17]) {
      for (const whole of [true, false]) {
        for (let tall = 200; tall >= 84; tall -= 4) {
          const cols = rows.map((r) => columns(r, width - 16, tall, size, whole));
          if (cols.some((c) => !c)) continue;
          const words = rows.map((r, ri) =>
            Math.max(
              ...r.map((p, i) => {
                const col = cols[ri]![i];
                const lines = nameWidth(p.name, size, true) <= col ? 1 : Math.max(2, linesOf(p.name, col, size));
                return lines * size * 1.2 + (p.note ? linesOf(p.note, col - 4, 16 * scale) * 22 * scale : 0) + 12;
              })
            )
          );
          const height = words.reduce((n, w) => n + w + tall + 8, 0);
          const over = Math.max(0, height - room);
          const score =
            tall - Math.max(0, 112 - tall) * 1.5 + size * 6 - (whole ? 0 : 45) - rows.length * 30 - orphans * 40 - (Math.max(...units) - Math.min(...units)) * 10 - over * 1.2;
          if (score > bestScore) {
            bestScore = score;
            best = { rows: rows.map((r, i) => ({ items: r, cols: cols[i]! })), tall, size, height };
          }
        }
      }
    }
  }
  return best;
}

function ShelfRow({ items, cols, size, tall, from }: { items: Stander[]; cols: number[]; size: number; tall: number; from: number }) {
  const t = useAppTheme();
  const { scale } = useTextScale();
  return (
    <View>
      <View style={{ position: "absolute", left: 0, right: 0, top: 0, height: tall + 8, backgroundColor: t.isHighContrast ? t.bg : t.surface, borderBottomWidth: t.isHighContrast ? 6 : 0, borderBottomColor: t.surfaceMuted }} />
      <View style={{ flexDirection: "row", paddingHorizontal: 8 }}>
        {items.map((p, i) => (
          <Tap key={p.key} label={p.label} onPress={p.onPress} style={{ width: cols[i] }}>
            <View style={{ height: tall + 8, paddingBottom: t.isHighContrast ? 6 : 0, alignItems: "center", justifyContent: "flex-end" }}>
              <Land key={String(p.fallen?.length ?? 0)} delay={(from + i) * 70} turn={i % 2 ? -6 : 6}>
                <People names={p.figures} height={tall} fallen={p.fallen} max={CROWD} />
              </Land>
            </View>
            <View style={{ paddingTop: 8, paddingBottom: 4, paddingHorizontal: 2 }}>
              <T bold center size={size / scale}>
                {p.name}
              </T>
              {p.note ? (
                <T size="small" center>
                  {p.note}
                </T>
              ) : null}
            </View>
          </Tap>
        ))}
      </View>
    </View>
  );
}

/* ----------------------------------------------------------- Everyone else, on lines */

function GroupLine({ scope, note, width, height, least, order, onPress }: { scope: ScopeMeta; note: string; width: number; height: number; least: number; order: number; onPress: () => void }) {
  const t = useAppTheme();
  const { scale } = useTextScale();
  const { meta } = useFamilyOtp();
  const { figures, fallen } = figuresOf(scope, meta.scopes);
  const name = getScopeTitle(scope);
  const shown = Math.min(6, figures.length);
  const lying = Math.min(shown, fallen.length);
  const tall = Math.max(24, crowdHeight(shown, lying, Math.min(210, width * 0.52, width - 56 - (name.length <= 12 ? ems(name) * 22 : longestEm(name) * 18)), Math.min(124, height - 18)));
  const taken = tall * ((shown - lying) * 0.6 + lying) + 3 * (shown - 1);
  const room = width - 52 - taken;
  const top = height > 116 ? 32 : 27;
  // Two short words look better on one line, if that doesn't make them small.
  const whole = room / ems(name);
  return (
    <Tap label={`${name}. ${note}`} onPress={onPress}>
      <View style={{ minHeight: Math.min(height, Math.max(least, tall + 26)), flexDirection: "row", alignItems: "flex-end", gap: 12, paddingHorizontal: 20, borderBottomWidth: 6, borderBottomColor: t.surfaceMuted }}>
        <View style={{ flex: 1, minWidth: 0, paddingTop: 10, paddingBottom: 10 }}>
          <T bold size={whole >= 21 ? Math.min(top, whole) / scale : fitWords(name, room, scale, top)}>
            {name}
          </T>
          <T style={{ lineHeight: 22 }}>{note}</T>
        </View>
        <Land key={String(lying)} delay={200 + Math.min(order, 6) * 50} turn={3} from={-10}>
          <People names={figures} height={tall} fallen={fallen} />
        </Land>
      </View>
    </Tap>
  );
}

function FolderWords({ folders, value, onChange }: { folders: Array<{ id: string; name: string }>; value: string; onChange: (id: string) => void }) {
  const t = useAppTheme();
  // Wraps, so every folder is in view.
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 20, columnGap: 22 }}>
      {folders.map((f) => {
        const on = f.id === value;
        return (
          <Tap key={f.id} role="tab" selected={on} label={f.id === "all" ? "Show everyone" : `Show only ${f.name}`} onPress={() => onChange(f.id)}>
            <View style={{ minHeight: 48, justifyContent: "center" }}>
              <View style={{ borderBottomWidth: 5, borderBottomColor: on ? t.ink : "transparent" }}>
                <T bold={on} size={20}>
                  {f.name}
                </T>
              </View>
            </View>
          </Tap>
        );
      })}
    </View>
  );
}

function Bar({ items }: { items: Array<{ label: string; say?: string; go: () => void }> }) {
  const t = useAppTheme();
  const { scale } = useTextScale();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", paddingHorizontal: 13, paddingBottom: 16, backgroundColor: t.surfaceMuted }}>
      {items.map((b) => (
        <Tap key={b.label} label={b.say ?? b.label} onPress={b.go} style={{ minHeight: 60 }} innerStyle={{ justifyContent: "center" }}>
          <T bold size={Math.min(22, 24 / scale)} style={{ paddingHorizontal: 7 }}>
            {b.label}
          </T>
        </Tap>
      ))}
    </View>
  );
}

function Asking({ width, short }: { width: number; short?: boolean }) {
  const { scale, big } = useTextScale();
  const line = Math.min(short ? 38 : 46, Math.floor((width - 40) / 7.6));
  return (
    <T
      size={big ? fitWords("calling?", width - 40, scale, 56) : line / scale}
      bold
      accessibilityRole="header"
      style={{ paddingHorizontal: 20, paddingTop: short ? 10 : 20, paddingBottom: short ? 8 : 12 }}
    >
      Who’s calling?
    </T>
  );
}

/* ----------------------------------------------------------------------- Home */

export function HomeView({ onGo, start = "home" }: { onGo: Go; start?: "home" | "find" | "change" | "mine" }) {
  const { meta } = useFamilyOtp();
  const [mode, setMode] = useState(start);

  useEffect(() => {
    if (mode === "home") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setMode("home");
      return true;
    });
    return () => sub.remove();
  }, [mode]);

  const home = () => setMode("home");
  if (mode === "mine" && meta.scopes.length) return <WhoDidYouCall onGo={onGo} onBack={home} />;
  if (meta.childMode) return <ChildHome onGo={onGo} onMine={() => setMode("mine")} />;
  if (meta.scopes.length === 0) return <NobodyYet onGo={onGo} />;
  if (mode === "find") return <Find onGo={onGo} onBack={home} />;
  if (mode === "change") return <EditPeople onGo={onGo} onBack={home} />;
  return <TableHome onGo={onGo} onFind={() => setMode("find")} onEdit={() => setMode("change")} onMine={() => setMode("mine")} />;
}

/** You, saying it: the other half of a call. Stands on whatever is below it. */
function MyTurn({ name, words, under, label, quiet, onPress }: { name: string; words: string; under: string; label: string; quiet?: boolean; onPress: () => void }) {
  const t = useAppTheme();
  const { scale, big } = useTextScale();
  const ink = quiet ? t.ink : t.accentInk;
  return (
    <Tap label={label} onPress={onPress}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 10, paddingLeft: 20, paddingTop: 6 }}>
        <Land turn={-4}>
          <Person name={name} height={78} />
        </Land>
        <View
          style={{
            flex: 1, minHeight: 64, marginBottom: 10, justifyContent: "center", paddingLeft: 24, paddingRight: 8, paddingVertical: 6,
            backgroundColor: quiet ? t.surface : t.accent, borderTopLeftRadius: 32, borderBottomLeftRadius: 32,
            borderWidth: t.isHighContrast ? 2 : 0, borderRightWidth: 0, borderColor: t.ink
          }}
        >
          <T bold size={Math.min(25, 34 / scale)} color={ink}>
            {words}
          </T>
          {big ? null : <T color={ink} style={{ lineHeight: 21 }}>{under}</T>}
        </View>
      </View>
    </Tap>
  );
}

function TableHome({ onGo, onFind, onEdit, onMine }: { onGo: Go; onFind: () => void; onEdit: () => void; onMine: () => void }) {
  const { meta } = useFamilyOtp();
  const { big } = useTextScale();
  // Two people with one name and nothing to tell them apart in words: a nickname is the cure, and Edit is where it is given.
  const twin = meta.scopes.find((s) => twinsOf(s, meta).length > 0);
  const nickname = twin ? (
    <View style={{ paddingHorizontal: 20 }}>
      <Plain label={`Two people called ${getScopeTitle(twin)}? Add a nickname`} onPress={() => onGo({ name: "scope-settings", scopeId: twinsOf(twin, meta)[0].id })} />
    </View>
  ) : null;
  const jobs = <Jobs onText={() => onGo({ name: "messages" })} onEdit={onEdit} />;
  return (
    <Tone tone="board" fill top={meta.scopes.some((s) => s.pinned) ? "lit" : "ground"} bottom="foot">
      <TableTop meta={meta} onGo={onGo} after={big ? <>{nickname}{jobs}</> : nickname} afterH={twin ? 48 : 0} />
      {big ? null : jobs}
      <MyTurn name={myNameIn(meta)} words="I’m calling" under="Show my code" label="I’m calling. Show my code" onPress={onMine} />
      <Bar
        items={[
          { label: "Find", say: "Find someone", go: onFind },
          { label: "Add", say: "Add someone", go: () => onGo({ name: "add-menu" }) },
          { label: "Settings", go: () => onGo({ name: "settings" }) }
        ]}
      />
    </Tone>
  );
}

/** A texted code is the other thing people come here to check, so it always stays in view. Editing is rare and stays quiet. */
function Jobs({ onText, onEdit }: { onText: () => void; onEdit: () => void }) {
  const t = useAppTheme();
  const { big } = useTextScale();
  const h = useWindowDimensions().height < 700 ? 48 : 56;
  return (
    <View style={{ flexDirection: "row", flexWrap: big ? "wrap" : "nowrap", alignItems: "center", gap: 20, paddingRight: 20, paddingTop: 6 }}>
      <Tap label="Check a text" onPress={onText} style={{ flexGrow: 1 }}>
        <View
          style={{
            minHeight: h, justifyContent: "center", paddingLeft: 20, paddingRight: 28, backgroundColor: t.surface,
            borderTopRightRadius: h / 2, borderBottomRightRadius: h / 2, borderWidth: t.isHighContrast ? 2 : 0, borderLeftWidth: 0, borderColor: t.ink
          }}
        >
          <T size={22} bold>Check a text</T>
        </View>
      </Tap>
      <Plain label="Edit people" onPress={onEdit} style={big ? { marginLeft: 20 } : { alignSelf: "center" }} />
    </View>
  );
}

/* ------------------------------------------------------------- Your own code */

/** The question is the safety rule: your code is only for someone you called. One tap from here to the code, for a pair or a group. */
function WhoDidYouCall({ onGo, onBack }: { onGo: Go; onBack: () => void }) {
  const { meta } = useFamilyOtp();
  const box = useBox(390, 844);
  const { big } = useTextScale();
  const [asking, setAsking] = useState<string | null>(null);
  const kid = meta.childMode;
  const mine = (s: ScopeMeta) => onGo({ name: "my-code", scopeId: s.id, back: { name: "home", at: "mine" } });
  const byPinned = [...meta.scopes].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  const items: Stander[] = kid
    ? kidPeople(meta, { ready: (n) => `Show my code to ${n}`, go: (s) => mine(s), stuck: setAsking })
    : byPinned.map((s) => {
        const name = getScopeTitle(s);
        const { figures } = figuresOf(s, meta.scopes);
        // Only a key that is missing or old matters here; someone who just needs the update has the same code.
        const down = othersIn(s).filter((m) => cannotPass(s, m.memberId));
        const nobody = down.length === othersIn(s).length;
        const note = down.length ? waitingWords(s) : tellApart(s, meta);
        return {
          key: s.id, name, note, figures, fallen: s.kind === "pair" ? (nobody ? figures : []) : down.map((m) => m.name),
          label: [nobody ? name : `Show my code for ${name}`, note].filter(Boolean).join(". "),
          onPress: () => (nobody ? onGo({ name: "pick-member", scopeId: s.id }) : mine(s))
        };
      });
  const low = box.height < 700 || big;
  if (asking) return <AskGrownUp name={asking} onBack={() => setAsking(null)} />;
  return (
    <View style={{ flex: 1 }} onLayout={box.onLayout}>
      <Screen
        tone="board"
        title="Who are you calling?"
        onBack={onBack}
        corner={big ? undefined : <Person name={myNameIn(meta)} height={low ? 64 : 76} />}
        bleed
        gap={8}
        foot={kid ? undefined : low ? <View style={{ paddingHorizontal: 20 }}><Plain label="They called me" onPress={onBack} /></View> : <Block kind="second" label="They called me" onPress={onBack} />}
      >
        <T bold style={{ paddingHorizontal: 20 }}>
          {kid ? "Only tell a grown-up you called." : "If they called you, check them first."}
        </T>
        <Standing items={items} width={box.width} height={box.height - 160 - (kid ? 20 : low ? 88 : 104)} />
      </Screen>
    </View>
  );
}

function TableTop({ meta, onGo, after, afterH }: { meta: Meta; onGo: Go; after: React.ReactNode; afterH: number }) {
  const t = useAppTheme();
  const { scale, big } = useTextScale();
  const box = useBox(390, 612);
  const [folder, setFolder] = useState("all");

  const pinned = meta.scopes.filter((s) => s.pinned).slice(0, 4);
  const rest = meta.scopes.filter((s) => !pinned.includes(s));
  const used = meta.folders.filter((f) => rest.some((s) => s.folderId === f.id));
  // With only a few lines there is nothing to filter: they are all in view.
  const showFolders = rest.length > 4 && used.length > 0;
  const known = new Set(meta.folders.map((f) => f.id));
  const loose = rest.some((s) => !s.folderId || !known.has(s.folderId));
  const active = showFolders && (used.some((f) => f.id === folder) || (folder === "unfiled" && loose)) ? folder : "all";
  const list = rest.filter((s) => active === "all" || (active === "unfiled" ? !s.folderId || !known.has(s.folderId) : s.folderId === active));

  const stander = (s: ScopeMeta): Stander => {
    const { figures, fallen } = figuresOf(s, meta.scopes);
    const name = getScopeTitle(s);
    const note = waitingWords(s) ?? tellApart(s, meta);
    return { key: s.id, name, note, figures, fallen, label: sayWho(s, name, note), onPress: () => open(s, onGo) };
  };
  // On the shelf a group says how many it is, because not all of them may be standing there.
  const shelf = pinned.map((s) => (s.kind === "group" ? { ...stander(s), note: noteFor(s, meta) } : stander(s)));

  const short = box.height < 560;
  const title = <Asking width={box.width} short={short} />;
  const titleH = short ? 58 : 80;
  const linkH = short ? 6 : afterH;
  const tabs = [{ id: "all", name: "Everyone" }, ...used, ...(loose ? [{ id: "unfiled", name: "The rest" }] : [])];
  const foldersH = showFolders ? 8 + 48 * linesOf(tabs.map((f) => f.name).join("    "), box.width - 40, 20) : 0;
  const lineMin = list.length > 3 || short ? 84 : 92;
  const linesH = list.length * lineMin + foldersH;
  const forShelf = box.height - titleH - linkH - linesH;
  // One each when they are the only ones, when text is large, or when a name is too long to share the shelf.
  const plan = rest.length === 0 || shelf.length <= 1 || big ? null : composeShelf(shelf, box.width, forShelf, scale);
  const alone = !plan;
  const soloH = rest.length === 0 ? box.height - titleH - linkH : Math.max(shelf.length * 108, short ? 130 : 170, Math.min(270, forShelf));
  const shelfH = shelf.length === 0 ? 0 : plan ? plan.height : soloH;
  // Whatever the shelf leaves over goes to the lines, so nothing is left as a hole at the bottom.
  const lineH = Math.max(lineMin, Math.min(156, (box.height - titleH - linkH - shelfH - foldersH) / Math.max(1, list.length)));

  return (
    <ScrollView style={{ flex: 1 }} onLayout={box.onLayout} contentContainerStyle={{ flexGrow: 1 }}>
      <View style={{ backgroundColor: shelf.length && !t.isHighContrast ? t.surface : undefined }}>
        {title}
        {shelf.length > 0 && alone ? (
          <Standing items={shelf} width={box.width} height={soloH} />
        ) : null}
      </View>
      {plan ? plan.rows.map((r, i) => <ShelfRow key={r.items[0].key} {...r} size={plan.size} tall={plan.tall} from={i * 2} />) : null}
      {showFolders ? (
        <View style={{ paddingTop: 8 }}>
          <FolderWords
            value={active}
            onChange={setFolder}
            folders={tabs}
          />
        </View>
      ) : null}
      {big ? (
        <Lines items={list.map((s) => ({ ...stander(s), note: noteFor(s, meta) }))} width={box.width} height={0} />
      ) : (
        list.map((s, i) => (
          <GroupLine key={s.id} scope={s} note={noteFor(s, meta)} width={box.width} height={lineH} least={lineMin} order={i} onPress={() => open(s, onGo)} />
        ))
      )}
      <View style={{ flexGrow: 1 }} />
      {after}
    </ScrollView>
  );
}

/* ----------------------------------------------------------------------- Find */

interface Found extends Stander {
  sort: string;
  group: boolean;
}

function Find({ onGo, onBack }: { onGo: Go; onBack: () => void }) {
  const { meta } = useFamilyOtp();
  const [q, setQ] = useState("");
  return (
    <Tone tone="board" fill>
      <FindBody q={q} setQ={setQ} meta={meta} onGo={onGo} onBack={onBack} />
    </Tone>
  );
}

function FindBody({ q, setQ, meta, onGo, onBack }: { q: string; setQ: (q: string) => void; meta: Meta; onGo: Go; onBack: () => void }) {
  const t = useAppTheme();
  const box = useBox(390, 844);
  const { scale, big } = useTextScale();
  const asked = q.trim();

  const found = useMemo(() => {
    const needle = asked.toLocaleLowerCase();
    const res = searchScopesAndPeople(meta.scopes, meta.folders, asked);
    const folderHit = (s: ScopeMeta) => (meta.folders.find((f) => f.id === s.folderId)?.name ?? "").toLocaleLowerCase().includes(needle);
    const out: Found[] = [];
    for (const s of res.matchedScopes) {
      if (s.kind === "pair") {
        const name = getScopeTitle(s);
        const theirs = othersIn(s)[0]?.name;
        const base = tellApart(s, meta) ?? "Just the two of you";
        const need = waitingWords(s);
        const note = (theirs && theirs !== name ? `${theirs}, ${base[0].toLocaleLowerCase()}${base.slice(1)}` : base) + (need ? `. ${need}` : "");
        out.push({ key: s.id, name, note, ...figuresOf(s, meta.scopes), label: sayWho(s, name, note), onPress: () => open(s, onGo), sort: `${name.toLocaleLowerCase()} 0`, group: false });
        continue;
      }
      const title = getScopeTitle(s);
      const where = `In ${title}`;
      for (const m of othersIn(s)) {
        if (asked && !m.name.toLocaleLowerCase().includes(needle)) continue;
        const why = troubleOf(s, m.memberId);
        const blocked = cannotPass(s, m.memberId);
        const note = where + (why ? `. ${TROUBLE[why]}` : "");
        out.push({
          key: `${s.id}:${m.memberId}`, name: m.name, note, figures: [m.name], fallen: why ? [m.name] : [], label: `${blocked ? "" : "Check "}${m.name}. ${note}`,
          onPress: () => onGo(blocked ? { name: "pick-member", scopeId: s.id } : { name: "check", scopeId: s.id, speakerId: m.memberId }),
          sort: `${m.name.toLocaleLowerCase()} 1`, group: false
        });
      }
      const theirName = s.sharedName !== title && s.sharedName.toLocaleLowerCase().includes(needle);
      if (asked && (title.toLocaleLowerCase().includes(needle) || theirName || folderHit(s))) {
        const f = figuresOf(s, meta.scopes);
        // Only when that is the name they typed, or it would look like the wrong group came up.
        const note = theirName ? `The others call it ${s.sharedName}` : noteFor(s, meta);
        out.push({ key: s.id, name: title, note, ...f, label: `${title}. ${note}`, onPress: () => open(s, onGo), sort: title.toLocaleLowerCase(), group: true });
      }
    }
    return out.sort((a, b) => Number(b.group) - Number(a.group) || a.sort.localeCompare(b.sort));
  }, [asked, meta, onGo]);

  return (
    <View style={{ flex: 1 }} onLayout={box.onLayout}>
      <Head title={big ? "Find" : "Find someone"} onBack={onBack} />
      <View style={{ paddingHorizontal: 20, paddingBottom: 8 }}>
        <TextInput
          value={q}
          onChangeText={setQ}
          autoFocus
          autoCorrect={false}
          autoCapitalize="words"
          returnKeyType="search"
          accessibilityLabel="Name of a person or group"
          placeholder="Their name"
          placeholderTextColor={t.inkSubtle}
          style={{ fontFamily: FONT_BODY, fontSize: Math.min(34, 44 / scale), color: t.ink, minHeight: 72, paddingVertical: 8, paddingHorizontal: 0, borderBottomWidth: 6, borderColor: t.ink, borderRadius: 0, outlineWidth: 0, outlineStyle: "none", boxShadow: "none" } as never}
        />
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        {found.length === 0 ? (
          <View style={{ paddingTop: 24, gap: 8 }}>
            <T bold size={fitWords(`Nobody called ${asked}`, box.width - 40, scale, 40)}>Nobody called {asked}</T>
            <T size="lead">Try the first few letters, or the name of a group.</T>
            <Plain label="Show everyone" onPress={() => setQ("")} />
          </View>
        ) : (
          big ? <View style={{ marginHorizontal: -20 }}><Lines items={found} width={box.width} height={0} /></View> :
          found.map((p) => <FoundLine key={p.key} p={p} width={box.width - 40} big={found.length <= 3} />)
        )}
      </ScrollView>
    </View>
  );
}

function FoundLine({ p, width, big }: { p: Found; width: number; big: boolean }) {
  const t = useAppTheme();
  const { scale } = useTextScale();
  const shown = Math.min(6, p.figures.length);
  const lying = Math.min(shown, p.fallen?.length ?? 0);
  const tall = crowdHeight(shown, lying, shown > 1 ? width * 0.5 : big ? 160 : 72, big ? 150 : 68);
  const taken = Math.max(big && shown === 1 ? 96 : 0, tall * ((shown - lying) * 0.6 + lying) + 3 * (shown - 1));
  return (
    <Tap label={p.label} onPress={p.onPress}>
      <View style={{ minHeight: big ? 168 : 84, flexDirection: "row", alignItems: "flex-end", gap: 16, borderBottomWidth: 6, borderBottomColor: t.surfaceMuted }}>
        <View style={{ width: taken }}>
          <People names={p.figures} height={tall} fallen={p.fallen} />
        </View>
        <View style={{ flex: 1, minWidth: 0, paddingVertical: 10 }}>
          <T bold size={fitWords(p.name, width - taken - 16, scale, big ? 44 : 26)}>
            {p.name}
          </T>
          <T size={big ? "lead" : "body"}>{p.note}</T>
        </View>
      </View>
    </Tap>
  );
}

/* ---------------------------------------------------------------- Edit people */

/** The one place every person and group can be managed from. On paper, so it never looks like checking. */
function EditPeople({ onGo, onBack }: { onGo: Go; onBack: () => void }) {
  const { meta } = useFamilyOtp();
  const { big } = useTextScale();
  return (
    <Screen title="Edit people" onBack={onBack} gap={0}>
      {meta.scopes.map((s) => {
        const { figures, fallen } = figuresOf(s, meta.scopes);
        const n = Math.min(4, figures.length);
        const lying = Math.min(n, fallen.length);
        const name = getScopeTitle(s);
        return (
          <Row
            key={s.id}
            title={name}
            note={!waitingWords(s) && twinsOf(s, meta).length ? "Same name twice. Add a nickname" : noteFor(s, meta)}
            label={`Edit ${name}`}
            right={big ? undefined : (
              <View style={{ marginBottom: -12, alignSelf: "flex-end" }}>
                <People names={figures} height={crowdHeight(n, lying, 170, 78)} fallen={fallen} max={4} />
              </View>
            )}
            onPress={() => onGo({ name: "scope-settings", scopeId: s.id })}
          />
        );
      })}
    </Screen>
  );
}

/* ----------------------------------------------------------------- Child Mode */

interface KidWays {
  ready: (name: string) => string;
  go: (s: ScopeMeta, memberId?: string) => void;
  stuck: (name: string) => void;
}

/** Few enough people: put every one of them straight on the table, so a child never has to open a group. */
function kidPeople(meta: Meta, ways: KidWays): Stander[] {
  const scopes = [...meta.scopes].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  const people: Stander[] = scopes.flatMap((s) =>
    othersIn(s).map((m) => {
      const name = s.kind === "pair" ? getScopeTitle(s) : m.name;
      const figure = s.kind === "pair" ? pairFigure(s, meta.scopes) : m.name;
      const blocked = cannotPass(s, m.memberId);
      return {
        key: `${s.id}:${m.memberId}`,
        name,
        figures: [figure],
        note: blocked ? TROUBLE[troubleOf(s, m.memberId)!] : undefined,
        fallen: blocked ? [figure] : [],
        label: blocked ? `${name}. Not ready, get a grown-up` : ways.ready(name),
        onPress: () => (blocked ? ways.stuck(name) : ways.go(s, m.memberId))
      };
    })
  );
  const doubles = people.some((p, i) => people.findIndex((o) => o.name === p.name) !== i);
  if (people.length <= 6 && !doubles) return people;
  return scopes.map((s) => {
    const { figures } = figuresOf(s, meta.scopes);
    const name = getScopeTitle(s);
    const down = othersIn(s).filter((m) => cannotPass(s, m.memberId));
    const nobody = down.length === othersIn(s).length;
    return {
      key: s.id, name, note: down.length ? waitingWords(s) : undefined, figures, fallen: s.kind === "pair" ? (nobody ? figures : []) : down.map((m) => m.name),
      label: nobody ? `${name}. Not ready, get a grown-up` : ways.ready(name),
      onPress: () => (nobody ? ways.stuck(name) : ways.go(s))
    };
  });
}

function ChildHome({ onGo, onMine }: { onGo: Go; onMine: () => void }) {
  const { meta } = useFamilyOtp();
  const box = useBox(390, 844);
  const [asking, setAsking] = useState<string | null>(null);
  const items = kidPeople(meta, {
    ready: (n) => `Check ${n}`,
    go: (s, speakerId) => (speakerId ? onGo({ name: "check", scopeId: s.id, speakerId }) : open(s, onGo)),
    stuck: setAsking
  });

  useEffect(() => {
    if (!asking) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setAsking(null);
      return true;
    });
    return () => sub.remove();
  }, [asking]);
  if (asking) return <AskGrownUp name={asking} onBack={() => setAsking(null)} />;

  return (
    <Tone tone="board" fill>
      <ScrollView style={{ flex: 1 }} onLayout={box.onLayout} contentContainerStyle={{ flexGrow: 1 }}>
        <Asking width={box.width} short={box.height < 560} />
        {items.length === 0 ? (
          <T size="lead" style={{ paddingHorizontal: 20 }}>
            There’s nobody here yet. Ask a grown-up to add someone.
          </T>
        ) : (
          <Standing items={items} width={box.width} height={box.height - (box.height < 560 ? 58 : 80)} />
        )}
      </ScrollView>
      {items.length ? <MyTurn quiet name={myNameIn(meta)} words="Show mine" under="Only when I’m calling" label="Show mine. Only when I’m calling" onPress={onMine} /> : null}
      <Plain label="Settings for grown-ups" onPress={() => onGo({ name: "pin-gate", next: { name: "settings" } })} style={{ marginLeft: 20, marginVertical: 8 }} />
    </Tone>
  );
}

/* --------------------------------------------------------------- Nobody yet */

function NobodyYet({ onGo }: { onGo: Go }) {
  const { meta } = useFamilyOtp();
  const { big } = useTextScale();
  const actions = (
    <View style={{ paddingTop: 12, paddingBottom: 4, gap: 4 }}>
      <Block big={!big} label="Add someone" onPress={() => onGo({ name: "create" })} />
      <Pair>
        <Plain label="Scan their QR code" onPress={() => onGo({ name: "join-qr", back: { name: "home" } })} />
        <Plain label="Far away?" onPress={() => onGo({ name: "remote-swap" })} />
      </Pair>
    </View>
  );
  return (
    <Tone tone="board" fill top="lit" bottom="foot">
      <JustYou name={meta.defaultDisplayName?.trim() || "You"} after={big ? actions : null} />
      {big ? null : actions}
      <Bar
        items={[
          { label: "Practice", say: "Try a practice call", go: () => onGo({ name: "practice-drill" }) },
          { label: "Old phone", say: "Bring everyone from my old phone", go: () => onGo({ name: "receive-move" }) },
          { label: "Settings", go: () => onGo({ name: "settings" }) }
        ]}
      />
    </Tone>
  );
}

/** You, and the places next to you that nobody is standing in yet, running off the edge. */
function JustYou({ name, after }: { name: string; after: React.ReactNode }) {
  const t = useAppTheme();
  const box = useBox(390, 600);
  const { scale, big } = useTextScale();
  const question = "Who do you want to add first?";
  const type = Math.min(box.height < 420 ? 34 : 46, Math.floor((box.width - 40) / longestEm("should")));
  const lines = linesOf(question, box.width - 60, type);
  const words = 16 + lines * type * 1.06 + 8 + 60;
  const mine = Math.max(100, Math.min(big ? 150 : box.height - words - 30, box.width * 0.82));
  return (
    <ScrollView style={{ flex: 1 }} onLayout={box.onLayout} contentContainerStyle={{ flexGrow: 1 }}>
      <View style={{ flexGrow: 1, justifyContent: "flex-end", backgroundColor: t.isHighContrast ? t.bg : t.surface, borderBottomWidth: 6, borderBottomColor: t.surfaceMuted, overflow: "hidden" }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end", paddingLeft: 14, paddingTop: 20, gap: 6, width: box.width * 2 }}>
          <Land>
            <Person name={name} height={mine} />
          </Land>
          {[0.7, 0.92, 0.6].map((k) => (
            <Svg key={k} width={mine * k * 0.6} height={mine * k} viewBox="0 0 60 100">
              <Path d="M8 61 H52 V100 H8 Z M2 59 A28 25 0 0 1 58 59 Z M14 33 A16 29 0 0 1 46 33 Z" fill={t.surfaceMuted} />
            </Svg>
          ))}
        </View>
      </View>
      <View style={{ paddingHorizontal: 20, paddingTop: 16, gap: 8 }}>
        <T size={fitWords(question, box.width - 40, scale, type)} bold accessibilityRole="header">
          {question}
        </T>
        <T size="lead">Start with whoever would call you if they were in trouble.</T>
      </View>
      {after}
    </ScrollView>
  );
}
