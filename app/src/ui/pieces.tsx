import React, { useId } from "react";
import { View } from "react-native";
import Svg, { Circle, ClipPath, Defs, G, Path, Polygon, Rect } from "react-native-svg";
import { COLOR_BY_ID, SHAPE_BY_ID, type ColorId, type ColorShapeValue, type ShapeId } from "../design/palette";
import { CREAM, useAppTheme } from "../design/theme";
import { T } from "./type";

/**
 * The code alphabet. Big flat die-cut shapes that lie straight on the board, never inside a box.
 * Each ink is printed in two passes: a flat base, then a plate that carries that colour's pattern.
 */
export const INK: Record<ColorId, { base: string; over: string }> = {
  red: { base: "#F23A2B", over: "#FFB3A1" },
  blue: { base: "#2B86F0", over: "#2B86F0" },
  yellow: { base: "#FFCB08", over: "#5A0F3A" },
  green: { base: "#17A858", over: "#A9F0B4" },
  orange: { base: "#FF7A00", over: "#8A2E00" },
  black: { base: "#120109", over: CREAM }
};

const SHAPES: ShapeId[] = ["circle", "square", "triangle", "star", "heart", "diamond"];

const poly = (n: number[][]) => n.map((p) => p.map((v) => v.toFixed(2)).join(",")).join(" ");
const starPts = Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5;
  const q = i % 2 ? 25.5 : 50;
  return [50 + q * Math.cos(a), 54 + q * Math.sin(a)];
});
const HEART = "M50 95 C22 74 3 56 3 33 C3 17 15 6 29 6 C39 6 46 11 50 19 C54 11 61 6 71 6 C85 6 97 17 97 33 C97 56 78 74 50 95 Z";

export function Cut({
  shape,
  ...paint
}: {
  shape: ShapeId;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
}) {
  switch (shape) {
    case "circle":
      return <Circle cx="50" cy="50" r="48" {...paint} />;
    case "square":
      return <Rect x="6" y="6" width="88" height="88" rx="2.5" {...paint} />;
    case "triangle":
      return <Path d="M47.8 6.5 Q50 3 52.2 6.5 L98.4 90 Q100 94 96 94 L4 94 Q0 94 1.6 90 Z" {...paint} />;
    case "star":
      return <Polygon points={poly(starPts)} {...paint} />;
    case "heart":
      return <Path d={HEART} {...paint} />;
    case "diamond":
      return <Path d="M50 1 L93 50 L50 99 L7 50 Z" {...paint} />;
  }
}

/* Yellow is punched through to the table. Holes only go where a whole hole fits, so no outline is ever bitten. */
const HOLE = 5.4;
function clearance(shape: ShapeId, x: number, y: number): number {
  if (shape === "circle") return 48 - Math.hypot(x - 50, y - 50);
  const outline: Record<Exclude<ShapeId, "circle">, number[][]> = {
    square: [[6, 6], [94, 6], [94, 94], [6, 94]],
    triangle: [[50, 3], [99, 94], [1, 94]],
    star: starPts,
    heart: [[50, 95], [22, 73], [6, 48], [4, 28], [14, 11], [29, 6], [43, 11], [50, 19], [57, 11], [71, 6], [86, 11], [96, 28], [94, 48], [78, 73]],
    diamond: [[50, 1], [93, 50], [50, 99], [7, 50]]
  };
  const o = outline[shape];
  let inside = false;
  let d = Infinity;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [ax, ay] = o[i];
    const [bx, by] = o[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    const k = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    d = Math.min(d, Math.hypot(x - ax - k * (bx - ax), y - ay - k * (by - ay)));
  }
  return inside ? d : -d;
}
function lattice(stepX: number, stepY: number, y0: number): number[][] {
  const out: number[][] = [];
  for (let row = 0, y = y0; y < 104; row++, y += stepY)
    for (let x = 50 - stepX * 3 + (row % 2 ? stepX / 2 : 0); x < 104; x += stepX) out.push([x, y]);
  return out;
}
const SHEET_HOLES = lattice(22, 17, 8);
const HOLES = Object.fromEntries(
  SHAPES.map((s) => {
    if (s === "star") {
      // Two rings that follow the arms. A square grid of holes here reads as a face.
      const ring = (r: number, from: number) =>
        [0, 1, 2, 3, 4].map((k) => {
          const a = ((from + 72 * k) * Math.PI) / 180;
          return [50 + r * Math.cos(a), 54 + r * Math.sin(a)];
        });
      return [s, [...ring(32, -90), ...ring(13.5, 90)]];
    }
    const grid =
      s === "triangle" ? lattice(21, 17.5, 30) : s === "heart" ? lattice(21, 17, 22) : s === "diamond" ? lattice(21, 17, 16) : lattice(22, 17, 16);
    return [s, grid.filter(([x, y]) => clearance(s, x, y) > HOLE + 2.2)];
  })
) as Record<ShapeId, number[][]>;

