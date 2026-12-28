import { useEffect, useRef } from "react";
import { Platform } from "react-native";

let nextInstanceId = 1;
let activeSwitcherLocks = 0;

/**
 * Cross-platform wrapper around `expo-screen-capture`.
 * Uses a unique per-instance tag so overlapping transitions never drop FLAG_SECURE / screenshot protection,
 * and reference-counts iOS App Switcher blur (`enableAppSwitcherProtectionAsync`) when available.
 */
export function usePreventScreenCapture(active: boolean): void {
  const idRef = useRef<string | null>(null);
  if (!idRef.current) {
    idRef.current = `familyotp-secret-${nextInstanceId++}`;
  }

  useEffect(() => {
    if (!active || Platform.OS === "web") return;
    let cancelled = false;
    const key = idRef.current!;
    let switcherAcquired = false;

    void (async () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const ScreenCapture = require("expo-screen-capture");
        if (!cancelled && typeof ScreenCapture?.preventScreenCaptureAsync === "function") {
          await ScreenCapture.preventScreenCaptureAsync(key);
        }
        if (
          !cancelled &&
          Platform.OS === "ios" &&
          typeof ScreenCapture?.enableAppSwitcherProtectionAsync === "function"
        ) {
          activeSwitcherLocks += 1;
          switcherAcquired = true;
          if (activeSwitcherLocks === 1) {
            await ScreenCapture.enableAppSwitcherProtectionAsync();
          }
        }
      } catch {
        // Safe no-op in non-native/test environments
      }
    })();

    return () => {
      cancelled = true;
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const ScreenCapture = require("expo-screen-capture");
        if (typeof ScreenCapture?.allowScreenCaptureAsync === "function") {
          void ScreenCapture.allowScreenCaptureAsync(key);
        }
        if (
          switcherAcquired &&
          Platform.OS === "ios" &&
          typeof ScreenCapture?.disableAppSwitcherProtectionAsync === "function"
        ) {
          activeSwitcherLocks = Math.max(0, activeSwitcherLocks - 1);
          if (activeSwitcherLocks === 0) {
            void ScreenCapture.disableAppSwitcherProtectionAsync();
          }
        }
      } catch {
        // Safe no-op
      }
    };
  }, [active]);
}
