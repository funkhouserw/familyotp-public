/**
 * Family OTP — Accessible Code Palette & Preset Registry (v1 draft)
 *
 * Single swap point for Stage 2 real-kid color-naming tests.
 * Every color carries:
 *   - An everyday kid-first spoken name (Red, Blue, Yellow, Green, Orange, Black)
 *   - CVD-tuned hex + luminance separation
 *   - A distinct fill pattern (so color-blind pre-readers don't rely on hue alone)
 */

export type ColorId = "red" | "blue" | "yellow" | "green" | "orange" | "black";
export type ShapeId = "circle" | "square" | "triangle" | "star" | "heart" | "diamond";
export type FillPatternId = "stripes-diag" | "solid" | "dots" | "bars-horiz" | "crosshatch" | "ring-bold";

export interface OtpColorDef {
  id: ColorId;
  label: string;
  hex: string;
  patternColor: string;
  strokeHex: string;
  pattern: FillPatternId;
  patternLabel: string;
  kidSet: boolean;
}

export interface OtpShapeDef {
  id: ShapeId;
  label: string;
  kidSet: boolean;
}

export const OTP_COLORS: readonly OtpColorDef[] = [
  {
    id: "red",
    label: "Red",
    hex: "#C82828",
    patternColor: "#FDE8E8",
    strokeHex: "#7F1D1D",
    pattern: "stripes-diag",
    patternLabel: "diagonal stripes",
    kidSet: true
  },
  {
    id: "blue",
    label: "Blue",
    hex: "#006BB8",
    patternColor: "#E0F2FE",
    strokeHex: "#0C4A6E",
    pattern: "solid",
    patternLabel: "solid fill",
    kidSet: true
  },
  {
    id: "yellow",
    label: "Yellow",
    hex: "#F2C900",
    patternColor: "#78350F",
    strokeHex: "#78350F",
    pattern: "dots",
    patternLabel: "dotted fill",
    kidSet: true
  },
  {
    id: "green",
    label: "Green",
    hex: "#008C68",
    patternColor: "#D1FAE5",
    strokeHex: "#064E3B",
    pattern: "bars-horiz",
    patternLabel: "horizontal bars",
    kidSet: true
  },
  {
    id: "orange",
    label: "Orange",
    hex: "#E66C00",
    patternColor: "#FFF7ED",
    strokeHex: "#7C2D12",
    pattern: "crosshatch",
    patternLabel: "cross-hatch",
    kidSet: false
  },
  {
    id: "black",
    label: "Black",
    hex: "#181E29",
    patternColor: "#E2E8F0",
    strokeHex: "#000000",
    pattern: "ring-bold",
    patternLabel: "double wave",
    kidSet: false
  }
] as const;

export const OTP_SHAPES: readonly OtpShapeDef[] = [
  { id: "circle", label: "Circle", kidSet: true },
  { id: "square", label: "Square", kidSet: true },
  { id: "triangle", label: "Triangle", kidSet: true },
  { id: "star", label: "Star", kidSet: true },
  { id: "heart", label: "Heart", kidSet: false },
  { id: "diamond", label: "Diamond", kidSet: false }
] as const;

export const KID_COLORS = OTP_COLORS.filter((c) => c.kidSet);
export const KID_SHAPES = OTP_SHAPES.filter((s) => s.kidSet);

export const COLOR_BY_ID: Record<ColorId, OtpColorDef> = Object.fromEntries(
  OTP_COLORS.map((c) => [c.id, c])
) as Record<ColorId, OtpColorDef>;

export const SHAPE_BY_ID: Record<ShapeId, OtpShapeDef> = Object.fromEntries(
  OTP_SHAPES.map((s) => [s.id, s])
) as Record<ShapeId, OtpShapeDef>;

export type PresetId =
  | "cs_kid_3@v1"
  | "cs_std_3@v1"
  | "c_only_5@v1"
  | "s_only_5@v1"
  | "n_4@v1"
  | "n_6@v1"
  | "w_2@v1"
  | "w_3@v1"
  | "async_n6@v1"
  | "async_n8@v1";

export interface PresetMeta {
  id: PresetId;
  name: string;
  shortLabel: string;
  length: number;
  exactOdds: string;
  perCheckOdds: string;
  description: string;
}

