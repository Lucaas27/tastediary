import { Animated, StyleSheet, View } from "react-native";
import Svg, { Circle, Rect, Text } from "react-native-svg";
import { useTheme } from "../theme";

/** The signature mark: a coffee cup from above, with the score where the coffee would be. */
export function ScoreCup({
  score,
  size = 44,
  quiet = false,
  tone = "accent",
  label = score === "?" ? "Hidden score" : `${score} out of 10`,
}: {
  /** "?" while it is hidden. */
  score: number | "?";
  size?: number;
  /** For map pins, so that only the chosen one is in colour. */
  quiet?: boolean;
  /** Blue for you, and amber for the others in a list. */
  tone?: "accent" | "highlight";
  /** For screen readers, when they need to hear whose score it is. Null in a button that says it. */
  label?: string | null;
}) {
  const { colours } = useTheme();
  const cup = quiet ? colours.float : colours[tone];
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      accessible={label !== null}
      accessibilityRole="image"
      accessibilityLabel={label ?? undefined}
    >
      <Circle cx={24} cy={24} r={23.5} fill={quiet ? colours.pinSaucer : colours.saucer} />
      <Rect x={34} y={19.5} width={13} height={9} rx={4.5} fill={cup} />
      <Circle cx={24} cy={24} r={17} fill={cup} />
      <Score
        score={score}
        fill={quiet ? colours.ink : tone === "accent" ? colours.onAccent : colours.onHighlight}
      />
    </Svg>
  );
}

function Score({ score, fill }: { score: number | "?"; fill: string }) {
  const isLong = String(score).length > 2;
  const isHidden = score === "?";
  return (
    <Text
      x={24}
      y={isLong ? 29 : isHidden ? 31.5 : 30}
      textAnchor="middle"
      fontFamily="Onest_700Bold"
      fontSize={isLong ? 14.5 : isHidden ? 21 : 17}
      fill={fill}
    >
      {score}
    </Text>
  );
}

/** The cup as it fills up: `full` goes from 0 to 1. The number shows all the time. */
export function FillingCup({
  score,
  size,
  full,
}: {
  score: number;
  size: number;
  full: Animated.Value;
}) {
  const { colours } = useTheme();
  // A little less than the coffee, so that an empty cup still has its edge.
  const inside = (size * 29.2) / 48;
  return (
    <View style={{ width: size, height: size }}>
      <ScoreCup score={score} size={size} label={null} />
      <View
        style={{
          position: "absolute",
          top: (size - inside) / 2,
          left: (size - inside) / 2,
          width: inside,
          height: inside,
          borderRadius: inside / 2,
          overflow: "hidden",
        }}
      >
        <Animated.View
          testID="empty part"
          style={{
            flex: 1,
            backgroundColor: colours.saucer,
            transform: [
              {
                translateY: full.interpolate({ inputRange: [0, 1], outputRange: [0, -inside - 1] }),
              },
            ],
          }}
        />
      </View>
      <Svg width={size} height={size} viewBox="0 0 48 48" style={StyleSheet.absoluteFill}>
        <Score score={score} fill={colours.onAccent} />
      </Svg>
    </View>
  );
}
