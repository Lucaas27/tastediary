import { Check, type LucideIcon } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../theme";
import { Text } from "./text";

/** One of a few answers, such as who can see a list. Put them in a `radiogroup`. */
export function Choice({
  icon: Icon,
  label,
  text,
  isChosen,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  text: string;
  isChosen: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`${label}. ${text}`}
      accessibilityState={{ checked: isChosen }}
      onPress={onPress}
      style={[
        styles.choice,
        { backgroundColor: colours.card, borderColor: isChosen ? colours.accent : colours.card },
      ]}
    >
      <Icon size={22} color={isChosen ? colours.accent : colours.muted} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600}>{label}</Text>
        <Text size={15} colour={colours.muted}>
          {text}
        </Text>
      </View>
      {isChosen ? <Check size={20} color={colours.accent} strokeWidth={2.5} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    minHeight: 72,
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 20,
    borderWidth: 2,
  },
});
