import { X } from "lucide-react-native";
import { type ReactNode, useCallback, useRef, useState } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { sameName } from "../names";
import type { PastMeal, PickedPhoto } from "../past-meals";
import { findSaved, type Place, usePlaces, useWants, type Want } from "../places";
import { type Area, manchester, type OnArea } from "../search-area";
import type { SaidArea } from "../spoken-town";
import type { Position } from "../squares";
import { useTheme } from "../theme";
import { metresBetween, ukPlacesToSay } from "../uk-places";
import { Button, RoundButton } from "./button";
import { type PlaceChoice, PlacePicker, type useChosenPlace } from "./place-picker";
import { FromPhotosButton, StartPhotos } from "./start-from-photos";
import { Text } from "./text";
import { type Candidate, useVoice, type Voice } from "./use-voice";
import type { VisitDraft } from "./visit-form";
import { VoiceFoot, VoiceProblem, VoiceSheets } from "./voice-parts";

// The first step of logging a visit, for a new one and for each of several past meals.

/** As many names as may be sent. */
const nearest = 40;
/** How far away a place of your own can be and still be what you said, in metres. */
const notFar = 5000;

/** The places someone could mean: public ones, also those that aren't suggested, and their own around there. */
function placesToSay(
  saved: (Place | Want)[],
  area: Position | undefined,
  isElsewhere: boolean,
): Candidate[] {
  const near = (area ? ukPlacesToSay(area, nearest) : []).map(({ metresAway, ...place }) => ({
    place,
    saved: findSaved(saved, place),
    metresAway,
    // We say that we get the names of places nearby, not of those in a town that was said, in an area
    // chosen on the map or near photos.
    isPrivate: isElsewhere,
  }));
  const metresTo = (place: Place | Want) =>
    area && place.position && metresBetween(area, place.position);
  // One that another entry replaced goes by both names, its own and the new one.
  const isNamed = (place: Place | Want) =>
    near.some(
      (other) =>
        other.saved === place &&
        (other.place.overtureId === place.overtureId || sameName(other.place.name, place.name)),
    );
  const mine = saved.filter((place) => !isNamed(place) && (metresTo(place) ?? 0) <= notFar);
  return [
    ...near,
    ...mine.map((place) => ({
      place,
      saved: place,
      metresAway: metresTo(place),
      isPrivate: true,
    })),
  ];
}

/**
 * Saying a visit, on this step and on the form, and where the search looks because of it. `meal` is one
 * of several past meals.
 */
export function useSayVisit({
  draft,
  choice,
  chosen,
  onChoice,
  meal,
}: {
  draft: VisitDraft;
  choice: PlaceChoice;
  chosen: ReturnType<typeof useChosenPlace>;
  onChoice: (choice: PlaceChoice) => void;
  meal?: PastMeal;
}) {
  const area = useRef<Position>(undefined);
  const around = useRef<Area["around"]>(undefined);
  const onArea = useCallback<OnArea>((position, isAround) => {
    area.current = position;
    around.current = isAround;
  }, []);
  /** Another town that they said. Only for this visit: the next one starts where they are again. */
  const [said, setSaid] = useState<SaidArea & { turn: number; photosTakenAt?: Position }>();
  const photosTakenAt = meal ? meal.position : draft.photosTakenAt;
  // Whichever came last wins: the town, or photos from somewhere.
  const isPhotosLast =
    photosTakenAt !== undefined &&
    JSON.stringify(photosTakenAt) !== JSON.stringify(said?.photosTakenAt);
  const town = isPhotosLast ? undefined : said;
  // The names around photos would say where they were taken. A past meal's search stays there, also
  // when its photos are taken off.
  const hasPhotos = meal !== undefined || draft.photos.photos.length > 0;
  const isInTown = () => area.current !== undefined && area.current === town?.position;
  const mine = [...usePlaces(), ...useWants()];
  const isChosen = chosen.place && choice.step !== "search" && choice.step !== "hand";
  const voice = useVoice({
    draft,
    place: isChosen ? chosen.place?.name : undefined,
    candidates: () =>
      placesToSay(mine, area.current, isInTown() || hasPhotos || around.current === "chosen"),
    saved: mine,
    // Central Manchester is only where the search starts when it doesn't know where they are.
    area: () => (isInTown() || area.current === manchester ? undefined : area.current),
    onTown: (next) => setSaid((one) => ({ ...next, photosTakenAt, turn: (one?.turn ?? 0) + 1 })),
    onPlace: ({ place, saved: known }) =>
      onChoice(known ? { step: "saved", id: known.id } : { step: "found", place }),
  });
  return { voice, town, onArea };
}

/** The first step, unless the visit starts from a place's own page. */
export function WhichPlace({
  draft,
  choice,
  onChoice,
  missing,
  voice,
  onSeveral,
  town,
  onArea,
  onUse,
  onClose,
  past,
}: {
  draft: VisitDraft;
  choice: PlaceChoice;
  onChoice: (choice: PlaceChoice) => void;
  missing: string | undefined;
  voice: Voice;
  onSeveral?: (picked: PickedPhoto[]) => void;
  town: (SaidArea & { turn: number }) | undefined;
  onArea: OnArea;
  onUse: () => void;
  onClose: () => void;
  /**
   * One of several past meals, and the line that says how far they are. Its photos are sorted already, so
   * nothing here adds others.
   */
  past?: { meal: PastMeal; steps: ReactNode; failedPhotos: boolean };
}) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  // On iPhone the screen is a card that already starts below the status bar.
  const top = Platform.OS === "ios" ? 20 : insets.top + 12;
  const hasPhotos = past !== undefined || draft.photos.photos.length > 0;
  // Photos show what someone had, and may be from somewhere else. A dish that is on the visit already is
  // what they had too.
  const isEmpty = !hasPhotos && !draft.photos.adding && draft.dishes.names.length === 0;
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, paddingTop: top, gap: 24 }}
      >
        <View style={{ gap: 4 }}>
          <View style={styles.header}>
            <Text accessibilityRole="header" weight={600} size={28}>
              Log a visit
            </Text>
            <RoundButton label="Close" icon={X} onPress={onClose} />
          </View>
          {past?.steps}
        </View>
        <StartPhotos draft={draft} past={past} />
        <PlacePicker
          label="Where did you go?"
          photosTakenAt={past ? past.meal.position : draft.photosTakenAt}
          choice={choice}
          onChoice={onChoice}
          said={town}
          onArea={onArea}
          onAgain={
            isEmpty
              ? ({ place, dish }) => {
                  if (dish) draft.dishes.startAgain(dish);
                  onChoice({ step: "saved", id: place.id });
                }
              : undefined
          }
          savedNote="This is already on your list, so the visit will be added to it."
        />
      </ScrollView>
      {choice.step === "hand" ? (
        <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 8 }}>
          <Button
            label={missing ?? "Next"}
            tone={missing ? "card" : "accent"}
            disabled={missing !== undefined}
            onPress={onUse}
            style={{ borderRadius: 18 }}
          />
        </View>
      ) : hasPhotos && !voice.isOpen ? (
        // Voice sends the names of places near you, and with photos the list is near those. The
        // form has a microphone too.
        <View style={{ paddingHorizontal: 20 }}>
          <VoiceProblem voice={voice} />
        </View>
      ) : (
        <VoiceFoot voice={voice}>
          <FromPhotosButton draft={draft} onSeveral={onSeveral} />
        </VoiceFoot>
      )}
      <VoiceSheets voice={voice} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
