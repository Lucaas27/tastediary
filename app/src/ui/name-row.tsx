import { Pressable, StyleSheet, View } from "react-native";
import { togetherWords } from "../people";
import type { Person } from "../places";
import { useTheme } from "../theme";
import { Initial } from "./initial";
import { Text } from "./text";
import { Tick } from "./tick";

/** A name in your diary, to tick when it is someone you share scores with. */
export function NameRow({
  person: { name, visits },
  isPicked,
  onPress,
}: {
  person: Person;
  isPicked: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  const together = togetherWords(visits);
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={`${name}, ${together}`}
      accessibilityState={{ checked: isPicked }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
    >
      <Initial name={name} size={42} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text weight={600} size={17}>
          {name}
        </Text>
        <Text size={14} colour={colours.muted}>
          {together}
        </Text>
      </View>
      <Tick checked={isPicked} />
    </Pressable>
  );
}

/** The names picked after one was tapped. */
export const tapped = (picked: string[], name: string) =>
  picked.includes(name) ? picked.filter((other) => other !== name) : [...picked, name];

const styles = StyleSheet.create({
  row: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 14 },
});
