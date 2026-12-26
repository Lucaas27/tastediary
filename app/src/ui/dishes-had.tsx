import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { beforeLine, bestFirst, type DishHad, dishesAt, ratingWords } from "../dish-ratings";
import { countOf, type Place } from "../places";
import { useTheme } from "../theme";
import { Button } from "./button";
import { RatingMark } from "./rating-mark";
import { Sheet } from "./sheet";
import { useFew } from "./show-more";
import { Text } from "./text";

/** How many tags each group starts with. */
const mostTags = 5;

/** What to order again at a place and what not to, by the latest rating, and a way to all of them. */
export function DishesHad({ place }: { place: Place }) {
  const { colours } = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const dishes = dishesAt(place);
  const loved = useFew(
    dishes.filter(({ rating }) => rating === "loved"),
    mostTags,
  );
  const notAgain = useFew(
    dishes.filter(({ rating }) => rating === "not-again"),
    mostTags,
  );
  if (dishes.length === 0) return null;
  const hasTags = loved.shown.length + notAgain.shown.length > 0;
  const isAllShown = loved.shown.length + notAgain.shown.length === dishes.length;
  return (
    <View>
      <View style={{ gap: 26 }}>
        <Group title="Order again" dishes={loved.shown} more={loved.more} />
        <Group title="Not again" dishes={notAgain.shown} more={notAgain.more} />
      </View>
      {isAllShown ? null : (
        <Pressable
          accessibilityRole="button"
          onPress={() => setIsOpen(true)}
          style={[styles.all, { marginTop: hasTags ? 6 : -10 }]}
        >
          <Text weight={600} colour={colours.accent}>
            {seeAll(dishes.length)}
          </Text>
        </Pressable>
      )}
      {isOpen ? <AllDishes dishes={dishes} onClose={() => setIsOpen(false)} /> : null}
    </View>
  );
}

const seeAll = (count: number) =>
  count === 1 ? "See your dish" : count === 2 ? "See both dishes" : `See all ${count} dishes`;

function Group({ title, dishes, more }: { title: string; dishes: DishHad[]; more: ReactNode }) {
  if (dishes.length === 0) return null;
  return (
    <View style={{ gap: 10 }}>
      <Text accessibilityRole="header" weight={600} size={20}>
        {title}
      </Text>
      <View style={styles.tags}>
        {dishes.map((dish) => (
          <Tag key={dish.name} dish={dish} />
        ))}
        {more}
      </View>
    </View>
  );
}

function Tag({ dish }: { dish: DishHad }) {
  const { colours } = useTheme();
  const { name, times, rating } = dish;
  return (
    <View
      accessible
      accessibilityLabel={spoken(dish)}
      style={[styles.tag, { backgroundColor: colours.card }]}
    >
      {rating ? (
        <RatingMark
          rating={rating}
          size={18}
          colour={rating === "loved" ? colours.accent : colours.muted}
        />
      ) : null}
      <Text
        weight={600}
        colour={rating === "loved" ? colours.ink : colours.muted}
        style={{ flexShrink: 1 }}
      >
        {name}
      </Text>
      {times > 1 ? (
        <Text size={14} colour={colours.muted}>
          {times}×
        </Text>
      ) : null}
    </View>
  );
}

/** Every dish had there, with what was said of it before. */
function AllDishes({ dishes, onClose }: { dishes: DishHad[]; onClose: () => void }) {
  const { colours } = useTheme();
  return (
    <Sheet
      title={dishes.length === 1 ? "Your dish" : "Your dishes"}
      onClose={onClose}
      footer={<Button label="Done" onPress={onClose} style={{ borderRadius: 18 }} />}
    >
      <View style={[styles.rows, { backgroundColor: colours.card }]}>
        {bestFirst(dishes).map((dish) => {
          const earlier = beforeLine(dish.before);
          return (
            <View
              key={dish.name}
              accessible
              accessibilityLabel={[spoken(dish), earlier].filter(Boolean).join(", ")}
              style={styles.row}
            >
              <View style={styles.mark}>
                {dish.rating ? (
                  <RatingMark rating={dish.rating} size={20} colour={colours.accent} />
                ) : null}
              </View>
              <View style={{ flex: 1, gap: 1 }}>
                <Text weight={600} size={17}>
                  {dish.name}
                </Text>
                {earlier ? (
                  <Text size={14} colour={colours.muted}>
                    {earlier}
                  </Text>
                ) : null}
              </View>
              {dish.times > 1 ? (
                <Text size={15} colour={colours.muted}>
                  {dish.times}×
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
    </Sheet>
  );
}

/** What a screen reader says for a dish: the symbol and "3×" in words. */
const spoken = ({ name, rating, times }: DishHad) =>
  [name, rating ? ratingWords[rating] : "not rated", times > 1 ? countOf(times, "time") : undefined]
    .filter(Boolean)
    .join(", ");

const styles = StyleSheet.create({
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tag: {
    minHeight: 42,
    maxWidth: "100%",
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  // As far from the visits as the tags are, though its touch area is taller than its words.
  all: { alignSelf: "flex-start", minHeight: 44, marginBottom: -10, justifyContent: "center" },
  rows: { borderRadius: 18, paddingVertical: 6 },
  row: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  mark: { width: 22, alignItems: "center" },
});
