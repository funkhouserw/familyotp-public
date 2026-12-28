import path from "node:path";
import { fileURLToPath } from "node:url";
import type { StorybookConfig } from "@storybook/react-vite";
import { mergeConfig } from "vite";

const here = path.dirname(fileURLToPath(import.meta.url));

// react-native-svg ships two CommonJS parser files inside its ES-module build.
// The dev server serves them as-is, so convert their exports.
const svgParserExports = {
  name: "react-native-svg-parser-exports",
  enforce: "pre" as const,
  apply: "serve" as const,
  transform(code: string, id: string) {
    if (!/react-native-svg\/lib\/module\/lib\/extract\/transform(ToRn)?\.js/.test(id)) return;
    return {
      code: `const module = { exports: {} };\n${code}\nexport const parse = module.exports.parse;`,
      map: null
    };
  }
};

const config: StorybookConfig = {
  // Show the v3.1 app story in Storybook.
  stories: ["../src/stories/RealAppV2.stories.tsx"],
  addons: [],
  core: {
    disableTelemetry: true
  },
  framework: {
    name: "@storybook/react-vite",
    options: {}
  },
  async viteFinal(config) {
    return mergeConfig(config, {
      plugins: [svgParserExports],
      esbuild: {
        jsx: "automatic",
        jsxImportSource: "nativewind"
      },
      resolve: {
        alias: [
          {
            find: /^nativewind\/jsx-runtime$/,
            replacement: path.resolve(here, "./nativewind-jsx-runtime.js")
          },
          {
            find: /^nativewind\/jsx-dev-runtime$/,
            replacement: path.resolve(here, "./nativewind-jsx-dev-runtime.js")
          },
          {
            find: "react-native/Libraries/Utilities/codegenNativeComponent",
            replacement: path.resolve(here, "./codegenShim.js")
          },
          {
            find: "@react-native/assets-registry/registry",
            replacement: path.resolve(
              here,
              "../node_modules/react-native-web/dist/modules/AssetRegistry/index.js"
            )
          },
          {
            find: /^react-native$/,
            replacement: "react-native-web"
          },
          {
            find: /^(expo-camera|expo-clipboard|expo-image-picker|expo-screen-capture|expo-local-authentication|expo-haptics|expo-secure-store|expo-sqlite|expo-file-system|expo-sharing)$/,
            replacement: path.resolve(here, "./expoWebShim.js")
          }
        ],
        extensions: [".web.tsx", ".web.ts", ".web.js", ".tsx", ".ts", ".js"]
      },
      define: {
        global: "globalThis",
        __DEV__: JSON.stringify(true)
      },
      optimizeDeps: {
        include: ["react-native-web", "@noble/hashes/hmac.js", "@noble/hashes/sha2.js", "@noble/hashes/hkdf.js", "@noble/curves/ed25519.js", "qrcode"],
        exclude: [
          "nativewind",
          "react-native-css-interop",
          "react-native-safe-area-context",
          "react-native-svg",
          "expo-camera",
          "expo-clipboard",
          "expo-image-picker",
          "expo-screen-capture",
          "expo-secure-store",
          "expo-sqlite",
          "expo-local-authentication",
          "expo-modules-core",
          "expo-sharing"
        ],
        esbuildOptions: {
          resolveExtensions: [".web.tsx", ".web.ts", ".web.js", ".tsx", ".ts", ".js"]
        }
      }
    });
  }
};

export default config;
