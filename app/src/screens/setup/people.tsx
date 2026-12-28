import React from "react";
import { ScrollView, View } from "react-native";
import { Fill } from "../../app/views/checking/shared";
import type { RefreshPeriod } from "../../core/otp";
import { Block, Field, Foot, GUTTER, Head, Land, Pair, Person, Piece, Place, Plain, Say, Screen, T, Tap, Tone, useAppTheme } from "../../ui";
import { Nobody, WAYS, call, listNames, sayPeriod, useBoard, useFit, useRoom, type Seat } from "./shared";

/* ---------------------------------------------------------------- Welcome */

export function Welcome({
  onStart,
  onJoin,
  onPractice,
  onSkip
}: {
  onStart: () => void;
  onJoin?: () => void;
  onPractice?: () => void;
  onSkip?: () => void;
}) {
  const t = useBoard();
  const { w, h } = useRoom();
  const { fit, shout, large } = useFit();
  const col = (w - GUTTER * 2 - 24) / 2;
  const tall = Math.min(col / 0.6, Math.max(h < 600 ? 54 : h < 700 ? 90 : 120, h - 640));
  const bit = (col - 12) / 3;
  const gap = h < 600 ? 8 : h < 700 ? 14 : 20;
  const caller = (real: boolean) => (
    <View
      accessible
      accessibilityLabel={real ? "Maya, with today\u2019s code" : "A copy of Maya\u2019s voice, with no code"}
      style={{ width: col, alignItems: "center" }}
    >
      <Land delay={real ? 0 : 200} turn={real ? 5 : -5}>
        <Person name="Maya" height={tall} />
      </Land>
      <View style={{ height: 8, alignSelf: "stretch", marginHorizontal: -GUTTER, backgroundColor: t.surfaceMuted }} />
      <View style={{ flexDirection: "row", gap: 6, paddingTop: 14, paddingBottom: 8 }}>
        {(["blue", "yellow", "red"] as const).map((c, i) =>
          real ? (
            <Land key={c} delay={400 + i * 90}>
              <Piece color={c} shape={(["square", "star", "circle"] as const)[i]} size={bit} />
            </Land>
          ) : (
            <Place key={c} size={bit} />
          )
        )}
      </View>
      <T size={fit("A fake voice", col, 18)} bold center>
        {real ? "Maya" : "A fake voice"}
      </T>
    </View>
  );
  return (
    <Screen
      tone="board"
      gap={0}
      foot={
        <>
          <Block label="Set it up" onPress={onStart} />
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 10, paddingHorizontal: GUTTER }}>
            {onJoin ? <Plain label="Join by QR code" onPress={onJoin} style={{ maxWidth: "100%" }} /> : null}
            {onPractice ? <Plain label="Practice" onPress={onPractice} /> : null}
            {onSkip ? <Plain label="Skip" onPress={onSkip} style={{ minWidth: 48 }} /> : null}
          </View>
        </>
      }
    >
      <T size={shout("really", w - 40, large ? 60 : h < 700 ? 34 : 46)} bold accessibilityRole="header">
        Which one is really Maya?
      </T>
      <View style={{ flexGrow: 1, minHeight: gap }} />
      <View style={{ flexDirection: "row", gap: 24 }}>
        {caller(true)}
        {caller(false)}
      </View>
      <View style={{ flexGrow: 1, minHeight: gap }} />
      <T size={h < 600 ? "body" : "lead"} bold>
        A computer can copy Maya&rsquo;s voice, but not the code on Maya&rsquo;s phone. When Maya calls, ask for the code.
      </T>
      <T quiet style={{ marginTop: h < 600 ? 4 : 10 }}>
        For calls, video and messages, never for a stranger at the door.{h < 600 ? "" : " Works without internet or an account."}
      </T>
    </Screen>
  );
}

/* ------------------------------------------------------------------ Names */

interface NameProps {
  title: string;
  label: string;
  hint?: string;
  value: string;
  placeholder?: string;
  error?: string | null;
  action: string;
  onChange: (v: string) => void;
  onNext: () => void;
  onBack: () => void;
}

function NameField({ label, hint, value, placeholder, error, onChange, onNext }: NameProps) {
  const ready = Boolean(value.trim());
  return (
    <Field
      label={label}
      hint={hint}
      error={error}
      value={value}
      placeholder={placeholder}
      onChangeText={onChange}
      autoCapitalize="words"
      autoCorrect={false}
      autoFocus={!ready}
      maxLength={40}
      returnKeyType="next"
      submitBehavior="submit"
      onSubmitEditing={() => ready && onNext()}
    />
  );
}

