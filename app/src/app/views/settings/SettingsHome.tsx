import React, { useState } from "react";
import { ScrollView, View } from "react-native";
import { ThemeProvider, type AppTheme } from "../../../design/theme";
import { useFamilyOtp } from "../../../state/store";
import { requireDeviceAuth, type DeviceAuthResult } from "../../../storage/deviceAuth";
import { Block, GUTTER, Head, People, Person, Pick, Piece, Plain, Say, Screen, Section, Switch, T, Tap, Tone, useAppTheme } from "../../../ui";
import { getScopeDisplayTitle, type AppRoute } from "../types";
import { Bleed, Crowd, everyoneElse, listNames, namesNeedingSomething, othersIn, sayEvery, sayUnfinished, Split, upFirst, useFit, usePhoneBack, useWidth } from "./bits";
import { LiveFoldersView } from "./Folders";
import { LiveKidSafetyView, LivePrivacyView } from "./Guides";
import { LiveSetPinView } from "./Pin";
import { LiveScopeSettingsView } from "./ScopeSettings";

export type SettingsPage =
  | "home"
  | "people"
  | "folders"
  | "look"
  | "child"
  | "pin"
  | "phone"
  | "erase"
  | "help"
  | "clock"
  | "limits"
  | "kids"
  | { scopeId: string };

const LOOKS: ReadonlyArray<{ value: AppTheme; label: string }> = [
  { value: "light", label: "Bright" },
  { value: "dark", label: "Dark" },
  { value: "high-contrast", label: "High contrast" }
];

/**
 * Settings and everything inside it. Inner pages live here rather than in the router, so going back
 * from one of them lands on the page you came from.
 */
export function LiveSettingsView({
  onGo,
  mockAuthResult,
  start = "home"
}: {
  onGo: (r: AppRoute) => void;
  mockAuthResult?: DeviceAuthResult;
  start?: SettingsPage;
}) {
  const app = useFamilyOtp();
  const { meta } = app;
  const [page, setPage] = useState<SettingsPage>(start);

  const up = () => {
    if (typeof page === "object" || page === "folders") setPage("people");
    else if (page === "pin") setPage("child");
    else if (page === "erase") setPage("phone");
    else if (page === "clock" || page === "limits" || page === "kids") setPage("help");
    else setPage("home");
  };
  usePhoneBack(page !== "home", up);

  if (typeof page === "object") {
    return <LiveScopeSettingsView scopeId={page.scopeId} mockAuthResult={mockAuthResult} onGo={(r) => (r.name === "home" ? setPage("people") : onGo(r))} />;
  }

  switch (page) {
    case "people":
      return (
        <Screen
          tone="board"
          title="Your people"
          onBack={up}
          gap={0}
          foot={<Block label="Add someone" onPress={() => onGo({ name: "add-menu" })} />}
        >
          {meta.scopes.length === 0 ? (
            <View style={{ flexGrow: 1, justifyContent: "flex-end", gap: 8 }}>
              <T size="title">The people you add show up here.</T>
            </View>
          ) : null}
          {meta.scopes.map((s) => {
            const down = namesNeedingSomething(s);
            const folder = meta.folders.find((f) => f.id === s.folderId)?.name;
            const note = sayUnfinished(s) ?? `${upFirst(sayEvery(s.periodSeconds))}${folder ? `, in ${folder}` : ""}`;
            const names = othersIn(s).map((m) => m.name);
            return (
              <Tap key={s.id} label={`${getScopeDisplayTitle(s)}. ${note}`} hint="Opens their settings" onPress={() => setPage({ scopeId: s.id })}>
                <PersonShelf title={getScopeDisplayTitle(s)} note={note} names={names} fallen={down} />
              </Tap>
            );
          })}
          {meta.scopes.length > 0 ? <Plain label="Sort them into folders" onPress={() => setPage("folders")} style={{ marginTop: 16 }} /> : null}
        </Screen>
      );
    case "folders":
      return <LiveFoldersView onGo={up} />;
    case "look":
      return <LookPage onBack={up} />;
    case "child":
      return <ChildPage onBack={up} onPin={() => setPage("pin")} />;
    case "pin":
      return (
        <LiveSetPinView
          after={app.hasParentPin ? { name: "settings" } : { name: "home" }}
          back={{ name: "settings" }}
          onGo={(r) => (r.name === "settings" ? setPage("child") : onGo(r))}
        />
      );
    case "phone":
      return <PhonePage onBack={up} onGo={onGo} onErase={() => setPage("erase")} />;
    case "erase":
      return <ErasePage onBack={up} onGone={() => onGo({ name: "onboarding" })} mockAuthResult={mockAuthResult} />;
    case "help":
      return <HelpPage onBack={up} onGo={onGo} onPage={setPage} />;
    case "clock":
    case "limits":
      return <LivePrivacyView only={page} onGo={up} />;
    case "kids":
      return <LiveKidSafetyView onGo={up} />;
    case "home":
      return <SettingsBands onBack={() => onGo({ name: "home" })} onPage={(p) => (p === "people" && meta.scopes.length === 0 ? onGo({ name: "add-menu" }) : setPage(p))} />;
  }
}

