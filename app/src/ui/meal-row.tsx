import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { groupAt, type Meal } from "../meals";
import { capital, dateName, listed } from "../places";
import type { Sharer } from "../sharing";
import { useTheme } from "../theme";
import { Drawing } from "./drawing";
import { OtherCup } from "./score-pair";
import { SharedPhoto } from "./shared-photo";
import { Text } from "./text";

/** A meal that someone else logged, among your own visits. The face on the cup says whose it is. */
export function MealRow({ meal, sharer, asOf }: { meal: Meal; sharer: Sharer; asOf?: number }) {
  const { colours } = useTheme();
  const router = useRouter();
  const { personId, id, place, visit } = meal;
  const group = groupAt(meal, [sharer], asOf);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() =>
        router.push({ pathname: "/meal/[person]/[visit]", params: { person: personId, visit: id } })
      }
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
    >
      <SharedPhoto
        group={group}
        shots={visit.photos.map((photo) => ({ personId, id, photo }))}
        fallback={<Drawing kind={place.kind} style={styles.picture} />}
        style={styles.picture}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600} size={18}>
          {place.name}
        </Text>
        {[listed(visit.dishes) || place.kind, capital(dateName(visit.visitedOn))].map((line) => (
          <Text key={line} size={15} colour={colours.muted} numberOfLines={3}>
            {line}
          </Text>
        ))}
      </View>
      <OtherCup group={group} other={{ personId, score: visit.score }} size={48} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 20 },
  picture: { width: 64, height: 64, borderRadius: 16 },
});
