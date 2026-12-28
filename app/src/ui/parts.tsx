import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View, useWindowDimensions, type StyleProp, type TextInputProps, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { Tone, useAppTheme, type Edge, type ToneName } from "../design/theme";
import { FONT_BODY } from "./fonts";
import { Tap } from "./motion";
import { T } from "./type";

export const GUTTER = 20;

/* ---------------------------------------------------------------- Screen */

export function Arrow({ size = 48, color, turn = 0 }: { size?: number; color: string; turn?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" style={turn ? { transform: [{ rotate: `${turn}deg` }] } : undefined}>
      <Path d="M8 24 L25 8 V18 H42 V30 H25 V40 Z" fill={color} />
    </Svg>
  );
}

/**
 * Every screen. `board` for people, codes and answers; `sheet` for setup, forms and settings.
 * `foot` stays put at the bottom; everything else scrolls, so 200% text never hides a button.
 */
export function Screen({
  tone = "sheet",
  title,
  note,
  onBack,
  backLabel = "Back",
  corner,
  foot,
  scroll = true,
  gap = 24,
  bleed = false,
  top,
  children
}: {
  tone?: ToneName;
  /** Say so when a colored band touches the top of the screen */
  top?: Edge;
  title?: string;
  note?: string;
  onBack?: () => void;
  backLabel?: string;
  /** Sits at the right of the title, standing on the line. Usually a <Person>. */
  corner?: React.ReactNode;
  foot?: React.ReactNode;
  scroll?: boolean;
  gap?: number;
  /** Children handle their own side margins */
  bleed?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <Tone tone={tone} fill top={top} bottom={foot ? "foot" : "ground"}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "web" ? undefined : "padding"}>
        <Head title={title} note={note} onBack={onBack} backLabel={backLabel} corner={corner} />
        {scroll ? (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ flexGrow: 1, paddingHorizontal: bleed ? 0 : GUTTER, paddingTop: 12, paddingBottom: 32, gap }}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        ) : (
          <View style={{ flex: 1, paddingHorizontal: bleed ? 0 : GUTTER, paddingTop: 12, gap }}>{children}</View>
        )}
        {foot ? <Foot>{foot}</Foot> : null}
      </KeyboardAvoidingView>
    </Tone>
  );
}

export function Head({
  title,
  note,
  onBack,
  backLabel = "Back",
  corner
}: {
  title?: string;
  note?: string;
  onBack?: () => void;
  backLabel?: string;
  corner?: React.ReactNode;
}) {
  const t = useAppTheme();
  const { fontScale = 1 } = useWindowDimensions();
  if (!title && !onBack) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", paddingLeft: onBack ? 12 : GUTTER, paddingRight: GUTTER, paddingTop: 12, paddingBottom: 8, gap: 8 }}>
      {onBack ? (
        <Tap label={backLabel} onPress={onBack} style={{ width: 48, height: 48 }}>
          <Arrow color={t.ink} />
        </Tap>
      ) : null}
      <View style={{ flex: 1, minWidth: 0, paddingTop: onBack ? 5 : 0 }}>
        {title ? (
          <T size={Math.min(title.length > 16 ? 30 : 36, 46 / fontScale)} bold accessibilityRole="header">
            {title}
          </T>
        ) : null}
        {note ? <T quiet>{note}</T> : null}
      </View>
      {corner ? <View style={{ alignSelf: "flex-end" }}>{corner}</View> : null}
    </View>
  );
}

export function Foot({ children }: { children: React.ReactNode }) {
  const t = useAppTheme();
  return (
    <View style={{ backgroundColor: t.surfaceMuted, paddingTop: 16, paddingBottom: 24, gap: 12, borderTopWidth: t.isHighContrast ? 2 : 0, borderTopColor: t.ink }}>
      {children}
    </View>
  );
}

/* --------------------------------------------------------------- Actions */

/** The one thing to do. Runs in from the left edge, cut square there and round at the other end. */
export function Block({
  label,
  onPress,
  disabled,
  big,
  short,
  kind = "main",
  style
}: {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  big?: boolean;
  /** Hug the words instead of running across */
  short?: boolean;
  /** `alert` is for things that cannot be undone */
  kind?: "main" | "second" | "alert";
  style?: StyleProp<ViewStyle>;
}) {
  const t = useAppTheme();
  const h = big ? 84 : 64;
  // Not ready yet: an empty outline, so it shows up on paper and in the foot alike.
  const bg = disabled ? "transparent" : kind === "alert" ? t.cautionSoft : kind === "second" ? t.surface : t.accent;
  const fg = disabled ? t.inkMuted : kind === "alert" ? t.caution : kind === "second" ? t.ink : t.accentInk;
  return (
    <Tap
      label={label}
      onPress={onPress}
      disabled={disabled}
      style={[{ marginRight: GUTTER, alignSelf: short ? "flex-start" : "stretch" }, style]}
    >
      <View
        style={{
          minHeight: h,
          backgroundColor: bg,
          borderTopRightRadius: h / 2,
          borderBottomRightRadius: h / 2,
          borderWidth: disabled ? 3 : t.isHighContrast ? 2 : 0,
          borderLeftWidth: 0,
          borderColor: disabled ? t.inkMuted : t.ink,
          justifyContent: "center",
          paddingVertical: 12,
          paddingLeft: GUTTER,
          paddingRight: h / 2 + 4
        }}
      >
        <T size={big ? 34 : 24} bold color={fg}>
          {label}
        </T>
      </View>
    </Tap>
  );
}