/* --------------------------------------------------------------- home */

function SettingsBands({ onBack, onPage }: { onBack: () => void; onPage: (p: SettingsPage) => void }) {
  const { meta } = useFamilyOtp();
  const names = everyoneElse(meta.scopes);
  const [w, onLayout] = useWidth();
  return (
    <Tone tone="board" fill>
      <Head title="Settings" onBack={onBack} />
      <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
        <Tap label="Your people" hint="Each person’s and group’s settings" onPress={() => onPage("people")} style={{ flexGrow: 1.5 }}>
          <View style={{ flexGrow: 1, minHeight: 96, justifyContent: "flex-end", paddingHorizontal: GUTTER, paddingTop: 16 }}>
            <View onLayout={onLayout}>
              {names.length > 0 ? (
                <Crowd names={names.slice(0, 6)} width={w} max={132} />
              ) : (
                <T size="title" style={{ paddingBottom: 14 }}>
                  The people you add show up here.
                </T>
              )}
            </View>
          </View>
        </Tap>
        <Tap label="Your people, open the list" onPress={() => onPage("people")}>
          <Tone tone="sheet">
            <Band title="Your people" note={names.length ? listNames(names, 4) : "Add someone first"} />
          </Tone>
        </Tap>
        <LookBand onPress={() => onPage("look")} current={LOOKS.find((l) => l.value === (meta.appearance ?? "light"))?.label ?? "Bright"} />
        <Tone tone="sheet" style={{ flexGrow: 3 }}>
          <Tap label={`A child uses this phone. ${meta.childMode ? "Child Mode is on" : "Child Mode is off"}`} onPress={() => onPage("child")} style={{ flexGrow: 1 }}>
            <Band
              title="A child uses this phone"
              note={meta.childMode ? "Child Mode is on" : "Child Mode is off"}
              right={
                <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 2 }}>
                  <Person name={names[0] ?? "Sarah"} height={84} />
                  <Person name={names[2] ?? "Maya"} height={46} />
                </View>
              }
            />
          </Tap>
          <Tap label="Getting a new phone" onPress={() => onPage("phone")} style={{ flexGrow: 1 }}>
            <Band shade title="Getting a new phone" note="Bring everyone with you" />
          </Tap>
          <Tap label="Help" onPress={() => onPage("help")} style={{ flexGrow: 1 }}>
            <Band title="Help" note="Practice, clocks, what this can’t do" />
          </Tap>
        </Tone>
      </ScrollView>
    </Tone>
  );
}