/** The question and the field at the top, where a keyboard can never reach, and a picture in whatever is left below. */
function AskAName({ picture, ...p }: NameProps & { picture: (w: number, h: number) => React.ReactNode }) {
  const { h } = useRoom();
  return (
    <Tone tone="sheet" fill bottom="foot">
      <Head title={p.title} onBack={p.onBack} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <View style={{ paddingHorizontal: GUTTER, paddingTop: 4, paddingBottom: 20 }}>
          <NameField {...p} hint={h < 480 ? undefined : p.hint} />
        </View>
        <Fill min={h < 480 ? 0 : 150} style={{ overflow: "hidden" }}>
          {picture}
        </Fill>
      </ScrollView>
      <Foot>
        <Block label={p.action} disabled={!p.value.trim()} onPress={p.onNext} />
      </Foot>
    </Tone>
  );
}

/** You, larger than the screen. */
export function YourName(p: NameProps) {
  const typed = p.value.trim();
  return (
    <AskAName
      {...p}
      picture={(w, h) => {
        const tall = Math.max(h * 1.12, (w * 0.92) / 0.6);
        return (
          <View style={{ position: "absolute", top: 0, left: Math.max(w * 0.2, w - tall * 0.6 * 0.86) }}>
            {typed ? (
              <Land key="in" turn={5}>
                <Person name={typed} height={tall} />
              </Land>
            ) : (
              <Nobody height={tall} />
            )}
          </View>
        );
      }}
    />
  );
}

/** A group photo: one row, or two shelves once there are more than three. */
export function GroupName({ names, ...p }: NameProps & { names: string[] }) {
  const crowd = names.slice(0, 8);
  const across = crowd.length > 3 ? Math.ceil(crowd.length / 2) : crowd.length;
  const rows = crowd.length > across ? [crowd.slice(across), crowd.slice(0, across)] : [crowd];
  return (
    <AskAName
      {...p}
      picture={(w, h) => {
        const tall = Math.min(h / rows.length - 8, (w - 16) / across / 0.6);
        return (
          <View style={{ flex: 1, justifyContent: "flex-end" }}>
            {rows.map((row, r) => (
              <Shelf key={r} last={r === rows.length - 1}>
                {row.map((n, i) => (
                  <Person key={`${n}-${i}`} name={n} height={tall} />
                ))}
              </Shelf>
            ))}
          </View>
        );
      }}
    />
  );
}

function Shelf({ last, children }: { last: boolean; children: React.ReactNode }) {
  const t = useAppTheme();
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-evenly", alignItems: "flex-end", borderBottomWidth: last ? 0 : 8, borderBottomColor: t.surfaceMuted }}>
      {children}
    </View>
  );
}

/** The newcomer stands in the middle of the board. Whoever is already there makes room at the left edge. */
export function TheirName({ seated, ...p }: NameProps & { seated: string[] }) {
  const { w, h } = useRoom();
  const { large, whole } = useFit();
  const typed = p.value.trim();
  // With the keyboard up there is no room for people and the field, and the field wins.
  const tight = h < 560;
  // Smallest phones and largest letters: the question moves up beside the arrow so the field is never covered.
  const tiny = h < 400 || (large && h < 700);
  const each = Math.min(tight ? h - 372 : h - 404, w * 0.98);
  return (
    <Tone tone="sheet" fill top="board" bottom="foot">
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <Tone tone="board" style={{ flexGrow: 1, justifyContent: "space-between", overflow: "hidden" }}>
          <Head title={tiny ? p.title : undefined} onBack={p.onBack} />
          {!tiny && each >= 40 ? (
            <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-end", justifyContent: "flex-end", paddingRight: w * 0.07, marginTop: -56, marginLeft: -w }}>
              {seated.map((n, i) => (
                <Person key={`${n}-${i}`} name={n} height={each * 0.86} />
              ))}
              {typed ? (
                <Land key="in" turn={8} from={-60}>
                  <Person name={typed} height={each} />
                </Land>
              ) : (
                <Nobody height={each} />
              )}
            </View>
          ) : null}
        </Tone>
        <View style={{ paddingHorizontal: GUTTER, paddingTop: tight ? 12 : 24, paddingBottom: tight ? 12 : 28, gap: tight ? 6 : 14 }}>
          {tiny ? null : (
            <T size={tight ? 28 : 38} bold accessibilityRole="header">
              {p.title}
            </T>
          )}
          <NameField {...p} hint={tight ? undefined : p.hint} />
        </View>
      </ScrollView>
      <Foot>
        <Block label={whole(p.action) ? p.action : "Add them"} disabled={!typed} onPress={p.onNext} />
      </Foot>
    </Tone>
  );
}

