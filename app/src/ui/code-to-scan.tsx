import makeCode from "qrcode-generator";
import { useMemo } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";

/** The light edge that cameras need around a code, in squares. */
const edge = 4;

/** The dark squares of a code as one shape, and how many squares wide it is with its light edge. */
export function codeFor(text: string) {
  const code = makeCode(0, "M");
  code.addData(text);
  code.make();
  const count = code.getModuleCount();
  const all = Array.from({ length: count }, (_, index) => index);
  return {
    whole: count + 2 * edge,
    path: all
      .flatMap((row) =>
        all
          .filter((column) => code.isDark(row, column))
          .map((column) => `M${column + edge} ${row + edge}h1v1h-1z`),
      )
      .join(""),
  };
}

/** An account code as a QR code for another phone's camera. Black on white in dark mode too, or some can't read it. */
export function CodeToScan({ text, label, size }: { text: string; label: string; size: number }) {
  const { path, whole } = useMemo(() => codeFor(text), [text]);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ borderRadius: 16, overflow: "hidden", backgroundColor: "#FFFFFF" }}
    >
      <Svg width={size} height={size} viewBox={`0 0 ${whole} ${whole}`}>
        <Path d={path} fill="#000000" />
      </Svg>
    </View>
  );
}
