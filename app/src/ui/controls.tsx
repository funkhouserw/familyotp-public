import React, { useId } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, Path, Pattern, Rect } from "react-native-svg";
import {
  COLOR_BY_ID,
  PRESETS,
  SHAPE_BY_ID,
  type ColorId,
  type ShapeId
} from "../design/palette";
import { isPaleHex, useAppTheme } from "../design/theme";
import type { LiveCodeValue, LivePresetId, RefreshPeriod } from "../core/otp";
import { AppIcon, type AppIconName } from "./icons";
import { useStill } from "./motion";

export function formatRateShort(seconds: RefreshPeriod): string {
  if (seconds === 30) return "30 sec";
  if (seconds === 60) return "1 min";
  if (seconds === 120) return "2 min";
  return "5 min";
}

export function formatPresetShort(presetId: LivePresetId): string {
  switch (presetId) {
    case "n_4@v1":
      return "4 numbers";
    case "n_6@v1":
      return "6 numbers";
    case "w_2@v1":
      return "2 words";
    case "w_3@v1":
      return "3 words";
    case "cs_kid_3@v1":
      return "3 simple colors & shapes";
    case "cs_std_3@v1":
      return "3 colors & shapes";
    case "c_only_5@v1":
      return "5 colors";
    case "s_only_5@v1":
      return "5 shapes";
    default:
      return PRESETS[presetId as keyof typeof PRESETS]?.shortLabel ?? presetId;
  }
}

export function formatPasscodeLine(presetId: LivePresetId, periodSeconds: RefreshPeriod): string {
  return `${formatPresetShort(presetId)}, new every ${formatRateShort(periodSeconds)}`;
}

/** Returns a short recency label during the first 7 days after adding/re-adding a contact (Critique #9). */
export function formatAddedRecency(pairedAtSec: number, nowSec: number): string | null {
  if (!Number.isFinite(pairedAtSec) || pairedAtSec <= 0 || !Number.isFinite(nowSec)) return null;
  const ageSec = nowSec - pairedAtSec;
  if (ageSec < -300 || ageSec > 7 * 86400) return null;
  const days = Math.floor(Math.max(0, ageSec) / 86400);
  if (days === 0) return "Added today";
  if (days === 1) return "Added yesterday";
  return `Added ${days} days ago`;
}

export async function hapticTap(enabled = true, kind: "light" | "success" | "warning" = "light") {
  if (!enabled || Platform.OS === "web") return;
  try {
    const Haptics = await import("expo-haptics");
    if (kind === "success") await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    else if (kind === "warning") await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    else await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {
    // Optional on devices without haptic motor
  }
}

export function ScreenShell({
  title,
  onBack,
  headerRight,
  footer,
  bgOverride,
  scroll = true,
  children
}: {
  title?: string;
  onBack?: () => void;
  headerRight?: React.ReactNode;
  footer?: React.ReactNode;
  bgOverride?: string;
  scroll?: boolean;
  children: React.ReactNode;
}) {
  const t = useAppTheme();
  const bg = bgOverride ?? t.bg;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: bg }} edges={["top", "bottom"]}>
      <StatusBar barStyle={isPaleHex(bg) ? "dark-content" : "light-content"} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        enabled={Platform.OS !== "web"}
      >
        {onBack || title || headerRight ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: 16,
              paddingTop: 8,
              paddingBottom: 10,
              gap: 12
            }}
          >
            {onBack ? <IconButton icon="back" label="Back" onPress={onBack} /> : null}
            {title ? (
              <Text
                accessibilityRole="header"
                numberOfLines={2}
                style={{
                  flex: 1,
                  fontSize: 24,
                  fontWeight: "800",
                  letterSpacing: -0.4,
                  color: bgOverride === t.stopBg ? t.stopInk : bgOverride === t.matchBg ? t.matchInk : t.ink
                }}
              >
                {title}
              </Text>
            ) : (
              <View style={{ flex: 1 }} />
            )}
            {headerRight}
          </View>
        ) : null}
        {scroll ? (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 24, gap: 14, flexGrow: 1 }}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        ) : (
          <View style={{ flex: 1 }}>{children}</View>
        )}
        {footer ? (
          <View
            style={{
              paddingHorizontal: 18,
              paddingTop: 10,
              paddingBottom: 14,
              gap: 10,
              backgroundColor: bg
            }}
          >
            {footer}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  active = false,
  bgColor,
  iconColor,
  size = 48
}: {
  icon: AppIconName;
  label: string;
  onPress: () => void;
  active?: boolean;
  bgColor?: string;
  iconColor?: string;
  size?: number;
}) {
  const t = useAppTheme();
  const bg = bgColor ?? (active ? t.accent : t.surface);
  const fg = iconColor ?? (active ? t.accentInk : t.ink);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={active ? { selected: true } : undefined}
      hitSlop={4}
      style={({ pressed }) => ({
        width: Math.max(48, size),
        height: Math.max(48, size),
        borderRadius: Math.max(48, size) / 2,
        backgroundColor: bg,
        borderWidth: t.isHighContrast ? 2 : 1,
        borderColor: active ? t.accent : t.isHighContrast ? t.borderStrong : t.controlBorder,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.72 : 1
      })}
    >
      <AppIcon name={icon} size={22} color={fg} />
    </Pressable>
  );
}

