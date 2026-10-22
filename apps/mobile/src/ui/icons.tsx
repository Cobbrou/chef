import type { ReactNode } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";

export type IconName =
  | "x"
  | "plus"
  | "check"
  | "chevron-left"
  | "chevron-right"
  | "circle-alert"
  | "triangle-alert"
  | "lock"
  | "camera-off"
  | "wifi-off"
  | "hourglass"
  | "terminal"
  | "shield-check"
  | "server"
  | "keyboard"
  | "clipboard-paste"
  | "flashlight"
  | "refresh-cw"
  | "scan-qr-code";

type Pen = { readonly unit: number; readonly stroke: number; readonly color: string };

type Segment = readonly [x1: number, y1: number, x2: number, y2: number];

function lines(pen: Pen, segments: ReadonlyArray<Segment>): ReactNode {
  return segments.map(([x1, y1, x2, y2]) => {
    const length = Math.hypot(x2 - x1, y2 - y1) * pen.unit + pen.stroke;
    const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;

    return (
      <View
        key={`l${x1},${y1},${x2},${y2}`}
        style={{
          position: "absolute",
          left: ((x1 + x2) / 2) * pen.unit - length / 2,
          top: ((y1 + y2) / 2) * pen.unit - pen.stroke / 2,
          width: length,
          height: pen.stroke,
          borderRadius: pen.stroke / 2,
          backgroundColor: pen.color,
          transform: [{ rotate: `${angle}deg` }],
        }}
      />
    );
  });
}

function rect(
  pen: Pen,
  [x, y, width, height]: readonly [number, number, number, number],
  radius: number,
  extra?: ViewStyle,
): ReactNode {
  return (
    <View
      key={`r${x},${y},${width},${height}`}
      style={[
        {
          position: "absolute",
          left: x * pen.unit - pen.stroke / 2,
          top: y * pen.unit - pen.stroke / 2,
          width: width * pen.unit + pen.stroke,
          height: height * pen.unit + pen.stroke,
          borderRadius: radius * pen.unit,
          borderWidth: pen.stroke,
          borderColor: pen.color,
        },
        extra,
      ]}
    />
  );
}

function arc(
  pen: Pen,
  [cx, cy, r]: readonly [number, number, number],
  sides: ReadonlyArray<"top" | "right" | "bottom" | "left"> = ["top", "right", "bottom", "left"],
  rotate = 0,
): ReactNode {
  const size = r * 2 * pen.unit + pen.stroke;
  const hidden = "transparent";

  return (
    <View
      key={`a${cx},${cy},${r},${sides.join()}`}
      style={{
        position: "absolute",
        left: cx * pen.unit - size / 2,
        top: cy * pen.unit - size / 2,
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: pen.stroke,
        borderTopColor: sides.includes("top") ? pen.color : hidden,
        borderRightColor: sides.includes("right") ? pen.color : hidden,
        borderBottomColor: sides.includes("bottom") ? pen.color : hidden,
        borderLeftColor: sides.includes("left") ? pen.color : hidden,
        transform: [{ rotate: `${rotate}deg` }],
      }}
    />
  );
}

function dot(pen: Pen, [cx, cy]: readonly [number, number]): ReactNode {
  const size = pen.stroke * 1.2;

  return (
    <View
      key={`d${cx},${cy}`}
      style={{
        position: "absolute",
        left: cx * pen.unit - size / 2,
        top: cy * pen.unit - size / 2,
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: pen.color,
      }}
    />
  );
}