function Plate({ color, shape, ground }: { color: ColorId; shape?: ShapeId; ground: string }) {
  const c = INK[color].over;
  switch (color) {
    case "red":
      return (
        <>
          {[-60, -34, -8, 18, 44, 70, 96, 122].map((x) => (
            <Polygon key={x} points={`${x},104 ${x + 11},104 ${x + 71},-4 ${x + 60},-4`} fill={c} />
          ))}
        </>
      );
    case "green":
      return (
        <>
          {[10, 28, 46, 64, 82].map((y) => (
            <Rect key={y} x="-60" y={y} width="260" height="7.5" fill={c} />
          ))}
        </>
      );
    case "yellow":
      return (
        <>
          {(shape ? HOLES[shape] : SHEET_HOLES).map(([x, y]) => (
            <Circle key={`${x}-${y}`} cx={x} cy={y} r={HOLE} fill={ground} />
          ))}
        </>
      );
    case "orange":
      return (
        <G stroke={c} strokeWidth="3.6">
          {[-94, -62, -30, 2, 34, 66, 98].map((x) => (
            <React.Fragment key={x}>
              <Path d={`M${x - 4} -4 L${x + 104} 104`} />
              <Path d={`M${x - 4} 104 L${x + 104} -4`} />
            </React.Fragment>
          ))}
        </G>
      );
    case "black":
      return (
        <G stroke={c} strokeWidth="4.5" fill="none">
          {[18, 40, 62, 84].map((y) => (
            <Path key={y} d={`M-14 ${y} q8 -10 16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0`} />
          ))}
        </G>
      );
    default:
      return null; // blue is the plain one
  }
}

export function sayColor(c: ColorId): string {
  return COLOR_BY_ID[c].label;
}
export function sayPiece(p: { color?: ColorId; shape?: ShapeId }): string {
  if (p.color && p.shape) return `${COLOR_BY_ID[p.color].label} ${SHAPE_BY_ID[p.shape].label.toLowerCase()}`;
  if (p.color) return COLOR_BY_ID[p.color].label;
  return p.shape ? SHAPE_BY_ID[p.shape].label : "";
}

/** One piece. No colour means a plain cream piece; no shape means a colour chip. */
export function Piece({ color, shape, size }: { color?: ColorId; shape?: ShapeId; size: number }) {
  const t = useAppTheme();
  const id = `pc${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  // Black, and every colour in high contrast, gets a cut edge so it never sinks into the ground.
  const edge = color === "black" || t.isHighContrast ? { stroke: t.ink, strokeWidth: 4 } : {};
  const label = sayPiece({ color, shape });
  const outline = shape ? <Cut shape={shape} /> : <Rect x="3" y="14" width="94" height="72" rx="2.5" />;
  if (!color) {
    return (
      <Svg width={size} height={size} viewBox="-2 -2 104 104" accessibilityLabel={label}>
        <Cut shape={shape ?? "square"} fill={t.ink} />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="-2 -2 104 104" accessibilityLabel={label}>
      <Defs>
        <ClipPath id={id}>{outline}</ClipPath>
      </Defs>
      {React.cloneElement(outline, { fill: INK[color].base } as never)}
      <G clipPath={`url(#${id})`}>
        <Plate color={color} shape={shape ?? undefined} ground={t.bg} />
      </G>
      {"stroke" in edge ? React.cloneElement(outline, { fill: "none", ...edge } as never) : null}
    </Svg>
  );
}

/** A sheet of one ink that fills whatever box it is given. Used for the colour picker. */
export function InkSheet({ color, height }: { color: ColorId; height: number }) {
  const t = useAppTheme();
  return (
    <Svg width="100%" height={height} viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">
      <Rect x="-100" y="-100" width="300" height="300" fill={INK[color].base} />
      <Plate color={color} ground={t.bg} />
    </Svg>
  );
}

/** An empty place on the board: four corners and nothing in them. Once the color is picked it lies there, waiting for a shape. */
export function Place({ size, color }: { size: number; color?: ColorId }) {
  const t = useAppTheme();
  const id = `pl${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <Svg width={size} height={size} viewBox="-2 -2 104 104">
      {color ? (
        <>
          <Defs>
            <ClipPath id={id}>
              <Rect x="18" y="38" width="64" height="24" />
            </ClipPath>
          </Defs>
          <G clipPath={`url(#${id})`}>
            <Rect x="0" y="0" width="100" height="100" fill={INK[color].base} />
            <Plate color={color} ground={t.bg} />
          </G>
          {color === "black" || t.isHighContrast ? <Rect x="18" y="38" width="64" height="24" fill="none" stroke={t.ink} strokeWidth="3" /> : null}
        </>
      ) : null}
      <Path d="M6 26 V6 H26 M74 6 H94 V26 M94 74 V94 H74 M26 94 H6 V74" fill="none" stroke={t.inkSubtle} strokeWidth="6" />
    </Svg>
  );
}

/** A row of pieces with their spoken names under them. */
export function PieceRow({
  items,
  size,
  names = true,
  gap = 8
}: {
  items: Array<Partial<ColorShapeValue>>;
  size: number;
  names?: boolean;
  gap?: number;
}) {
  return (
    <View style={{ flexDirection: "row", gap, alignItems: "flex-start" }}>
      {items.map((p, i) => (
        <View key={i} style={{ width: size, alignItems: "center", gap: 4 }}>
          <Piece {...p} size={size} />
          {names ? (
            <T size="small" bold center>
              {sayPiece(p)}
            </T>
          ) : null}
        </View>
      ))}
    </View>
  );
}