function Band({ title, note, right, shade }: { title: string; note?: string; right?: React.ReactNode; shade?: boolean }) {
  const t = useAppTheme();
  return (
    <View
      style={{
        flexGrow: 1,
        flexDirection: "row",
        alignItems: "flex-end",
        gap: 12,
        minHeight: 96,
        paddingHorizontal: GUTTER,
        backgroundColor: shade ? t.surfaceMuted : t.bg,
        borderBottomWidth: t.isHighContrast ? 2 : 0,
        borderBottomColor: t.ink
      }}
    >
      <View style={{ flex: 1, minWidth: 0, alignSelf: "center", paddingVertical: 14 }}>
        <T size="name">{title}</T>
        {note ? <T quiet>{note}</T> : null}
      </View>
      {right}
    </View>
  );
}

/** The band is itself in all three looks, a third each. */
function LookBand({ onPress, current }: { onPress: () => void; current: string }) {
  return (
    <Tap label={`How it looks. ${current}`} onPress={onPress}>
      <Tone tone="board" style={{ minHeight: 104 }}>
        <View style={{ position: "absolute", top: 0, bottom: 0, right: 0, width: "46%", flexDirection: "row" }}>
          {LOOKS.map((l) => (
            <ThemeProvider key={l.value} theme={l.value} tone="board">
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                <Piece color="yellow" shape="star" size={44} />
              </View>
            </ThemeProvider>
          ))}
        </View>
        <View style={{ width: "54%", minHeight: 104, justifyContent: "center", paddingLeft: GUTTER, paddingRight: 8, paddingVertical: 14 }}>
          <T size="name">How it looks</T>
          <T quiet>{current}</T>
        </View>
      </Tone>
    </Tap>
  );
}

function PersonShelf({ title, note, names, fallen }: { title: string; note: string; names: string[]; fallen: string[] }) {
  const t = useAppTheme();
  const one = names.length === 1;
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 12, minHeight: 112, paddingTop: 14, borderBottomWidth: 6, borderBottomColor: t.surfaceMuted }}>
      <View style={{ flex: 1, minWidth: 0, paddingBottom: 12 }}>
        <T size={title.length > 18 ? 24 : "name"} bold>
          {title}
        </T>
        <T quiet>{note}</T>
      </View>
      <People names={names} height={one ? 96 : names.length > 3 ? 54 : 66} fallen={fallen} max={names.length > 3 ? 4 : 3} />
    </View>
  );
}

/* --------------------------------------------------------------- looks */

function LookPage({ onBack }: { onBack: () => void }) {
  const { meta, setAppearance, setExtraLargeCodes, setReduceMotion, setCheckMode } = useFamilyOtp();
  const t = useAppTheme();
  const { fit } = useFit();
  const now = meta.appearance ?? "light";
  const names = everyoneElse(meta.scopes);
  const big = meta.extraLargeCodes;
  return (
    <Screen title="How it looks" onBack={onBack} gap={16}>
      <Bleed>
        <View accessibilityRole="radiogroup" accessibilityLabel="Colors" style={{ flexDirection: "row", marginTop: -12 }}>
          {LOOKS.map((l, i) => {
            const on = l.value === now;
            return (
              <Tap key={l.value} role="radio" label={l.label} checked={on} selected={on} onPress={() => void setAppearance(l.value)} style={{ flex: 1 }}>
                <ThemeProvider theme={l.value} tone="board">
                  <View style={{ height: 316, justifyContent: "space-between", alignItems: "center", paddingTop: 16 }}>
                    <View style={{ alignItems: "center", gap: 8 }}>
                      <Piece color="red" shape="circle" size={big ? 76 : 56} />
                      <Piece color="yellow" shape="star" size={big ? 76 : 56} />
                    </View>
                    <Person name={names[i % Math.max(1, names.length)] ?? "Sarah"} height={big ? 112 : 130} />
                  </View>
                </ThemeProvider>
                <View style={{ minHeight: 64, justifyContent: "center", paddingHorizontal: 10, backgroundColor: on ? t.accent : t.surface, borderWidth: t.isHighContrast ? 2 : 0, borderColor: t.ink }}>
                  <T size={fit(l.label, 104, 18)} bold center color={on ? t.accentInk : t.ink}>
                    {l.label}
                  </T>
                </View>
              </Tap>
            );
          })}
        </View>
      </Bleed>
      <View>
        <Switch title="Bigger codes" note="Easier to read at arm’s length" value={big} onChange={(v) => void setExtraLargeCodes(v)} />
        <Switch title="Less movement" note="Things just appear" value={Boolean(meta.reduceMotion)} onChange={(v) => void setReduceMotion(v)} />
      </View>
      <Section title="When you check someone">
        <Pick
          label="When you check someone"
          value={meta.checkMode}
          onChange={(m) => void setCheckMode(m)}
          options={[
            { value: "tap-what-you-hear", label: "I tap what I hear", note: "The phone tells me if it matches" },
            { value: "show-expected", label: "I listen, then look", note: "The code stays covered until I ask" }
          ]}
        />
      </Section>
    </Screen>
  );
}

