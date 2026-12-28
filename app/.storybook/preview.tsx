import "../global.css";
import React from "react";
import type { Preview, Decorator } from "@storybook/react-vite";
import {
  ThemeProvider,
  type AppTheme,
  type CvdMode
} from "../src/design/theme";

const CVD_FILTERS: Record<CvdMode, string> = {
  normal: "none",
  protanopia: "url(#cvd-protanopia)",
  deuteranopia: "url(#cvd-deuteranopia)",
  tritanopia: "url(#cvd-tritanopia)",
  grayscale: "grayscale(100%)"
};

const CvdSvgDefs = () => (
  <svg
    aria-hidden="true"
    style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}
  >
    <defs>
      <filter id="cvd-protanopia">
        <feColorMatrix
          type="matrix"
          values="0.567 0.433 0 0 0  0.558 0.442 0 0 0  0 0.242 0.758 0 0  0 0 0 1 0"
        />
      </filter>
      <filter id="cvd-deuteranopia">
        <feColorMatrix
          type="matrix"
          values="0.625 0.375 0 0 0  0.7 0.3 0 0 0  0 0.3 0.7 0 0  0 0 0 1 0"
        />
      </filter>
      <filter id="cvd-tritanopia">
        <feColorMatrix
          type="matrix"
          values="0.95 0.05 0 0 0  0 0.433 0.567 0 0  0 0.475 0.525 0 0  0 0 0 1 0"
        />
      </filter>
    </defs>
  </svg>
);

const withFamilyOtpFrame: Decorator = (Story, context) => {
  const theme = (context.globals.theme ?? "light") as AppTheme;
  const cvd = (context.globals.cvd ?? "normal") as CvdMode;
  // Stories showing several phones, or loose parts, ask for the whole canvas themselves.
  const wide = context.parameters.canvas === "wide" || context.globals.frame === "canvas";

  return (
    <ThemeProvider theme={theme} cvd={cvd}>
      <CvdSvgDefs />
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          justifyContent: "center",
          alignItems: wide ? "stretch" : "flex-start",
          backgroundColor: "#8F8A8D",
          filter: CVD_FILTERS[cvd]
        }}
      >
        {wide ? (
          <div style={{ flex: 1, minWidth: 0 }}>
            <Story />
          </div>
        ) : (
          <div style={{ width: 390, maxWidth: "100%", height: window.innerWidth <= 430 ? "100vh" : 844, overflow: "hidden", display: "flex", flexDirection: "column" }}>
            <Story />
          </div>
        )}
      </div>
    </ThemeProvider>
  );
};

const preview: Preview = {
  decorators: [withFamilyOtpFrame],
  globalTypes: {
    theme: {
      description: "Appearance theme",
      toolbar: {
        title: "Theme",
        icon: "contrast",
        items: [
          { value: "light", title: "Light" },
          { value: "dark", title: "Dark" },
          { value: "high-contrast", title: "High Contrast" }
        ],
        dynamicTitle: true
      }
    },
    cvd: {
      description: "Color vision deficiency simulation",
      toolbar: {
        title: "Vision",
        icon: "eye",
        items: [
          { value: "normal", title: "Normal Vision" },
          { value: "protanopia", title: "Protanopia" },
          { value: "deuteranopia", title: "Deuteranopia" },
          { value: "tritanopia", title: "Tritanopia" },
          { value: "grayscale", title: "Grayscale" }
        ],
        dynamicTitle: true
      }
    },
    frame: {
      description: "One phone, or the whole canvas",
      toolbar: {
        title: "Frame",
        icon: "mobile",
        items: [
          { value: "phone", title: "Phone (390 x 844)" },
          { value: "canvas", title: "Full Canvas" }
        ],
        dynamicTitle: true
      }
    }
  },
  initialGlobals: {
    theme: "light",
    cvd: "normal",
    frame: "phone"
  },
  parameters: {
    layout: "fullscreen",
    options: {
      storySort: {
        order: [
          "Start here",
          "The app",
          "Home",
          "Checking someone",
          "Setting up",
          "Pairing and moving",
          "Messages and backup",
          "Settings",
          "Kit",
          "Stress tests",
          "99 Explore"
        ]
      }
    }
  }
};

export default preview;
