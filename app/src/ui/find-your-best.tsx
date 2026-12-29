import { useRouter } from "expo-router";
import { ChevronRight, Plus } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { bestOrder, dishesOf, startedIn } from "../best-dishes";
import { useBestWith, useWaiting } from "../best-with";
import { type DishGroup, groupName } from "../dish-groups";
import { capital, type Entry, listed } from "../places";
import { useTableName } from "../table-people";
import { useTheme } from "../theme";
import { BestIcon } from "./best-icon";
import { ChooseDish } from "./choose-dish";
import { useFew } from "./show-more";
import { Text } from "./text";

const mostRows = 3;

/** In Taste: the dishes whose best you are finding, who asks you to, and another to start with. */
export function FindYourBest({
  entries,
  isShort = false,
}: {
  entries: Entry[];
  /** Only what there is already, before there are enough visits for the rest of Taste. */
  isShort?: boolean;
}) {
  const { colours } = useTheme();
  const router = useRouter();
  const [isChoosing, setIsChoosing] = useState(false);
  const waiting = useWaiting(useBestWith().theirs);
  const nameAt = useTableName();
  const mine = useMemo(() => {
    const dishes = dishesOf(entries);
    return startedIn(entries).map((group) => {
      const order = bestOrder(entries, group);
      const name = capital(groupName(group, dishes));
      const best = order[0]?.place.name;
      return {
        group,
        words: !best
          ? `${name}: nowhere yet`
          : order.length === 1
            ? `${name}: ${best} is your first`
            : `${name}: ${best} is your best of ${order.length}`,
      };
    });
  }, [entries]);
  const asks = [...new Set(waiting.map(({ dish }) => dish))].map((group) => ({
    group,
    words: `${capital(groupName(group))}: ${listed(
      waiting.filter(({ dish }) => dish === group).map(({ person }) => nameAt(person)),
    )} want${waiting.filter(({ dish }) => dish === group).length === 1 ? "s" : ""} to find the best with you`,
  }));
  const { shown, more } = useFew(mine, mostRows);
  const open = (group: DishGroup) =>
    router.push({ pathname: "/best/[dish]", params: { dish: group } });
  if (isShort && asks.length + mine.length === 0) return null;
  return (
    <View style={{ gap: 10 }}>
      <Text accessibilityRole="header" weight={600} size={20}>
        Find your best
      </Text>
      {[...asks, ...shown].map(({ group, words }) => (
        <Pressable
          key={words}
          accessibilityRole="button"
          onPress={() => open(group)}
          style={({ pressed }) => [
            styles.card,
            { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
          ]}
        >
          <BestIcon group={group} size={22} color={colours.highlight} />
          <Text size={17} style={{ flex: 1 }}>
            {words}
          </Text>
          <ChevronRight size={20} color={colours.muted} />
        </Pressable>
      ))}
      {more}
      {isShort ? null : (
        <Pressable
          accessibilityRole="button"
          onPress={() => setIsChoosing(true)}
          style={styles.add}
        >
          <Text weight={600} size={17} colour={colours.accent} style={{ flex: 1 }}>
            {mine.length > 0 ? "Choose another dish" : "Choose a dish"}
          </Text>
          <Plus size={20} color={colours.accent} strokeWidth={2.5} />
        </Pressable>
      )}
      {isChoosing ? (
        <ChooseDish
          entries={entries}
          onChosen={(group) => {
            setIsChoosing(false);
            open(group);
          }}
          onClose={() => setIsChoosing(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 18,
  },
  add: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10 },
});