/* --------------------------------------------------------------- child */

function ChildPage({ onBack, onPin }: { onBack: () => void; onPin: () => void }) {
  const { meta, hasParentPin, setChildMode } = useFamilyOtp();
  const [w, onLayout] = useWidth();
  const { fit } = useFit();
  const names = everyoneElse(meta.scopes).slice(0, 3);
  const on = meta.childMode;
  return (
    <Split
      title="A child uses this phone"
      onBack={onBack}
      top={
        <View style={{ paddingHorizontal: GUTTER, paddingTop: 12, paddingBottom: 20 }}>
          <T size="lead">{on ? "Child Mode is on. This is all they see." : "With Child Mode on, this is all they’d see."}</T>
          <T size="title" style={{ paddingTop: 16 }}>
            Who’s calling?
          </T>
          <View onLayout={onLayout} style={{ flexDirection: "row", gap: 8, paddingTop: 16 }}>
            {names.map((n) => (
              <View key={n} style={{ flex: 1, alignItems: "center", justifyContent: "flex-end" }}>
                <Person name={n} height={Math.min(150, (w / names.length - 8) / 0.62)} />
                <T size={fit(n, w / names.length - 8, 20)} bold center style={{ paddingTop: 8 }}>
                  {n}
                </T>
              </View>
            ))}
          </View>
        </View>
      }
      foot={
        <Tone tone="sheet">
          <View style={{ paddingTop: 8, paddingBottom: 24 }}>
            <Block
              big
              kind={on ? "second" : "main"}
              label={on ? "Turn off Child Mode" : "Turn on Child Mode"}
              onPress={() => {
                if (!on && !hasParentPin) onPin();
                else void setChildMode(!on);
              }}
            />
          </View>
        </Tone>
      }
    >
      <T size="lead">They can see who is calling, check the code, and get the answer. Settings stay shut behind a 4-number PIN{hasParentPin ? "" : " that you pick next"}.</T>
      {hasParentPin ? <Plain label="Change the PIN" onPress={onPin} /> : null}
    </Split>
  );
}

/* --------------------------------------------------------------- phone */

function PhonePage({ onBack, onGo, onErase }: { onBack: () => void; onGo: (r: AppRoute) => void; onErase: () => void }) {
  const { meta } = useFamilyOtp();
  const names = everyoneElse(meta.scopes);
  const [w, onLayout] = useWidth();
  return (
    <Split
      title="Getting a new phone"
      onBack={onBack}
      top={
        <View style={{ paddingHorizontal: GUTTER, paddingTop: 8, gap: 16 }}>
          <T size="lead">Hold the two phones together, and all your people move to the new one. Nobody has to pair with you again.</T>
          <T size="name">Which phone is this?</T>
          <Bleed>
            <Block big label="The old one" onPress={() => onGo({ name: "move-phone" })} />
          </Bleed>
          <View onLayout={onLayout} style={{ paddingTop: 12 }}>
            <Crowd names={names.slice(0, 6)} width={w} max={170} />
          </View>
        </View>
      }
    >
      <Bleed>
        <Block big kind="second" label="The new one" onPress={() => onGo({ name: "receive-move" })} />
      </Bleed>
      <T quiet>After the move, the old phone stops making codes.</T>
      <View style={{ flexGrow: 1, justifyContent: "flex-end" }}>
        <T size="lead" bold>
          Giving this phone away?
        </T>
        <Plain label="Erase everything" onPress={onErase} />
      </View>
    </Split>
  );
}

