import { useRouter } from "expo-router";
import { type AccessibilityActionEvent, Pressable, StyleSheet, View } from "react-native";
import { capital, dateName, listed } from "../places";
import { useTheme } from "../theme";
import { cupsAt, dishesAtMeal, type WholeMeal } from "../whole-meal";
import { Drawing } from "./drawing";
import { useCupLink } from "./profile-link";
import { MyCup, OtherCup } from "./score-pair";
import { SharedPhoto } from "./shared-photo";
import { Text } from "./text";

const cup = 48;

/** A meal that others see too, among your own visits. The faces on the cups say whose they are. */
export function MealRow({ whole }: { whole: WholeMeal }) {
  const { colours } = useTheme();
  const router = useRouter();
  const { personId, id, place, visitedOn, group, parts } = whole;
  const { mine, other } = cupsAt(whole);
  const link = useCupLink(group, other);
  const add = () => router.push({ pathname: "/log", params: { meal: `${personId}/${id}` } });
  // Screen readers don't reach the "+" inside the row.
  const actions = {
    accessibilityActions: [
      ...(whole.isHidden ? [{ name: "add", label: "Add how it was" }] : []),
      ...(link?.row.accessibilityActions ?? []),
    ],
    onAccessibilityAction: ({ nativeEvent }: AccessibilityActionEvent) =>
      nativeEvent.actionName === "add" ? add() : link?.open(),
  };
  const dishes = listed(dishesAtMeal(parts).map(({ name }) => name));
  return (
    <Pressable
      accessibilityRole="button"
      {...actions}
      onPress={() =>
        router.push({ pathname: "/meal/[person]/[visit]", params: { person: personId, visit: id } })
      }
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
    >
      <SharedPhoto
        group={group}
        shots={parts.flatMap((part) =>
          part.visit.photos.map((photo) => ({ personId: part.personId, id: part.id, photo })),
        )}
        fallback={<Drawing kind={place.kind} style={styles.picture} />}
        style={styles.picture}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600} size={18}>
          {place.name}
        </Text>
        {[dishes || place.kind, capital(dateName(visitedOn))].map((line) => (
          <Text key={line} size={15} colour={colours.muted} numberOfLines={3}>
            {line}
          </Text>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 2 }}>
        {mine === undefined && !whole.isHidden ? null : (
          <MyCup
            group={group}
            score={mine}
            size={cup}
            onAdd={add}
            addLabel="Not scored by you yet"
          />
        )}
        {other ? <OtherCup group={group} other={other} size={cup} isInRow /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 20 },
  picture: { width: 64, height: 64, borderRadius: 16 },
});
