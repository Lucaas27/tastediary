import { useRouter } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { togetherWords } from "../people";
import type { Person } from "../places";
import { useTheme } from "../theme";
import { Initial } from "./initial";
import { Text } from "./text";

/** Someone you eat with. A tap opens their page. */
export function PersonRow({ person, onPress }: { person: Person; onPress?: () => void }) {
  const { colours } = useTheme();
  const router = useRouter();
  const together = togetherWords(person.visits);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${person.name}, ${together}`}
      onPress={() => {
        onPress?.();
        router.push({ pathname: "/with", params: { name: person.name } });
      }}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
    >
      <Initial name={person.name} size={42} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text weight={600} size={17}>
          {person.name}
        </Text>
        <Text size={14} colour={colours.muted}>
          {together}
        </Text>
      </View>
      <ChevronRight size={20} color={colours.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 14 },
});