/* --------------------------------------------------------------- How many */

/** The phone cut in two: two people on one ground, a crowd running off the edge of the other. */
export function HowMany({
  me,
  kind,
  onPick,
  onBack
}: {
  me: string;
  kind?: "pair" | "group";
  onPick: (k: "pair" | "group") => void;
  onBack: () => void;
}) {
  return (
    <Tone tone="board" fill bottom="ground">
      <Head title="Who is it for?" onBack={onBack} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
        <Tap label="Just the two of you" selected={kind === "pair"} onPress={() => onPick("pair")} style={{ flexGrow: 1.25 }}>
          <Side title="Just the two of you" note="You and one other person" lit>
            {(w, h) => {
              const tall = Math.min(h, (w - 60) / 2 / 0.6);
              return (
                <View style={{ flex: 1, flexDirection: "row", justifyContent: "space-evenly", alignItems: "flex-end" }}>
                  <Person name={me} height={tall} />
                  <Nobody height={tall} />
                </View>
              );
            }}
          </Side>
        </Tap>
        <Tap label="A group, up to 12 people" selected={kind === "group"} onPress={() => onPick("group")} style={{ flexGrow: 1 }}>
          <Tone tone="sheet" style={{ flexGrow: 1 }}>
            <Side title="A group" note="Family or friends, up to 12">
              {(w, h) => {
                const tall = Math.min(h, w / 2.7 / 0.6);
                return (
                  <View style={{ position: "absolute", left: GUTTER, bottom: 0, flexDirection: "row", gap: 6, alignItems: "flex-end" }}>
                    <Person name={me} height={tall} />
                    {Array.from({ length: 11 }, (_, i) => (
                      <Nobody key={i} height={tall} />
                    ))}
                  </View>
                );
              }}
            </Side>
          </Tone>
        </Tap>
      </ScrollView>
    </Tone>
  );
}

function Side({ title, note, lit, children }: { title: string; note: string; lit?: boolean; children: (w: number, h: number) => React.ReactNode }) {
  const t = useAppTheme();
  return (
    <View style={{ flexGrow: 1, backgroundColor: lit ? t.surface : t.bg, paddingTop: 16, gap: 12, overflow: "hidden" }}>
      <View style={{ paddingHorizontal: GUTTER }}>
        <T size={30} bold>
          {title}
        </T>
        <T quiet>{note}</T>
      </View>
      <Fill min={110}>{children}</Fill>
    </View>
  );
}

/* -------------------------------------------------------------- The table */

