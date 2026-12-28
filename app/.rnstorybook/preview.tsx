import React from "react";
import type { Preview } from "@storybook/react-native";
import { View } from "react-native";
import { ThemeProvider } from "../src/design/theme";

const preview: Preview = {
  decorators: [
    (Story) => (
      <ThemeProvider theme="light" cvd="normal">
        <View style={{ flex: 1, backgroundColor: "#5A0F3A" }}>
          <Story />
        </View>
      </ThemeProvider>
    )
  ]
};

export default preview;
