import { useRouter } from "expo-router";
import { ChevronRight, CircleDashed, Pencil } from "lucide-react-native";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { type Rating, ratingOf, ratingWords } from "../dish-ratings";
import {
  dayName,
  gapName,
  type Place,
  rateDish,
  toDate,
  today,
  toPounds,
  type Visit,
} from "../places";
import { useTheme } from "../theme";
import { othersLine, useAround, type WholeMeal, wholeOf } from "../whole-meal";
import { HiddenPhoto } from "./hidden-photo";
import { OwnPhotos } from "./own-photos";
import { Photo } from "./photo";
import { RatingMark } from "./rating-mark";
import { RatingSheet } from "./rating-sheet";
import { ScoreCup } from "./score-cup";
import { mostDishes, useFew } from "./show-more";
import { Text } from "./text";
import { WhoWith } from "./who-with";

/** Every visit to a place, newest first, on a line with the time between them. */
export function VisitTimeline({ place }: { place: Place }) {
  const { colours } = useTheme();
  const around = useAround();
  const hasUnrated = place.visits.some(({ dishes, dishRatings }) =>
    dishes.some((dish) => !ratingOf(dishRatings, dish)),
  );
  return (
    <>
      {/* Said once, not under every old visit. */}
      {hasUnrated ? (
        <Text size={14} colour={colours.muted} style={styles.hint}>
          Tap a dish to rate it
        </Text>
      ) : null}
      {place.visits.map((visit, index) => (
        <TimelineVisit
          key={visit.id}
          visit={visit}
          place={place}
          before={place.visits[index + 1]}
          whole={wholeOf({ place, visit }, around)}
        />
      ))}
    </>
  );
}

