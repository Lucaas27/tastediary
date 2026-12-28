import { useIsFocused, useRouter } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import { useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useNamed } from "../people";
import { type Entry, today } from "../places";
import { lastRecap, recapCounts, recapName } from "../recap";
import { useTheme } from "../theme";
import { Drawing } from "./drawing";
import { Photo } from "./photo";
import { Text } from "./text";

/** "Your December" at the top of Taste. Nothing at all until a month that is over had enough visits. */
export function MonthRow({ entries }: { entries: Entry[] }) {
  const { colours } = useTheme();
  const router = useRouter();
  const people = useNamed();
  // Taste stays open under the menu, so it looks again at the day when someone comes back to it.
  useIsFocused();
  const day = today();
  const recap = useMemo(() => lastRecap(entries, people, day), [entries, people, day]);
  if (!recap) return null;
  const { month, best, photos } = recap;
  const title = `Your ${recapName(month)}`;
  const counts = recapCounts(recap);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${counts}`}
      onPress={() => router.push({ pathname: "/month", params: { month } })}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      {photos[0] ? (
        <Photo name={photos[0]} kind={best.place.kind} style={styles.picture} />
      ) : (
        <Drawing kind={best.place.kind} style={styles.picture} />
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600} size={18}>
          {title}
        </Text>
        <Text size={15} colour={colours.muted}>
          {counts}
        </Text>
      </View>
      <ChevronRight size={20} color={colours.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginTop: 14,
    marginHorizontal: 20,
    padding: 12,
    borderRadius: 20,
  },
  picture: { width: 62, height: 62, borderRadius: 15 },
});
