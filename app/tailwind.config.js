/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: [
    "./App.{js,jsx,ts,tsx}",
    "./src/**/*.{js,jsx,ts,tsx}",
    "./.storybook/**/*.{js,jsx,ts,tsx}",
    "./.rnstorybook/**/*.{js,jsx,ts,tsx}"
  ],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        // Semantic tokens driven by CSS variables (see src/design/theme.tsx)
        canvas: "rgb(var(--fotp-canvas) / <alpha-value>)",
        surface: "rgb(var(--fotp-surface) / <alpha-value>)",
        "surface-muted": "rgb(var(--fotp-surface-muted) / <alpha-value>)",
        "surface-subtle": "rgb(var(--fotp-surface-subtle) / <alpha-value>)",
        hairline: "rgb(var(--fotp-hairline) / <alpha-value>)",
        "hairline-strong": "rgb(var(--fotp-hairline-strong) / <alpha-value>)",
        ink: "rgb(var(--fotp-ink) / <alpha-value>)",
        "ink-muted": "rgb(var(--fotp-ink-muted) / <alpha-value>)",
        "ink-subtle": "rgb(var(--fotp-ink-subtle) / <alpha-value>)",
        accent: "rgb(var(--fotp-accent) / <alpha-value>)",
        "accent-soft": "rgb(var(--fotp-accent-soft) / <alpha-value>)",
        "accent-ink": "rgb(var(--fotp-accent-ink) / <alpha-value>)",
        safe: "rgb(var(--fotp-safe) / <alpha-value>)",
        "safe-soft": "rgb(var(--fotp-safe-soft) / <alpha-value>)",
        caution: "rgb(var(--fotp-caution) / <alpha-value>)",
        "caution-soft": "rgb(var(--fotp-caution-soft) / <alpha-value>)",
        danger: "rgb(var(--fotp-danger) / <alpha-value>)",
        "danger-soft": "rgb(var(--fotp-danger-soft) / <alpha-value>)",

        plum: "#2B0319",
        cream: "#FFE9D8",
        pink: "#FF9DB5",
        tangerine: "#FF8A3D"
      },
      fontFamily: {
        body: ["Gabarito-Medium"],
        display: ["Gabarito-ExtraBold"]
      }
    }
  },
  plugins: []
};