function ErasePage({ onBack, onGone, mockAuthResult }: { onBack: () => void; onGone: () => void; mockAuthResult?: DeviceAuthResult }) {
  const { meta, wipeEverything } = useFamilyOtp();
  const [sure, setSure] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [w, onLayout] = useWidth();
  const { fit, big } = useFit();
  const names = everyoneElse(meta.scopes);
  return (
    <Screen
      tone="board"
      title={sure || big ? undefined : "Erase everything?"}
      onBack={onBack}
      foot={
        sure ? (
          <>
            <Block
              kind="alert"
              label="Yes, erase it all"
              onPress={async () => {
                const auth = await requireDeviceAuth("Unlock to erase everything in Family OTP", mockAuthResult);
                if (auth === "cancelled" || auth === "error") {
                  setMsg("Your phone wasn’t unlocked, so nothing was erased.");
                  setSure(false);
                  return;
                }
                await wipeEverything();
                onGone();
              }}
            />
            <Block label="Keep everything" onPress={() => setSure(false)} />
          </>
        ) : (
          <Block
            kind="alert"
            label="Erase everything"
            onPress={() => {
              setMsg(null);
              setSure(true);
            }}
          />
        )
      }
    >
      {msg ? <Say kind="alert">{msg}</Say> : null}
      {sure ? (
        <View onLayout={onLayout} style={{ flexGrow: 1, justifyContent: "center", gap: 20 }}>
          <T size={fit("Really?", w, 110)} bold accessibilityRole="header">
            Really?
          </T>
          <T size="name">There’s no copy anywhere. Nobody can get it back, not even us.</T>
        </View>
      ) : (
        <View onLayout={onLayout} style={{ flexGrow: 1, gap: 20, justifyContent: "space-between" }}>
          {big ? (
            <T size={fit("everything?", w, 40)} bold accessibilityRole="header">
              Erase everything?
            </T>
          ) : null}
          {/* Everybody it takes, by name, as big as they fit. */}
          <T size={fit(names.join(" "), w, names.length > 14 ? 32 : names.length > 7 ? 43 : 56)} bold style={{ paddingTop: 4 }}>
            {names.length ? `${listNames(names, 16)}. Every group, your PIN and your settings.` : "Every group, your PIN and your settings."}
          </T>
          <T size="lead">All gone from this phone. Everyone else keeps their own app, but to check each other you would need to pair again.</T>
        </View>
      )}
    </Screen>
  );
}

/* ---------------------------------------------------------------- help */

/** Two phones held side by side, a minute apart. */
function TwoClocks({ nowSec, height }: { nowSec: number; height: number }) {
  const t = useAppTheme();
  const say = (s: number) => {
    const d = new Date(s * 1000);
    return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")}`;
  };
  const w = height * 0.62;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: "row", gap: 14, alignItems: "flex-end" }}>
      {[nowSec, nowSec - 60].map((s, i) => (
        <View key={i} style={{ width: w, height: i ? height * 0.88 : height, backgroundColor: t.ink, borderTopLeftRadius: 14, borderTopRightRadius: 14, alignItems: "center", paddingTop: height * 0.2 }}>
          <T size={w * 0.32} bold tabular color={t.bg} allowFontScaling={false}>
            {say(s)}
          </T>
        </View>
      ))}
    </View>
  );
}