/** A quieter action: bold words, underlined with a thick rule so it never looks like plain text. */
export function Plain({
  label,
  onPress,
  disabled,
  style
}: {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useAppTheme();
  return (
    <Tap label={label} onPress={onPress} disabled={disabled} style={[{ minHeight: 48, justifyContent: "center", alignSelf: "flex-start" }, style]} innerStyle={{ justifyContent: "center" }}>
      <T bold color={disabled ? t.inkSubtle : t.ink} style={{ textDecorationLine: "underline" }}>
        {label}
      </T>
    </Tap>
  );
}

/** Two quiet actions side by side under a Block. */
export function Pair({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: 24, paddingHorizontal: GUTTER }}>
      {children}
    </View>
  );
}

/* ------------------------------------------------------------------ Lists */

/** One line in a list. A thick rule underneath is the shelf it stands on. */
export function Row({
  title,
  note,
  onPress,
  left,
  right,
  label,
  last
}: {
  title: string;
  note?: string;
  onPress?: () => void;
  left?: React.ReactNode;
  right?: React.ReactNode;
  label?: string;
  last?: boolean;
}) {
  const t = useAppTheme();
  const body = (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-end",
        gap: 12,
        minHeight: 68,
        paddingTop: 12,
        borderBottomWidth: last ? 0 : 4,
        borderBottomColor: t.surfaceMuted
      }}
    >
      {left}
      <View style={{ flex: 1, minWidth: 0, paddingBottom: 12 }}>
        <T size={22} bold>
          {title}
        </T>
        {note ? <T quiet>{note}</T> : null}
      </View>
      {right ? <View style={{ paddingBottom: 12, alignSelf: "center" }}>{right}</View> : null}
    </View>
  );
  return onPress ? (
    <Tap label={label ?? (note ? `${title}, ${note}` : title)} onPress={onPress}>
      {body}
    </Tap>
  ) : (
    body
  );
}

/** A heading inside a screen, tight to what it names. */
export function Section({ title, note, children, gap = 12 }: { title?: string; note?: string; children?: React.ReactNode; gap?: number }) {
  return (
    <View style={{ gap }}>
      {title ? (
        <View>
          <T size="name" accessibilityRole="header">
            {title}
          </T>
          {note ? <T quiet>{note}</T> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/* --------------------------------------------------------------- Controls */

/** Pick one. The chosen one is a solid block, the rest lie flat. */
export function Pick<V extends string | number>({
  label,
  options,
  value,
  onChange
}: {
  label: string;
  options: ReadonlyArray<{ value: V; label: string; note?: string }>;
  value: V | undefined;
  onChange: (v: V) => void;
}) {
  const t = useAppTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Tap key={String(o.value)} label={o.note ? `${o.label}, ${o.note}` : o.label} role="radio" checked={on} selected={on} onPress={() => onChange(o.value)} style={{ flexGrow: 1 }}>
            <View
              style={{
                minHeight: 56,
                paddingHorizontal: 14,
                paddingVertical: 10,
                justifyContent: "center",
                backgroundColor: on ? t.accent : t.surface,
                borderWidth: t.isHighContrast ? 2 : 0,
                borderColor: t.ink
              }}
            >
              <T bold color={on ? t.accentInk : t.ink}>
                {o.label}
              </T>
              {o.note ? (
                <T size="small" color={on ? t.accentInk : t.inkMuted}>
                  {o.note}
                </T>
              ) : null}
            </View>
          </Tap>
        );
      })}
    </View>
  );
}

/** On or off: a half-round block that slides along its slot. The word is always written out. */
export function Switch({ title, note, value, onChange }: { title: string; note?: string; value: boolean; onChange: (v: boolean) => void }) {
  const t = useAppTheme();
  return (
    <Tap label={note ? `${title}. ${note}` : title} role="switch" checked={value} onPress={() => onChange(!value)}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16, minHeight: 68, paddingVertical: 12, borderBottomWidth: 4, borderBottomColor: t.surfaceMuted }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={22} bold>
            {title}
          </T>
          {note ? <T quiet>{note}</T> : null}
        </View>
        <View style={{ alignItems: "center", gap: 2 }}>
          <View style={{ width: 72, height: 36, backgroundColor: value ? t.accent : t.surfaceMuted, borderTopRightRadius: 18, borderBottomRightRadius: 18, borderWidth: t.isHighContrast ? 2 : 0, borderColor: t.ink }}>
            <View
              style={{
                position: "absolute",
                top: 4,
                bottom: 4,
                width: 30,
                left: value ? 36 : 4,
                backgroundColor: value ? t.accentInk : t.ink,
                borderTopRightRadius: value ? 14 : 0,
                borderBottomRightRadius: value ? 14 : 0
              }}
            />
          </View>
          <T size="small" bold>
            {value ? "On" : "Off"}
          </T>
        </View>
      </View>
    </Tap>
  );
}

