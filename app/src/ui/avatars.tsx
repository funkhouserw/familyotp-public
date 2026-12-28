import React from "react";
import { Image, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { useAppTheme } from "../design/theme";
import { AppIcon } from "./icons";

/** Guaranteed >= 7:1 contrast with dark ink #121915 (verified in wcag.test.ts). */
export const AVATAR_TINTS = [
  "#FDE68A",
  "#BFDBFE",
  "#FBCFE8",
  "#DDD6FE",
  "#FED7AA",
  "#BBF7D0"
] as const;

export function tintForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TINTS[hash % AVATAR_TINTS.length];
}

export function Avatar({
  name,
  photoUri,
  size = 48,
  blocked = false
}: {
  name: string;
  photoUri?: string;
  size?: number;
  blocked?: boolean;
}) {
  const t = useAppTheme();
  const borderStyle = {
    borderWidth: t.isHighContrast ? 2 : 1.5,
    borderColor: blocked ? t.stopBg : t.isHighContrast ? t.borderStrong : t.surface
  };

  if (photoUri && !blocked) {
    return (
      <Image
        source={{ uri: photoUri }}
        accessibilityIgnoresInvertColors
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          ...borderStyle
        }}
      />
    );
  }

  const fg = blocked ? t.inkMuted : "#18181B";
  const bg = blocked ? t.surfaceMuted : tintForName(name);
  const iconSize = Math.round(size * 0.68);

  return (
    <View
      accessible={false}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        ...borderStyle
      }}
    >
      <Svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 24 24"
        fill="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Circle cx="12" cy="8.2" r="4.1" fill={fg} />
        <Path d="M4.2 20.6c0-4.2 3.5-7.1 7.8-7.1s7.8 2.9 7.8 7.1" fill={fg} />
      </Svg>
    </View>
  );
}

/** Overlapping avatar cluster — visually distinct from individual people (C3). */
export function GroupAvatar({
  members,
  size = 38
}: {
  members: Array<{ name: string; photoUri?: string }>;
  size?: number;
}) {
  const t = useAppTheme();
  const shown = members.slice(0, 3);
  if (shown.length === 0) {
    return (
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: 16,
          backgroundColor: t.accentSoft,
          borderWidth: t.isHighContrast ? 2 : 1,
          borderColor: t.isHighContrast ? t.borderStrong : t.border,
          alignItems: "center",
          justifyContent: "center"
        }}
      >
        <AppIcon name="group" size={24} color={t.ink} />
      </View>
    );
  }
  const overlap = Math.round(size * 0.42);
  const totalWidth = size + (shown.length - 1) * (size - overlap);
  return (
    <View style={{ width: Math.max(48, totalWidth), height: Math.max(48, size), justifyContent: "center" }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {shown.map((m, idx) => (
          <View key={`${m.name}-${idx}`} style={{ marginLeft: idx === 0 ? 0 : -overlap }}>
            <Avatar name={m.name} photoUri={m.photoUri} size={size} />
          </View>
        ))}
      </View>
    </View>
  );
}