export const PRESETS: Record<PresetId, PresetMeta> = {
  "cs_kid_3@v1": {
    id: "cs_kid_3@v1",
    name: "Colors & Shapes (Simple)",
    shortLabel: "3 Simple Color+Shape",
    length: 3,
    exactOdds: "1 in 4,096",
    perCheckOdds: "~1 in 1,024 per call",
    description: "4 everyday colors × 4 shapes, always color + shape together."
  },
  "cs_std_3@v1": {
    id: "cs_std_3@v1",
    name: "Colors & Shapes (Standard)",
    shortLabel: "3 Color+Shape",
    length: 3,
    exactOdds: "1 in 46,656",
    perCheckOdds: "~1 in 11,664 per call",
    description: "6 colors × 6 shapes with distinct fill patterns and labels."
  },
  "c_only_5@v1": {
    id: "c_only_5@v1",
    name: "Colors Only",
    shortLabel: "5 Colors",
    length: 5,
    exactOdds: "1 in 7,776",
    perCheckOdds: "~1 in 1,944 per call",
    description: "5 patterned colors with speakable names."
  },
  "s_only_5@v1": {
    id: "s_only_5@v1",
    name: "Shapes Only",
    shortLabel: "5 Shapes",
    length: 5,
    exactOdds: "1 in 7,776",
    perCheckOdds: "~1 in 1,944 per call",
    description: "No colors needed — high-contrast monochrome shapes."
  },
  "n_4@v1": {
    id: "n_4@v1",
    name: "Numbers (4 digits)",
    shortLabel: "4 Digits",
    length: 4,
    exactOdds: "1 in 10,000",
    perCheckOdds: "~1 in 2,500 per call",
    description: "Familiar short PIN feel, grouped in pairs."
  },
  "n_6@v1": {
    id: "n_6@v1",
    name: "Numbers (6 digits)",
    shortLabel: "6 Digits",
    length: 6,
    exactOdds: "1 in 1,000,000",
    perCheckOdds: "~1 in 250,000 per call",
    description: "Classic authenticator length, grouped 3 + 3."
  },
  "w_2@v1": {
    id: "w_2@v1",
    name: "Words (Simple)",
    shortLabel: "2 Words",
    length: 2,
    exactOdds: "1 in 1,048,576",
    perCheckOdds: "~1 in 262,144 per call",
    description: "2 easy-to-say words from a 1,024-word list."
  },
  "w_3@v1": {
    id: "w_3@v1",
    name: "Words (Standard)",
    shortLabel: "3 Words",
    length: 3,
    exactOdds: "1 in 1.07 billion",
    perCheckOdds: "~1 in 268 million per call",
    description: "3 distinct spoken words for maximum call security."
  },
  "async_n6@v1": {
    id: "async_n6@v1",
    name: "Message Stamp (6 digits)",
    shortLabel: "6-Digit Stamp",
    length: 6,
    exactOdds: "1 in 1,000,000",
    perCheckOdds: "1 in 333,333 (±1 min)",
    description: "Separate numbers-only stamp for emails & texts."
  },
  "async_n8@v1": {
    id: "async_n8@v1",
    name: "Message Stamp (8 digits)",
    shortLabel: "8-Digit Stamp",
    length: 8,
    exactOdds: "1 in 100,000,000",
    perCheckOdds: "1 in 33.3 million (±1 min)",
    description: "Extra-long numbers-only stamp for emails & texts."
  }
};

export interface ColorShapeValue {
  color: ColorId;
  shape: ShapeId;
}

export const SAMPLE_WORDLIST = [
  "acorn", "anchor", "apple", "apron", "baker", "bamboo", "beacon", "berry",
  "bridge", "bucket", "button", "cabin", "cactus", "camera", "candle", "canyon",
  "carpet", "carrot", "castle", "cedar", "cherry", "cloud", "clover", "compass",
  "copper", "coral", "cotton", "cradle", "crayon", "daisy", "desert", "dolphin",
  "dragon", "feather", "fiddle", "forest", "fountain", "garden", "ginger", "glacier",
  "hammer", "harbor", "helmet", "honey", "island", "jacket", "jungle", "kettle",
  "ladder", "lantern", "lemon", "lizard", "magnet", "maple", "marble", "meadow",
  "melon", "mirror", "muffin", "nectar", "noodle", "orange", "orchid", "paddle",
  "panda", "pebble", "pencil", "pepper", "picnic", "pillow", "planet", "pocket",
  "puzzle", "rabbit", "racket", "ribbon", "river", "rocket", "saddle", "sandal",
  "shadow", "silver", "soccer", "sparrow", "sponge", "sprout", "squirrel", "staple",
  "sunset", "teapot", "thistle", "ticket", "timber", "toaster", "tomato", "turtle",
  "umbrella", "valley", "velvet", "violin", "walnut", "window", "winter", "wizard"
] as const;