function TimelineVisit({
  visit,
  place,
  before,
  whole,
}: {
  visit: Visit;
  place: Place;
  before?: Visit;
  /** The meal it is, or is part of, when others see it. */
  whole?: WholeMeal;
}) {
  const { colours } = useTheme();
  const router = useRouter();
  const [opened, setOpened] = useState<string>();
  const { shown, more } = useFew(visit.dishes, mostDishes);
  const date = toDate(visit.visitedOn);
  const year = date.getFullYear();
  const price = visit.pricePence === undefined ? undefined : toPounds(visit.pricePence);
  const others = whole && othersLine(whole);
  const isBare = visit.dishes.length === 0 && visit.people.length === 0 && !price && !visit.note;
  return (
    <View style={{ flexDirection: "row", gap: 12 }}>
      <View accessible accessibilityLabel={dayName(visit.visitedOn)} style={styles.date}>
        <Text weight={600} size={22} maxFontSizeMultiplier={1.2}>
          {date.getDate()}
        </Text>
        <Text size={13} colour={colours.muted} maxFontSizeMultiplier={1.2}>
          {date.toLocaleDateString("en-GB", { month: "short" })}
        </Text>
        {year === toDate(today()).getFullYear() ? null : (
          <Text size={13} colour={colours.muted} maxFontSizeMultiplier={1}>
            {year}
          </Text>
        )}
      </View>
      <View style={{ width: 44 }}>
        {before ? <View style={[styles.line, { backgroundColor: colours.saucer }]} /> : null}
        <View style={[styles.dot, { backgroundColor: colours.background }]}>
          <ScoreCup score={visit.score} />
        </View>
      </View>
      <View style={{ flex: 1, paddingBottom: before ? 18 : 8 }}>
        <View style={{ flexDirection: "row" }}>
          <View style={{ flex: 1, gap: 3, paddingTop: 2 }}>
            {visit.dishes.length > 0 ? (
              <View style={styles.dishes}>
                {shown.map((dish, index) => (
                  // Two of the same dish are fine, and nothing else tells them apart.
                  <HadDish key={`${index} ${dish}`} dish={dish} visit={visit} />
                ))}
                {more}
              </View>
            ) : null}
            {visit.people.length > 0 ? <WhoWith people={visit.people} /> : null}
            {price ? (
              <Text size={15} colour={colours.muted}>
                {price}
              </Text>
            ) : null}
            {isBare ? (
              <Text size={15} colour={colours.muted} style={{ paddingTop: 9 }}>
                Only a score
              </Text>
            ) : null}
            {visit.note ? <Text style={{ marginTop: 3 }}>{visit.note}</Text> : null}
            {others ? (
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  router.push({
                    pathname: "/meal/[person]/[visit]",
                    params: { person: whole.personId, visit: whole.id },
                  })
                }
                style={styles.others}
              >
                <Text weight={600} size={15} colour={colours.accent} style={{ flexShrink: 1 }}>
                  {others}
                </Text>
                <ChevronRight size={18} color={colours.accent} />
              </Pressable>
            ) : null}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Edit visit, ${dayName(visit.visitedOn)}`}
            onPress={() => router.push({ pathname: "/visit/[id]", params: { id: visit.id } })}
            style={styles.edit}
          >
            <Pencil size={18} color={colours.muted} />
          </Pressable>
        </View>
        {visit.photos.length > 0 ? (
          <View style={styles.photos}>
            {visit.photos.map((name, index) => (
              <Photo
                key={name}
                name={name}
                kind={place.kind}
                label={`Photo ${index + 1} from this visit`}
                onPress={() => setOpened(name)}
                style={styles.photo}
              />
            ))}
          </View>
        ) : null}
        {opened ? (
          <OwnPhotos
            place={place}
            photos={visit.photos}
            first={opened}
            onClose={() => setOpened(undefined)}
          />
        ) : null}
        {visit.flaggedPhotos?.map(({ id, asked, decided }) => (
          <View key={id} style={{ marginTop: 12 }}>
            <HiddenPhoto hidden={{ id, asked, decided, why: "flagged" }} />
          </View>
        ))}
        {before ? (
          <Text size={14} colour={colours.muted} style={{ marginTop: 16 }}>
            {gapName(visit.visitedOn, before.visitedOn)}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** A dish on a saved visit. A tap says how it was, or changes that. */
function HadDish({ dish, visit }: { dish: string; visit: Visit }) {
  const { colours } = useTheme();
  const [isAsking, setIsAsking] = useState(false);
  const rating = ratingOf(visit.dishRatings, dish);
  const rate = (chosen?: Rating) => {
    setIsAsking(false);
    try {
      rateDish(visit.id, dish, chosen);
    } catch (error) {
      console.error(error);
      Alert.alert("That didn’t work", "Your rating wasn’t saved, so try again.");
    }
  };
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${dish}, ${rating ? ratingWords[rating] : "not rated"}`}
        accessibilityHint={rating ? "Changes your rating" : "Rates this dish"}
        onPress={() => setIsAsking(true)}
        style={styles.dish}
      >
        {rating ? (
          <RatingMark rating={rating} size={16} colour={colours.accent} />
        ) : (
          <CircleDashed size={16} color={colours.muted} strokeWidth={2.25} />
        )}
        <Text weight={600} size={15} style={{ flexShrink: 1 }}>
          {dish}
        </Text>
      </Pressable>
      {isAsking ? (
        <RatingSheet dish={dish} rating={rating} onRate={rate} onClose={() => setIsAsking(false)} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  // Close under the heading.
  hint: { marginTop: -12, marginBottom: 16 },
  // Lines tall enough for a finger, with the first one level with the score.
  dishes: { marginTop: -10, flexDirection: "row", flexWrap: "wrap", columnGap: 12 },
  dish: {
    minHeight: 44,
    minWidth: 44,
    maxWidth: "100%",
    paddingVertical: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  others: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 },
  date: { width: 34, alignItems: "center", paddingTop: 2 },
  line: { position: "absolute", left: 21, top: 0, bottom: 0, width: 2 },
  dot: { height: 48, borderRadius: 22 },
  // Level with the first line. Its touch area reaches the edge of the screen, to leave the dishes room.
  edit: {
    width: 44,
    height: 44,
    marginTop: -8,
    marginRight: -20,
    paddingVertical: 13,
    paddingLeft: 5,
  },
  photos: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 5,
    marginTop: 12,
    borderRadius: 14,
    overflow: "hidden",
  },
  // Up to three in a row, sharing the width.
  photo: { flexGrow: 1, flexBasis: "30%", height: 104, borderRadius: 4 },
});