const shapes: Record<IconName, (pen: Pen) => ReactNode> = {
  x: (pen) =>
    lines(pen, [
      [18, 6, 6, 18],
      [6, 6, 18, 18],
    ]),
  plus: (pen) =>
    lines(pen, [
      [12, 5, 12, 19],
      [5, 12, 19, 12],
    ]),
  check: (pen) =>
    lines(pen, [
      [20, 6, 9, 17],
      [9, 17, 4, 12],
    ]),
  "chevron-left": (pen) =>
    lines(pen, [
      [15, 18, 9, 12],
      [9, 12, 15, 6],
    ]),
  "chevron-right": (pen) =>
    lines(pen, [
      [9, 18, 15, 12],
      [15, 12, 9, 6],
    ]),
  "circle-alert": (pen) => [
    arc(pen, [12, 12, 10]),
    lines(pen, [[12, 8, 12, 12]]),
    dot(pen, [12, 16]),
  ],
  "triangle-alert": (pen) => [
    lines(pen, [
      [12, 3.5, 2.5, 20],
      [2.5, 20, 21.5, 20],
      [21.5, 20, 12, 3.5],
      [12, 9.5, 12, 13],
    ]),
    dot(pen, [12, 16.5]),
  ],
  lock: (pen) => [
    rect(pen, [3, 11, 18, 11], 2),
    arc(pen, [12, 7, 5], ["top", "right"], -45),
    lines(pen, [
      [7, 7, 7, 11],
      [17, 7, 17, 11],
    ]),
  ],
  "camera-off": (pen) => [
    rect(pen, [2, 7, 20, 13], 2.5),
    lines(pen, [
      [8, 7, 9.5, 4],
      [9.5, 4, 14.5, 4],
      [14.5, 4, 16, 7],
      [2, 2, 22, 22],
    ]),
    arc(pen, [12, 13.5, 3]),
  ],
  "wifi-off": (pen) => [
    dot(pen, [12, 20]),
    arc(pen, [12, 20, 4], ["top"]),
    arc(pen, [12, 20, 8.5], ["top"]),
    arc(pen, [12, 20, 13], ["top"]),
    lines(pen, [[2, 2, 22, 22]]),
  ],
  hourglass: (pen) =>
    lines(pen, [
      [5, 2, 19, 2],
      [5, 22, 19, 22],
      [7, 2, 7, 6],
      [17, 2, 17, 6],
      [7, 6, 12, 12],
      [17, 6, 12, 12],
      [12, 12, 7, 18],
      [12, 12, 17, 18],
      [7, 18, 7, 22],
      [17, 18, 17, 22],
    ]),
  terminal: (pen) =>
    lines(pen, [
      [4, 17, 10, 11],
      [10, 11, 4, 5],
      [12, 19, 20, 19],
    ]),
  "shield-check": (pen) => [
    rect(pen, [4, 3, 16, 18], 3, {
      borderBottomLeftRadius: 9 * pen.unit,
      borderBottomRightRadius: 9 * pen.unit,
    }),
    lines(pen, [
      [9, 12, 11, 14],
      [11, 14, 15, 10],
    ]),
  ],
  server: (pen) => [
    rect(pen, [2, 2, 20, 8], 2),
    rect(pen, [2, 14, 20, 8], 2),
    dot(pen, [6, 6]),
    dot(pen, [6, 18]),
  ],
  keyboard: (pen) => [
    rect(pen, [2, 5, 20, 14], 2),
    dot(pen, [6, 9]),
    dot(pen, [10, 9]),
    dot(pen, [14, 9]),
    dot(pen, [18, 9]),
    dot(pen, [8, 12.5]),
    dot(pen, [12, 12.5]),
    dot(pen, [16, 12.5]),
    lines(pen, [[7.5, 15.5, 16.5, 15.5]]),
  ],
  "clipboard-paste": (pen) => [
    rect(pen, [4, 4, 13, 18], 2),
    rect(pen, [7.5, 2, 6, 4], 1),
    lines(pen, [
      [11, 14, 21, 14],
      [21, 14, 18, 11],
      [21, 14, 18, 17],
    ]),
  ],
  flashlight: (pen) => [
    rect(pen, [6, 2, 12, 4], 1),
    lines(pen, [
      [6, 6, 8, 10],
      [18, 6, 16, 10],
      [8, 10, 8, 22],
      [16, 10, 16, 22],
      [8, 22, 16, 22],
      [12, 13, 12, 15],
    ]),
  ],
  "refresh-cw": (pen) => [
    arc(pen, [12, 12, 9], ["right", "bottom", "left"], 45),
    lines(pen, [
      [12, 3, 18.5, 5.5],
      [18.5, 5.5, 21, 8],
      [21, 3, 21, 8],
      [21, 8, 16, 8],
    ]),
  ],
  "scan-qr-code": (pen) => [
    lines(pen, [
      [3, 7, 3, 3],
      [3, 3, 7, 3],
      [17, 3, 21, 3],
      [21, 3, 21, 7],
      [21, 17, 21, 21],
      [21, 21, 17, 21],
      [7, 21, 3, 21],
      [3, 21, 3, 17],
    ]),
    rect(pen, [8, 8, 8, 8], 1),
  ],
};

export function Icon({
  name,
  size = 20,
  color,
  strokeWidth = 2,
}: {
  readonly name: IconName;
  readonly size?: number;
  readonly color: string;
  readonly strokeWidth?: number;
}) {
  const unit = size / 24;

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[styles.box, { width: size, height: size }]}
    >
      {shapes[name]({ unit, stroke: Math.max(1, strokeWidth * unit), color })}
    </View>
  );
}

const styles = StyleSheet.create({ box: { position: "relative" } });
