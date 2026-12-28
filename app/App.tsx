import React, { useCallback, useMemo, useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Platform, useColorScheme } from "react-native";
import {
  ThemeProvider,
  useResolvedAppTheme,
  type AppearanceSetting
} from "./src/design/theme";
import { FamilyOtpV2App } from "./src/v2/FamilyOtpV2App";
import { ExpoVaultAdapter, MemoryVaultAdapter } from "./src/storage/vault";
import { setRandomBytesProvider } from "./src/core/encoding";

// On native iOS/Android, inject expo-crypto CSPRNG instead of assuming globalThis.crypto.
if (Platform.OS !== "web") {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const ExpoCrypto = require("expo-crypto");
  setRandomBytesProvider((length: number) => ExpoCrypto.getRandomBytes(length));
}

function RootFamilyOtpApp() {
  const vault = useMemo(
    () => (Platform.OS === "web" ? new MemoryVaultAdapter() : new ExpoVaultAdapter()),
    []
  );
  const systemScheme = useColorScheme();
  const [appearance, setAppearance] = useState<AppearanceSetting>("system");
  const resolvedTheme = useResolvedAppTheme(appearance);
  const tone = resolvedTheme === "high-contrast" && systemScheme === "dark" ? "board" : "sheet";

  const handleAppearanceChange = useCallback((pref: AppearanceSetting) => {
    setAppearance(pref);
  }, []);

  return (
    <SafeAreaProvider>
      <ThemeProvider theme={resolvedTheme} cvd="normal" tone={tone}>
        <FamilyOtpV2App vault={vault} onAppearanceChange={handleAppearanceChange} />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

let Root = RootFamilyOtpApp;
if (process.env.EXPO_PUBLIC_STORYBOOK_ENABLED === "true") {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  Root = require("./.rnstorybook").default;
}

export default function App() {
  return <Root />;
}
