import { useIsFocused, useRouter } from "expo-router";
import { useEffect, useMemo } from "react";
import { View } from "react-native";
import { forgotten, noteSuggested, weekOf } from "../been-a-while";
import {
  addressToTellApart,
  countOf,
  dateName,
  photosOf,
  samePlace,
  today,
  usePlaces,
} from "../places";
import { stageOf, useOpenPlans } from "../plans";
import { placeOf } from "../surprises";
import { CardRow } from "./card-row";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";
import { withOtherIds } from "../uk-places";

/** One place in Taste that you loved and haven't been back to. Nothing at all when none fits. */
export function BeenAWhile() {
  const router = useRouter();
  const places = usePlaces();
  // A new list each time that squares arrive too, which can tell that two IDs are one place.
  const plans = useOpenPlans();
  // Taste stays open under the menu. Only a place that someone could see counts as shown.
  const isFocused = useIsFocused();
  const day = today();
  const place = useMemo(() => {
    // They are going back already, or the diary is asking how it was.
    const planned = plans
      .filter((plan) => stageOf(plan) !== "past")
      .map((plan) => withOtherIds(placeOf(plan.place)));
    const others = places.filter((one) => !planned.some((plan) => samePlace(plan, one)));
    return forgotten(others, day);
  }, [places, plans, day]);
  const week = weekOf(day);
  const id = place?.id;
  const isNoted = place?.suggestedIn === week;
  useEffect(() => {
    if (!id || isNoted || !isFocused) return;
    try {
      noteSuggested(id, week);
    } catch (error) {
      // A full phone, for example. The row is right all the same.
      console.error(error);
    }
  }, [id, isNoted, isFocused, week]);
  if (!place) return null;
  const { name, kind, score, visits } = place;
  const last = dateName(visits[0].visitedOn, "short");
  const address = addressToTellApart(place);
  const lines = [
    ...(address ? [address] : []),
    `${countOf(visits.length, "visit")}, ${visits.length > 1 ? "last " : ""}on ${last}`,
  ];
  return (
    <View style={{ gap: 14 }}>
      <Text accessibilityRole="header" weight={600} size={20}>
        It’s been a while
      </Text>
      <CardRow
        photo={photosOf(place)[0]}
        kind={kind}
        title={name}
        lines={lines}
        label={[name, ...lines, `${score} out of 10`].join(", ")}
        onPress={() => router.push({ pathname: "/place/[id]", params: { id: place.id } })}
      >
        <ScoreCup score={score} size={48} label={null} />
      </CardRow>
    </View>
  );
}
