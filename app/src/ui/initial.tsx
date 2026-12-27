import { View } from "react-native";
import { useTheme } from "../theme";
import { Text } from "./text";

/** Someone's first letter in a circle. */
export function Initial({ name, size }: { name: string; size: number }) {
  const { colours } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colours.highlight,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text weight={600} size={size * 0.42} colour={colours.onHighlight} maxFontSizeMultiplier={1}>
        {[...name][0]?.toLocaleUpperCase("en-GB")}
      </Text>
    </View>
  );
}
