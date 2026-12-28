import { StyleSheet, View } from "react-native";
import { groupAt, type Meal } from "../meals";
import { nameOf } from "../list-places";
import { dateName, type Entry, joinMeal } from "../places";
import { useSharing } from "../sharing";
import { useTheme } from "../theme";
import { joinsFor, sayNotSame } from "../whole-meal";
import { Button } from "./button";
import { Text } from "./text";
import { useWork } from "./work";

/** Asks whether a visit of yours is the meal that someone tagged you in. They are never joined without a yes. */
export function SameMeal({ meal, entry }: { meal: Meal; entry: Entry }) {
  const { colours } = useTheme();
  const sharers = useSharing().people;
  const { busy, problem, run } = useWork();
  const author = nameOf(groupAt(meal, sharers), meal.personId);
  const { visit } = entry;
  const note = visit.note && visit.noteShared ? ", your photos and your note" : ", and your photos";
  return (
    <View style={[styles.card, { backgroundColor: colours.card }]}>
      <Text accessibilityRole="header" weight={600} size={17}>
        Same visit?
      </Text>
      <Text colour={colours.muted} size={15} style={{ lineHeight: 22 }}>
        {`You and ${author} both logged ${meal.place.name}, ${dateName(meal.visit.visitedOn)}. As one visit, everyone named there sees your score, your dishes and how they were${note}.`}
      </Text>
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      <View style={styles.answers}>
        <Button
          label="Yes, one visit"
          disabled={busy}
          onPress={() => run(async () => joinMeal(entry.visit.id, joinsFor(meal)))}
          style={styles.answer}
        />
        <Button
          label="No"
          tone="float"
          disabled={busy}
          onPress={() => sayNotSame(meal, entry)}
          style={styles.answer}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 22, padding: 18, gap: 6 },
  answers: { flexDirection: "row", gap: 10, marginTop: 6 },
  answer: { flex: 1, borderRadius: 18 },
});
