import makeCode from "qrcode-generator";
import { useMemo } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";

/** The light edge that cameras need around a code, in squares. */
const edge = 4;

/** A link as a code for another phone's camera. Black on white in dark mode too, or some can't read it. */
export function CodeToScan({ link, label, size }: { link: string; label: string; size: number }) {
  const { path, count } = useMemo(() => {
    const code = makeCode(0, "M");
    code.addData(link);
    code.make();
    const squares = code.getModuleCount();
    const all = Array.from({ length: squares }, (_, index) => index);
    return {
      count: squares,
      path: all
        .flatMap((row) =>
          all
            .filter((column) => code.isDark(row, column))
            .map((column) => `M${column + edge} ${row + edge}h1v1h-1z`),
        )
        .join(""),
    };
  }, [link]);
  const whole = count + 2 * edge;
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
