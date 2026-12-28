import type { LucideIcon } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../theme";
import { Text } from "./text";

/** One thing that a form asks for, such as the day, with what was chosen. A tap opens its sheet. */
export function FormTile({
  label,
  value,
  icon: Icon,
  isEmpty = false,
  onPress,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  isEmpty?: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text size={14} colour={colours.muted}>
          {label}
        </Text>
        <Text weight={600} colour={isEmpty ? colours.accent : colours.ink}>
          {value}
        </Text>
      </View>
      <Icon size={20} color={colours.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    flexGrow: 1,
    flexBasis: 140,
    minHeight: 64,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
});
