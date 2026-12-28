import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  type AccessibilityRole,
  type StyleProp,
  type ViewStyle
} from "react-native";

const native = Platform.OS !== "web";

/** The app's own Reduce motion setting. The phone's setting is always honoured as well. */
export const StillContext = createContext(false);

export function useStill(): boolean {
  const asked = useContext(StillContext);
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    let on = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => on && setPhone(Boolean(v)));
    return () => {
      on = false;
    };
  }, []);
  return asked || phone;
}

/** Put down by hand: a short drop, a touch of turn, one small settle. For pieces and people only. */
export function Land({
  children,
  delay = 0,
  turn = 6,
  from = -16,
  style
}: {
  children: React.ReactNode;
  delay?: number;
  turn?: number;
  from?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const still = useStill();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (still) {
      v.setValue(1);
      return;
    }
    const a = Animated.sequence([
      Animated.delay(delay),
      Animated.spring(v, { toValue: 1, stiffness: 420, damping: 21, mass: 0.8, useNativeDriver: native })
    ]);
    a.start();
    return () => a.stop();
  }, [still, delay, v]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v.interpolate({ inputRange: [0, 0.25], outputRange: [0, 1], extrapolate: "clamp" }),
          transform: [
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) },
            { rotate: v.interpolate({ inputRange: [0, 1], outputRange: [`${turn}deg`, "0deg"] }) }
          ]
        }
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Everything you can press. Pressing pushes it down into the table. */
export function Tap({
  children,
  onPress,
  label,
  role = "button",
  selected,
  checked,
  disabled,
  hint,
  testID,
  style,
  innerStyle
}: {
  children: React.ReactNode;
  onPress?: () => void;
  label: string;
  role?: AccessibilityRole;
  selected?: boolean;
  checked?: boolean;
  disabled?: boolean;
  hint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  innerStyle?: StyleProp<ViewStyle>;
}) {
  const s = useRef(new Animated.Value(1)).current;
  const to = (n: number) =>
    Animated.timing(s, {
      toValue: n,
      duration: n < 1 ? 70 : 140,
      easing: Easing.out(Easing.quad),
      useNativeDriver: native
    }).start();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      onPressIn={() => to(0.96)}
      onPressOut={() => to(1)}
      disabled={disabled}
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ selected, checked, disabled }}
      // The web build only reads these spellings.
      aria-checked={checked}
      aria-selected={role === "tab" ? selected : undefined}
      aria-disabled={disabled || undefined}
      style={style}
    >
      <Animated.View style={[{ flexGrow: 1, transform: [{ scale: s }] }, innerStyle]}>{children}</Animated.View>
    </Pressable>
  );
}