export function Everyone({
  kind,
  groupName,
  seats,
  period,
  problem,
  canAdd,
  onSeat,
  onAdd,
  onPeriod,
  onGroupName,
  onNext,
  onBack
}: {
  kind: "pair" | "group";
  groupName: string;
  seats: Seat[];
  period: RefreshPeriod;
  problem?: string | null;
  canAdd: boolean;
  onSeat: (i: number) => void;
  onAdd: () => void;
  onPeriod: () => void;
  onGroupName: () => void;
  onNext: () => void;
  onBack: () => void;
}) {
  const t = useBoard();
  const { w, h } = useRoom();
  const { fit, shout, large, whole } = useFit();
  const pair = kind === "pair";
  const side = seats.length <= 3 && !large;
  const col = w / seats.length;
  const who = (s: Seat, i: number) => `${s.name}${i === 0 ? ", you" : ""}. Says ${WAYS[s.presetId].says.toLowerCase()}. Change`;
  const title = pair ? `You and ${call(seats[1].name)}` : groupName;
  const roomy = side && h >= 640;
  return (
    <Screen
      tone="board"
      title={roomy ? undefined : whole(title) ? title : pair ? "The two of you" : "Your group"}
      onBack={onBack}
      bleed
      gap={0}
      foot={
        <>
          <Block label={pair ? "Looks right" : "That\u2019s everyone"} disabled={Boolean(problem)} onPress={onNext} />
          {canAdd ? (
            <Pair>
              <Plain label="Add someone else" onPress={onAdd} style={{ maxWidth: "100%" }} />
            </Pair>
          ) : null}
        </>
      }
    >
      {roomy ? (
        <T size={pair || problem ? shout(title, w - GUTTER * 2, problem ? 40 : 60) : shout(title, w - GUTTER * 2, Math.min(h < 760 ? 60 : 92, (w * 3) / (title.length * 0.62)))} bold accessibilityRole="header" style={{ paddingHorizontal: GUTTER, marginTop: -8, marginBottom: 16 }}>
          {pair ? `You and\n${call(seats[1].name)}` : title}
        </T>
      ) : null}
      {problem ? (
        <View style={{ marginBottom: 16 }}>
          <Say kind="alert">{problem}</Say>
        </View>
      ) : null}
      {side ? (
        <>
          <Fill min={problem ? 130 : 150}>
            {(_, room) => {
              const tall = Math.min(room, (col - 14) / 0.6);
              return (
                <View style={{ flex: 1, flexDirection: "row", alignItems: "flex-end" }}>
                  {seats.map((s, i) => (
                    <Tap key={i} label={who(s, i)} onPress={() => onSeat(i)} style={{ width: col }}>
                      <View style={{ alignItems: "center" }}>
                        <Land delay={i * 120} turn={i % 2 ? -6 : 6}>
                          <Person name={s.name} height={tall} />
                        </Land>
                      </View>
                    </Tap>
                  ))}
                </View>
              );
            }}
          </Fill>
          <View style={{ backgroundColor: t.surface, flexDirection: "row", borderTopWidth: 8, borderTopColor: t.surfaceMuted, paddingTop: 10, paddingBottom: 12 }}>
            {seats.map((s, i) => (
              <Tap key={i} label={who(s, i)} onPress={() => onSeat(i)} style={{ width: col }}>
                <View style={{ minHeight: 60, alignItems: "center", paddingHorizontal: 6 }}>
                  <T size={fit(call(s.name), col - 12, pair ? 32 : 26)} bold center numberOfLines={2}>
                    {call(s.name)}
                  </T>
                  <T size={pair ? "body" : "small"} center style={{ textDecorationLine: "underline" }}>
                    {WAYS[s.presetId].says}
                  </T>
                </View>
              </Tap>
            ))}
          </View>
        </>
      ) : (
        <View style={{ flexGrow: 1 }}>
          {seats.map((s, i) => (
            <Tap key={i} label={who(s, i)} onPress={() => onSeat(i)}>
              <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 14, paddingLeft: i % 2 ? 30 : GUTTER, paddingRight: GUTTER, paddingTop: 10, borderBottomWidth: 4, borderBottomColor: t.surfaceMuted }}>
                <Person name={s.name} height={large ? 92 : 74} />
                <View style={{ flex: 1, minWidth: 0, paddingBottom: 10 }}>
                  <T size={fit(s.name, w - 60 - (large ? 55 : 45), 22)} bold>
                    {s.name}
                  </T>
                  <T style={{ textDecorationLine: "underline" }}>{WAYS[s.presetId].says}</T>
                </View>
              </View>
            </Tap>
          ))}
        </View>
      )}
      <View style={{ paddingHorizontal: GUTTER, paddingTop: 18, marginBottom: -20 }}>
        <T size="lead" bold>
          A new code every {sayPeriod(period)}.
        </T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 24 }}>
          <Plain label="Change how often" onPress={onPeriod} />
          {pair ? null : <Plain label="Rename the group" onPress={onGroupName} />}
        </View>
      </View>
    </Screen>
  );
}

/* ------------------------------------------------------------- Child mode */

/** Tall on one side, small on the other. Each side is the whole answer, so there is nothing else to press. */
export function WhoseHands({
  me,
  child,
  onPick,
  onBack
}: {
  me: string;
  child: boolean;
  onPick: (child: boolean) => void;
  onBack: () => void;
}) {
  const { large } = useFit();
  const { h } = useRoom();
  const half = (kid: boolean) => {
    const label = kid ? "Yes, a child does" : "No, an adult does";
    const note = kid ? "It only shows who is calling, the check and the answer. You choose a PIN that opens the rest." : "It shows everything: codes, messages and settings.";
    return (
      <Tap label={`${label}. ${note}`} selected={kid === child} onPress={() => onPick(kid)} style={large ? { flexGrow: 1 } : { flex: 1 }}>
        <Tone tone={kid ? "sheet" : "board"} style={{ flexGrow: 1, paddingTop: 20, overflow: "hidden" }}>
          <Answer label={label} note={note} />
          <Fill min={large ? 130 : 120}>
            {(w, room) => (
              <View style={{ flex: 1, justifyContent: "flex-end", alignItems: "center" }}>
                <Person name={me} height={Math.min(room - 12, ((w - 20) / 0.6) * (kid ? 0.5 : 1), h * 0.6)} />
              </View>
            )}
          </Fill>
        </Tone>
      </Tap>
    );
  };
  return (
    <Tone tone="board" fill>
      <Head title="Does a child use this phone?" onBack={onBack} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
        <View style={{ flexGrow: 1, flexDirection: large ? "column" : "row", alignItems: "stretch" }}>
          {half(false)}
          {half(true)}
        </View>
      </ScrollView>
    </Tone>
  );
}

