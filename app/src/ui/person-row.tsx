import { useRouter } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { type Known, pageOf, togetherWords } from "../people";
import { useTheme } from "../theme";
import { PersonFace } from "./person-face";
import { Text } from "./text";

/** Someone you eat with. A tap opens their page. */
export function PersonRow({ person, onPress }: { person: Known; onPress?: () => void }) {
  const { colours } = useTheme();
  const router = useRouter();
  const together = togetherWords(person.visits);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${person.name}, ${together}`}
      onPress={() => {
        onPress?.();
        router.push(pageOf(person.name, person.sharer?.id));
      }}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
    >
      <PersonFace person={person} size={42} />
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