export function Field({
  label,
  hint,
  error,
  ...input
}: { label: string; hint?: string; error?: string | null } & Omit<TextInputProps, "style">) {
  const t = useAppTheme();
  const [on, setOn] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <T bold>{label}</T>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={t.inkSubtle}
        {...input}
        onFocus={(e) => {
          setOn(true);
          input.onFocus?.(e);
        }}
        onBlur={(e) => {
          setOn(false);
          input.onBlur?.(e);
        }}
        style={{
          fontFamily: FONT_BODY,
          fontSize: 24,
          color: t.ink,
          backgroundColor: t.surface,
          minHeight: input.multiline ? 120 : 64,
          paddingHorizontal: 14,
          paddingVertical: 12,
          textAlignVertical: input.multiline ? "top" : "center",
          borderWidth: t.isHighContrast ? 2 : 0,
          borderBottomWidth: on ? 6 : 3,
          borderColor: t.ink,
          // The thick rule underneath shows focus; browsers would add a blue ring on top.
          ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null)
        }}
      />
      {error ? <Say kind="alert">{error}</Say> : hint ? <T quiet>{hint}</T> : null}
    </View>
  );
}

/** Something you need to know. Quiet words by default; `alert` is a solid tangerine block for when it matters. */
export function Say({ kind = "plain", title, children }: { kind?: "plain" | "alert"; title?: string; children?: React.ReactNode }) {
  const t = useAppTheme();
  const alert = kind === "alert";
  return (
    <View
      accessibilityRole={alert ? "alert" : undefined}
      style={alert ? { backgroundColor: t.cautionSoft, paddingHorizontal: 16, paddingVertical: 14 } : undefined}
    >
      {title ? (
        <T size="lead" bold color={alert ? t.caution : undefined}>
          {title}
        </T>
      ) : null}
      {children ? (
        <T color={alert ? t.caution : undefined} quiet={!alert}>
          {children}
        </T>
      ) : null}
    </View>
  );
}

/* ------------------------------------------------------------------ Timer */

export function sayTime(s: number): string {
  if (s >= 60) return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  return `${s} ${s === 1 ? "second" : "seconds"}`;
}

/** Score track: one notch per slice of time, taken away as it runs down. */
export function Track({ left, total, notches = 30, height = 16 }: { left: number; total: number; notches?: number; height?: number }) {
  const t = useAppTheme();
  const on = Math.max(0, Math.min(notches, Math.ceil((left / total) * notches)));
  return (
    <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: left }} style={{ flexDirection: "row", gap: 3, height }}>
      {Array.from({ length: notches }, (_, i) => (
        <View key={i} style={{ flex: 1, backgroundColor: i < on ? t.ink : t.surfaceMuted }} />
      ))}
    </View>
  );
}

/* ----------------------------------------------------------------- Digits */

export function Digits({ value, length, size = 56 }: { value: string; length: number; size?: number }) {
  const t = useAppTheme();
  const half = length > 4 ? length / 2 : length;
  return (
    <View accessibilityLabel={value ? value.split("").join(" ") : `${length} empty places`} style={{ flexDirection: "row", gap: 4 }}>
      {Array.from({ length }, (_, i) => (
        <View
          key={i}
          style={{
            flex: 1,
            height: size * 1.25,
            marginLeft: i === half ? 12 : 0,
            alignItems: "center",
            justifyContent: "center",
            borderBottomWidth: 6,
            borderBottomColor: i === value.length ? t.ink : t.surfaceMuted
          }}
        >
          <T size={size} bold tabular>
            {value[i] ?? ""}
          </T>
        </View>
      ))}
    </View>
  );
}

export function Keypad({ onDigit, onDelete, onClear }: { onDigit: (d: string) => void; onDelete: () => void; onClear: () => void }) {
  const t = useAppTheme();
  const tall = useWindowDimensions().height;
  // Every key has to be on screen at once, down to the smallest phones.
  const key = tall < 620 ? 48 : tall < 700 ? 60 : 72;
  const rows = [["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["Clear", "0", "Undo"]];
  return (
    <View style={{ gap: 4 }}>
      {rows.map((r) => (
        <View key={r[0]} style={{ flexDirection: "row", gap: 4 }}>
          {r.map((k) => {
            const word = k.length > 1;
            return (
              <Tap key={k} label={k} onPress={() => (k === "Clear" ? onClear() : k === "Undo" ? onDelete() : onDigit(k))} style={{ flex: 1 }}>
                <View style={{ height: key, alignItems: "center", justifyContent: "center", backgroundColor: word ? "transparent" : t.surface, borderWidth: t.isHighContrast ? 2 : 0, borderColor: t.ink }}>
                  <T size={word ? 20 : 36} bold tabular>
                    {k}
                  </T>
                </View>
              </Tap>
            );
          })}
        </View>
      ))}
    </View>
  );
}