function Answer({ label, note }: { label: string; note: string }) {
  return (
    <View style={{ paddingHorizontal: 16, gap: 8 }}>
      <T size="name" bold>
        {label}
      </T>
      <T quiet>{note}</T>
    </View>
  );
}

/* --------------------------------------------------------- Wake their phone */

/** They are lying across the top of the phone because theirs is not paired. Three plain answers below, each saying what happens next. */
export function OtherPhone({
  kind,
  others,
  busy,
  onTogether,
  onApart,
  onLater,
  onBack
}: {
  kind: "pair" | "group";
  others: string[];
  busy?: boolean;
  onTogether: () => void;
  onApart: () => void;
  onLater: () => void;
  onBack: () => void;
}) {
  const { w, h } = useRoom();
  const { whole } = useFit();
  const edge = useBoard().surfaceMuted;
  const pair = kind === "pair";
  const one = pair || others.length === 1;
  const them = call(others[0]);
  const heap = others.slice(0, 6);
  const across = one ? 1 : 2;
  const down = Math.ceil(heap.length / across);
  const band = Math.max(96, h - 500);
  const long = one ? Math.min(w * 1.24, band / 0.6) : Math.min((w - 24 - 8 * (across - 1)) / across, band / down / 0.6);
  return (
    <Tone tone="sheet" fill top="board">
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
        <Tone tone="board" style={{ flexGrow: 1, justifyContent: "space-between" }}>
          <Head title={one ? (whole(them) ? `${them} isn’t paired yet` : "Not paired yet") : "Nobody else is paired yet"} onBack={onBack} />
          <View
            style={{
              flexDirection: "row",
              flexWrap: one ? "nowrap" : "wrap",
              justifyContent: one ? "flex-start" : "center",
              alignItems: "flex-end",
              columnGap: 8,
              rowGap: 6,
              paddingLeft: one ? 12 : 0,
              overflow: "hidden"
            }}
          >
            {(one ? heap.slice(0, 1) : heap).map((n, i) => (
              <Land key={`${n}-${i}`} delay={i * 80} turn={-4}>
                <Person name={n} height={long} fallen />
              </Land>
            ))}
          </View>
          <View style={{ height: 8, backgroundColor: edge }} />
        </Tone>
        <Choice
          main
          title={one ? `${them} is here with me` : "Someone is here with me"}
          note={one ? "Their phone scans a QR code on yours. It takes a few seconds." : `Do ${listNames(others)} one at a time. Each phone scans a QR code on yours.`}
          disabled={busy}
          onPress={onTogether}
        />
        {pair ? <Choice title={`${them} is far away`} note="You do it together on a phone call. It can take ten minutes." disabled={busy} onPress={onApart} /> : null}
        <Choice
          title="Do it later"
          note={
            one
              ? `${them} shows up lying down on your list until you pair. You can’t check ${them} before that. Tap ${them} any time to finish.`
              : "They show up lying down on your list until you pair. You can’t check them before that. Tap anyone, any time, to finish."
          }
          disabled={busy}
          onPress={onLater}
          last={pair}
        />
        {pair ? null : (
          <T quiet style={{ paddingHorizontal: GUTTER, paddingVertical: 16 }}>
            A group has to meet in person. For someone far away, set up just the two of you.
          </T>
        )}
      </ScrollView>
    </Tone>
  );
}

function Choice({ title, note, main, last, disabled, onPress }: { title: string; note: string; main?: boolean; last?: boolean; disabled?: boolean; onPress: () => void }) {
  const t = useAppTheme();
  const { w } = useRoom();
  const { fit } = useFit();
  const ink = main ? t.accentInk : t.ink;
  return (
    <Tap label={`${title}. ${note}`} disabled={disabled} onPress={onPress}>
      <View style={{ backgroundColor: main ? t.accent : t.bg, paddingHorizontal: GUTTER, paddingTop: 14, paddingBottom: 16, gap: 2, borderBottomWidth: main || last ? 0 : 4, borderBottomColor: t.surfaceMuted }}>
        <T size={fit(title, w - GUTTER * 2, 26)} bold color={ink} style={{ textDecorationLine: "underline" }}>
          {title}
        </T>
        <T color={main ? ink : t.inkMuted}>{note}</T>
      </View>
    </Tap>
  );
}