export function ActionButton({
  label,
  subtitle,
  icon,
  variant = "secondary",
  disabled = false,
  onPress,
  style
}: {
  label: string;
  subtitle?: string;
  icon?: AppIconName;
  variant?: "primary" | "secondary" | "danger" | "ghost" | "on-stop";
  disabled?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useAppTheme();
  const bg =
    variant === "primary"
      ? t.accent
      : variant === "danger"
        ? t.stopBg
        : variant === "on-stop"
          ? t.onStopBtnBg
          : variant === "ghost"
            ? "transparent"
            : t.surface;
  const fg =
    variant === "primary"
      ? t.accentInk
      : variant === "danger"
        ? t.stopInk
        : variant === "on-stop"
          ? t.onStopBtnInk
          : t.ink;
  const subFg =
    variant === "primary"
      ? t.accentInk
      : variant === "danger"
        ? t.stopInk
        : variant === "on-stop"
          ? t.onStopBtnInk
          : t.inkMuted;
  const borderColor =
    variant === "ghost"
      ? "transparent"
      : variant === "primary"
        ? t.accent
        : variant === "danger"
          ? t.stopBg
          : variant === "on-stop"
            ? t.onStopBtnBg
            : t.isHighContrast
              ? t.borderStrong
              : t.controlBorder;

  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${label}. ${subtitle}` : label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        {
          minHeight: subtitle ? 72 : 54,
          borderRadius: 18,
          paddingHorizontal: 18,
          paddingVertical: subtitle ? 14 : 12,
          backgroundColor: bg,
          borderWidth: variant === "ghost" ? 0 : t.isHighContrast ? 2 : 1,
          borderColor,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: subtitle ? "flex-start" : "center",
          gap: 12,
          opacity: disabled ? 0.45 : pressed ? 0.78 : 1
        },
        style
      ]}
    >
      {icon ? <AppIcon name={icon} size={22} color={fg} /> : null}
      <View style={{ flexShrink: 1, alignItems: subtitle ? "flex-start" : "center" }}>
        <Text
          style={{
            fontSize: subtitle ? 18 : 17,
            fontWeight: "700",
            color: fg,
            textAlign: subtitle ? "left" : "center"
          }}
        >
          {label}
        </Text>
        {subtitle ? (
          <Text style={{ fontSize: 14, color: subFg, marginTop: 2 }}>{subtitle}</Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export function ListRow({
  leading,
  title,
  subtitle,
  trailing,
  onPress,
  accessibilityLabel,
  accessibilityRole = "button",
  accessibilityState,
  danger = false
}: {
  leading?: React.ReactNode;
  title: string;
  subtitle?: string;
  trailing?: React.ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityRole?: "button" | "checkbox" | "radio";
  accessibilityState?: { checked?: boolean; selected?: boolean; disabled?: boolean };
  danger?: boolean;
}) {
  const t = useAppTheme();
  const { fontScale } = useWindowDimensions();
  const allowFullSubtitle = fontScale > 1.3;
  const content = (
    <>
      {leading}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          numberOfLines={allowFullSubtitle ? undefined : 2}
          style={{
            fontSize: 17,
            fontWeight: "700",
            color: danger ? t.danger : t.ink
          }}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text
            numberOfLines={allowFullSubtitle ? undefined : 2}
            style={{ fontSize: 14, color: t.inkMuted, marginTop: 2 }}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing}
    </>
  );

  if (!onPress) {
    return (
      <View
        style={{
          minHeight: 64,
          paddingHorizontal: 18,
          paddingVertical: 10,
          flexDirection: "row",
          alignItems: "center",
          gap: 14
        }}
      >
        {content}
      </View>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityState}
      accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}. ${subtitle}` : title)}
      style={({ pressed }) => ({
        minHeight: 64,
        paddingHorizontal: 18,
        paddingVertical: 10,
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        backgroundColor: pressed ? t.surfaceMuted : "transparent"
      })}
    >
      {content}
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const t = useAppTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      style={({ pressed }) => ({
        minHeight: 48,
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderRadius: 24,
        backgroundColor: selected ? t.chipActiveBg : t.chipBg,
        borderWidth: t.isHighContrast ? 2 : 1,
        borderColor: selected ? t.chipActiveBg : t.isHighContrast ? t.borderStrong : t.controlBorder,
        alignItems: "center",
        justifyContent: "center",
        opacity: pressed ? 0.78 : 1
      })}
    >
      <Text
        style={{
          fontSize: 15,
          fontWeight: "700",
          color: selected ? t.chipActiveInk : t.chipInk
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function SegmentedTabs<T extends string>({
  tabs,
  value,
  onChange
}: {
  tabs: Array<{ key: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
}) {
  const t = useAppTheme();
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flex: 1,
        flexDirection: "row",
        backgroundColor: t.surfaceMuted,
        borderRadius: 26,
        padding: 4,
        borderWidth: t.isHighContrast ? 2 : 1,
        borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder
      }}
    >
      {tabs.map((tab) => {
        const active = tab.key === value;
        return (
          <Pressable
            key={tab.key}
            onPress={() => onChange(tab.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={tab.label}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 48,
              borderRadius: 22,
              backgroundColor: active ? t.accent : "transparent",
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: 8,
              paddingVertical: 6,
              opacity: pressed ? 0.8 : 1
            })}
          >
            <Text
              numberOfLines={2}
              style={{
                fontSize: 15,
                fontWeight: active ? "800" : "700",
                color: active ? t.accentInk : t.ink,
                textAlign: "center"
              }}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  const t = useAppTheme();
  return (
    <Text
      accessibilityRole="header"
      style={{
        fontSize: 13,
        fontWeight: "800",
        letterSpacing: 0.4,
        textTransform: "uppercase",
        color: t.inkSubtle,
        paddingHorizontal: 18,
        paddingTop: 14,
        paddingBottom: 6
      }}
    >
      {children}
    </Text>
  );
}

export function Card({
  children,
  style
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useAppTheme();
  return (
    <View
      style={[
        {
          backgroundColor: t.surface,
          borderRadius: 20,
          padding: 16,
          gap: 10,
          borderWidth: t.isHighContrast ? 2 : 1,
          borderColor: t.isHighContrast ? t.borderStrong : t.border
        },
        style
      ]}
    >
      {children}
    </View>
  );
}

export function SheetModal({
  visible,
  onClose,
  title,
  reduceMotion = false,
  children
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  reduceMotion?: boolean;
  children: React.ReactNode;
}) {
  const t = useAppTheme();
  const osStill = useStill();
  const insets = useSafeAreaInsets();
  const still = reduceMotion || osStill;
  return (
    <Modal visible={visible} transparent animationType={still ? "none" : "fade"} onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        enabled={Platform.OS !== "web"}
        style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.48)" }}
      >
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <View
          accessibilityViewIsModal
          style={{
            backgroundColor: t.surface,
            borderTopLeftRadius: 26,
            borderTopRightRadius: 26,
            paddingTop: 14,
            paddingBottom: Math.max(28, insets.bottom + 12),
            maxHeight: "86%",
            borderTopWidth: t.isHighContrast ? 2 : 0,
            borderColor: t.borderStrong
          }}
        >
          {title ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: 18,
                paddingBottom: 10,
                gap: 12
              }}
            >
              <Text accessibilityRole="header" style={{ flex: 1, fontSize: 20, fontWeight: "800", color: t.ink }}>
                {title}
              </Text>
              <IconButton icon="close" label="Close" onPress={onClose} />
            </View>
          ) : null}
          <ScrollView contentContainerStyle={{ paddingHorizontal: 18, gap: 12 }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Banner({
  kind = "info",
  title,
  body
}: {
  kind?: "info" | "warn" | "match" | "stop";
  title?: string;
  body: string;
}) {
  const t = useAppTheme();
  const bg =
    kind === "match" ? t.matchBg : kind === "warn" ? t.warnBg : kind === "stop" ? t.stopBg : t.accentSoft;
  const fg =
    kind === "match" ? t.matchInk : kind === "warn" ? t.warnInk : kind === "stop" ? t.stopInk : t.ink;
  const icon: AppIconName =
    kind === "match" ? "ok" : kind === "warn" ? "warn" : kind === "stop" ? "stop" : "shield";
  const liveRegion = kind === "stop" ? "assertive" : kind === "warn" || kind === "match" ? "polite" : "none";
  return (
    <View
      accessibilityRole={kind === "warn" || kind === "stop" ? "alert" : "text"}
      accessibilityLiveRegion={liveRegion}
      style={{
        backgroundColor: bg,
        borderRadius: 16,
        padding: 14,
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 10,
        borderWidth: t.isHighContrast ? 2 : 0,
        borderColor: t.borderStrong
      }}
    >
      <AppIcon name={icon} size={20} color={fg} />
      <View style={{ flex: 1, gap: 2 }}>
        {title ? <Text style={{ fontSize: 16, fontWeight: "800", color: fg }}>{title}</Text> : null}
        <Text style={{ fontSize: 15, color: fg, lineHeight: 21 }}>{body}</Text>
      </View>
    </View>
  );
}

/* -------------------------------------------------------------------------- */
/* CVD-Safe Patterned Color & Shape Tokens (all 4 visual presets supported!)  */
/* -------------------------------------------------------------------------- */

const SHAPE_PATH: Record<ShapeId, string> = {
  circle: "M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19z",
  square: "M3 3h18v18H3z",
  triangle: "M12 2.5 22 20.5H2z",
  star: "m12 1.8 3 6.5 7 .8-5.2 4.7 1.5 7L12 17.4 5.7 20.8l1.5-7L2 9.1l7-.8z",
  heart: "M12 21.2C-2.5 11.2 4.5 1.8 12 8.2c7.5-6.4 14.5 3 0 13z",
  diamond: "M12 1.8 22.2 12 12 22.2 1.8 12z"
};

export function CodeTokenSvg({
  color,
  shape,
  size = 48,
  showPatterns = true
}: {
  color?: ColorId;
  shape?: ShapeId;
  size?: number;
  showPatterns?: boolean;
}) {
  const t = useAppTheme();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const cDef = color ? COLOR_BY_ID[color] : undefined;
  const fillHex = cDef?.hex ?? t.ink;
  const patColor = cDef?.patternColor ?? t.bg;
  const strokeHex =
    color === "black" && t.isDark
      ? "#E2E8F0"
      : cDef?.strokeHex ?? (t.isDark ? t.bg : "#0E1310");
  const patId = `fotp-pat-${color ?? "mono"}-${uid}`;
  const path = SHAPE_PATH[shape ?? "square"];

  const renderPattern = () => {
    if (!cDef || !showPatterns || cDef.pattern === "solid") return null;
    if (cDef.pattern === "stripes-diag") {
      return (
        <Pattern id={patId} width="5" height="5" patternUnits="userSpaceOnUse">
          <Rect width="5" height="5" fill={fillHex} />
          <Path d="M-1 1 1-1M0 5 5 0M4 6 6 4" stroke={patColor} strokeWidth="1.2" />
        </Pattern>
      );
    }
    if (cDef.pattern === "dots") {
      return (
        <Pattern id={patId} width="5" height="5" patternUnits="userSpaceOnUse">
          <Rect width="5" height="5" fill={fillHex} />
          <Circle cx="2.5" cy="2.5" r="1.05" fill={patColor} />
        </Pattern>
      );
    }
    if (cDef.pattern === "bars-horiz") {
      return (
        <Pattern id={patId} width="5" height="4.5" patternUnits="userSpaceOnUse">
          <Rect width="5" height="4.5" fill={fillHex} />
          <Path d="M0 1.4h5" stroke={patColor} strokeWidth="1.2" />
        </Pattern>
      );
    }
    if (cDef.pattern === "crosshatch") {
      return (
        <Pattern id={patId} width="5" height="5" patternUnits="userSpaceOnUse">
          <Rect width="5" height="5" fill={fillHex} />
          <Path d="M0 0l5 5M5 0 0 5" stroke={patColor} strokeWidth="0.95" />
        </Pattern>
      );
    }
    // ring-bold / double wave
    return (
      <Pattern id={patId} width="6" height="6" patternUnits="userSpaceOnUse">
        <Rect width="6" height="6" fill={fillHex} />
        <Path d="M0 3Q1.5 1 3 3T6 3" stroke={patColor} strokeWidth="1.1" fill="none" />
      </Pattern>
    );
  };

  const usesPattern = Boolean(cDef && showPatterns && cDef.pattern !== "solid");
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
      <Defs>{renderPattern()}</Defs>
      <Path
        d={path}
        fill={usesPattern ? `url(#${patId})` : fillHex}
        stroke={strokeHex}
        strokeWidth={color === "black" && t.isDark ? "2.2" : "1.35"}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function tokenAccessibilityLabel(color?: ColorId, shape?: ShapeId): string {
  const parts: string[] = [];
  if (color) parts.push(COLOR_BY_ID[color].label);
  if (shape) parts.push(SHAPE_BY_ID[shape].label);
  return parts.join(" ");
}

function formatGroupedDigits(digits: string): string {
  return digits.length === 6
    ? `${digits.slice(0, 3)} ${digits.slice(3)}`
    : digits.length === 4
      ? `${digits.slice(0, 2)} ${digits.slice(2)}`
      : digits;
}

function buildCodeAccessibilitySummary(code: LiveCodeValue, secondsRemaining: number): string {
  let spoken = "";
  if (code.digits) {
    spoken = formatGroupedDigits(code.digits).split("").join(" ");
  } else if (code.words) {
    spoken = code.words.join(", ");
  } else if (code.colorShapes) {
    spoken = code.colorShapes.map((p) => tokenAccessibilityLabel(p.color, p.shape)).join(", ");
  } else if (code.colors) {
    spoken = code.colors.map((c) => COLOR_BY_ID[c].label).join(", ");
  } else if (code.shapes) {
    spoken = code.shapes.map((s) => SHAPE_BY_ID[s].label).join(", ");
  }
  return `Code ${spoken}. ${secondsRemaining} seconds left.`;
}

export function LiveCodeStrip({
  code,
  secondsRemaining,
  variant = "row",
  showPatterns = true,
  showLabels = true,
  extraLarge = false
}: {
  code: LiveCodeValue | null;
  secondsRemaining: number;
  variant?: "row" | "card";
  showPatterns?: boolean;
  showLabels?: boolean;
  extraLarge?: boolean;
}) {
  const t = useAppTheme();
  if (!code) return null;

  const isRow = variant === "row";
  const isExpiring = secondsRemaining <= 5;
  const pillBg = isExpiring ? t.warnBg : t.accentSoft;
  const pillFg = isExpiring ? t.warnInk : t.inkMuted;
  const pillText = isRow
    ? `${secondsRemaining}s`
    : isExpiring
      ? `New code soon · ${secondsRemaining}s`
      : `${secondsRemaining}s left`;

  const renderContent = () => {
    if (code.digits) {
      return (
        <Text
          selectable={!isRow}
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={isRow ? 1.3 : 1.5}
          style={{
            fontSize: isRow ? 20 : extraLarge ? 46 : 38,
            fontWeight: "800",
            letterSpacing: isRow ? 1 : 2,
            fontVariant: ["tabular-nums"],
            color: t.ink,
            flexShrink: 1
          }}
        >
          {formatGroupedDigits(code.digits)}
        </Text>
      );
    }
    if (code.words) {
      if (isRow) {
        return (
          <Text
            style={{
              fontSize: 16,
              fontWeight: "800",
              color: t.ink,
              flexShrink: 1
            }}
          >
            {code.words.join(" · ")}
          </Text>
        );
      }
      return (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
          {code.words.map((w, idx) => (
            <View
              key={`${w}-${idx}`}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 6,
                borderRadius: 14,
                backgroundColor: t.bg,
                borderWidth: t.isHighContrast ? 2 : 1,
                borderColor: t.isHighContrast ? t.borderStrong : t.border
              }}
            >
              <Text
                selectable
                style={{
                  fontSize: extraLarge ? 32 : 26,
                  fontWeight: "800",
                  color: t.ink
                }}
              >
                {w}
              </Text>
            </View>
          ))}
        </View>
      );
    }
    if (code.colorShapes) {
      return (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: isRow ? 6 : 14, alignItems: "flex-start" }}>
          {code.colorShapes.map((pair, idx) => (
            <View key={idx} style={{ alignItems: "center", gap: isRow ? 0 : 4 }}>
              <CodeTokenSvg
                color={pair.color}
                shape={pair.shape}
                size={isRow ? 22 : extraLarge ? 48 : 40}
                showPatterns={showPatterns}
              />
              {!isRow && showLabels !== false ? (
                <Text style={{ fontSize: 12, fontWeight: "700", color: t.inkMuted, textAlign: "center" }}>
                  {COLOR_BY_ID[pair.color].label}{"\n"}{SHAPE_BY_ID[pair.shape].label}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      );
    }
    if (code.colors) {
      return (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: isRow ? 6 : 12, alignItems: "flex-start" }}>
          {code.colors.map((c, idx) => (
            <View key={idx} style={{ alignItems: "center", gap: isRow ? 0 : 4 }}>
              <CodeTokenSvg
                color={c}
                shape="square"
                size={isRow ? 20 : extraLarge ? 42 : 36}
                showPatterns={showPatterns}
              />
              {!isRow && showLabels !== false ? (
                <Text style={{ fontSize: 12, fontWeight: "700", color: t.inkMuted }}>
                  {COLOR_BY_ID[c].label}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      );
    }
    if (code.shapes) {
      return (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: isRow ? 6 : 12, alignItems: "flex-start" }}>
          {code.shapes.map((s, idx) => (
            <View key={idx} style={{ alignItems: "center", gap: isRow ? 0 : 4 }}>
              <CodeTokenSvg
                shape={s}
                size={isRow ? 20 : extraLarge ? 42 : 36}
                showPatterns={false}
              />
              {!isRow && showLabels !== false ? (
                <Text style={{ fontSize: 12, fontWeight: "700", color: t.inkMuted }}>
                  {SHAPE_BY_ID[s].label}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      );
    }
    return null;
  };

  if (isRow) {
    return (
      <View
        accessible
        accessibilityLabel={buildCodeAccessibilitySummary(code, secondsRemaining)}
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 8,
          marginTop: 4
        }}
      >
        {renderContent()}
        <View
          style={{
            paddingHorizontal: 8,
            paddingVertical: 2,
            borderRadius: 999,
            backgroundColor: pillBg
          }}
        >
          <Text style={{ fontSize: 12, fontWeight: "700", color: pillFg, fontVariant: ["tabular-nums"] }}>
            {pillText}
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View
      accessible
      accessibilityLabel={buildCodeAccessibilitySummary(code, secondsRemaining)}
      style={{
        alignItems: "center",
        gap: 10,
        paddingVertical: 4
      }}
    >
      {renderContent()}
      <View
        style={{
          paddingHorizontal: 12,
          paddingVertical: 4,
          borderRadius: 999,
          backgroundColor: pillBg
        }}
      >
        <Text style={{ fontSize: 13, fontWeight: "700", color: pillFg, fontVariant: ["tabular-nums"] }}>
          {pillText}
        </Text>
      </View>
    </View>
  );
}