/** What most people come here for takes the top half; the rest are pictures of what they are about. */
function HelpPage({ onBack, onGo, onPage }: { onBack: () => void; onGo: (r: AppRoute) => void; onPage: (p: SettingsPage) => void }) {
  const { meta, nowSec } = useFamilyOtp();
  const t = useAppTheme();
  const { big, short, fit } = useFit();
  const [w, onLayout] = useWidth();
  const names = everyoneElse(meta.scopes);
  const half = big ? w : (w - 4) / 2 - 24;
  const tile = (say: string, more: string, onPress: () => void, picture: React.ReactNode, shade: boolean) => (
    <Tap label={`${say}. ${more}`} onPress={onPress} style={{ flex: big ? undefined : 1 }}>
      <View style={{ flexGrow: 1, justifyContent: "space-between", backgroundColor: shade ? t.surfaceMuted : t.surface, borderWidth: t.isHighContrast ? 2 : 0, borderColor: t.ink, paddingHorizontal: 16, paddingTop: 16, gap: 12 }}>
        <T size={fit(say, half, 28)} bold>
          {say}
        </T>
        <View style={{ alignItems: "flex-end" }}>{picture}</View>
      </View>
    </Tap>
  );
  return (
    <Split
      title="Help"
      onBack={onBack}
      gap={0}
      top={
        <View style={{ gap: short ? 12 : 24 }}>
          <View style={{ paddingHorizontal: GUTTER }}>
            <T size="lead">Codes don’t match?</T>
            <T size={fit("yourself.", w, short ? 40 : 52)} bold accessibilityRole="header">
              Hang up and call them yourself.
            </T>
          </View>
          {/* Clocks are only worth a look once you know who it is, or they are a caller's excuse. */}
          <Tap label="Still doesn’t match when you’re together? Compare the two clocks" onPress={() => onPage("clock")}>
            <View style={{ paddingHorizontal: GUTTER, flexDirection: big ? "column" : "row", alignItems: big ? "flex-start" : "flex-end", gap: 16 }}>
              <View style={{ flex: big ? undefined : 1, paddingBottom: 16 }}>
                <T bold>Still doesn’t match when you’re together?</T>
                <T style={{ textDecorationLine: "underline" }}>Compare the clocks</T>
              </View>
              <TwoClocks nowSec={nowSec} height={110} />
            </View>
          </Tap>
        </View>
      }
    >
      <Bleed gap={0} grow>
        <View style={{ marginTop: -24, flexGrow: 1 }}>
          <Tap label="Practice a call. Try it with a pretend caller" onPress={() => onGo({ name: "practice-drill" })}>
            <View onLayout={onLayout} style={{ marginHorizontal: GUTTER, flexDirection: "row", alignItems: "flex-end", gap: 16, paddingTop: 16 }}>
              <Person name={names[0] ?? "Sarah"} height={short ? 92 : 110} />
              <View style={{ flex: 1, paddingBottom: 18 }}>
                <T size="title">Practice a call</T>
                <T>Try it with a pretend caller.</T>
              </View>
            </View>
          </Tap>
          <View style={{ flexDirection: big ? "column" : "row", gap: t.isHighContrast ? 0 : 4, flexGrow: 1 }}>
            {tile("Teach a child", "Three things to read together", () => onPage("kids"), <Person name={names[2] ?? "Maya"} height={76} />, false)}
            {tile("What this can’t do", "Worth knowing before you rely on it", () => onPage("limits"), <People names={["Someone", names[1] ?? "Mom"]} fallen={[]} height={76} max={2} />, true)}
          </View>
          <View style={{ paddingHorizontal: GUTTER, paddingTop: 12 }}>
            <Plain label="Show me the start again" onPress={() => onGo({ name: "onboarding" })} />
          </View>
        </View>
      </Bleed>
    </Split>
  );
}
