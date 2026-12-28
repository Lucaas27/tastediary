import { useLocalSearchParams, useRouter } from "expo-router";
import { X } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { showSaved } from "../after-saving";
import { draftFrom, type Start, startOf } from "../draft";
import { forgetHaving, formFor, readHaving } from "../having";
import { dishesHad, learnFromVisit } from "../learned-dishes";
import { readListContent } from "../lists";
import { useMeals } from "../meals";
import { leavePicked, type PickedPhoto } from "../past-meals";
import {
  changeKind,
  type Kind,
  type Place,
  samePlace,
  saveVisit,
  usePlaces,
  useWants,
  type Want,
} from "../places";
import { type Area, manchester, type OnArea } from "../search-area";
import type { SaidArea } from "../spoken-town";
import type { Position } from "../squares";
import { readSharing } from "../sharing";
import { dinnerToLog, setAlerts } from "../surprise-alerts";
import { whoSees } from "../tagging";
import { useTheme } from "../theme";
import { metresBetween, searchUkPlaces } from "../uk-places";
import { joinsFor, mealAt, mealToAdd, namesAt } from "../whole-meal";
import { Button, RoundButton } from "../ui/button";
import {
  choiceFromMap,
  isTyped,
  type PlaceChoice,
  PlacePicker,
  useChosenPlace,
} from "../ui/place-picker";
import { noteSaved } from "../ui/ask-to-notify";
import { whenNoSheet } from "../ui/sheet";
import { FromPhotosButton, StartPhotos } from "../ui/start-from-photos";
import { Text } from "../ui/text";
import { useAskBeforeClosing, useKeptDraft } from "../ui/unsaved";
import { type Candidate, useVoice, type Voice } from "../ui/use-voice";
import { useVisitDraft, type VisitDraft, VisitForm } from "../ui/visit-form";
import { VoiceFoot, VoiceProblem, VoiceSheets } from "../ui/voice-parts";

/** What the form starts with when it was opened for a meal that the phone knows about. */
const mealFrom = ({ having, surprise, meal }: Start) => {
  if (having) return readHaving();
  const theirs = mealToAdd(meal);
  if (theirs) {
    const { place, visit } = theirs;
    return { place, day: visit.visitedOn, dishes: [], people: namesAt(theirs) };
  }
  const dinner = surprise ? dinnerToLog(surprise) : undefined;
  if (!dinner) return undefined;
  // It is only a first name, so it may be someone else than the one who would see the visit.
  const guessed = whoSees(dinner.people, readSharing().people).tagged.map(({ name }) => name);
  return { ...dinner, guessed, dishes: [] };
};

function firstChoice(start: Start): PlaceChoice {
  const { placeId, overtureId, listId, from, entry } = start;
  const meal = mealFrom(start);
  if (meal) {
    return meal.place ? { step: "found", place: meal.place } : { step: "search", text: "" };
  }
  if (placeId) return { step: "saved", id: placeId };
  if (overtureId) return choiceFromMap(overtureId);
  const entries = (listId && readListContent(listId)?.entries) || [];
  const place = entries.find(({ id, personId }) => id === entry && personId === from)?.place;
  // Someone who already has this place gets another visit to their own. See `useChosenPlace`.
  return place ? { step: "found", place } : { step: "search", text: "" };
}

/** As many names as may be sent. */
const nearest = 40;
/** How far away a place of your own can be and still be what you said, in metres. */
const notFar = 5000;

/** The places someone could mean: those that the search shows, and their own around there. */
function placesToSay(
  saved: (Place | Want)[],
  area: Position | undefined,
  isElsewhere: boolean,
): Candidate[] {
  const near = area ? searchUkPlaces("", area, nearest) : [];
  const metresTo = (place: Place | Want) =>
    area && place.position && metresBetween(area, place.position);
  const mine = saved.filter(
    (place) => !near.some((other) => samePlace(other, place)) && (metresTo(place) ?? 0) <= notFar,
  );
  return [
    ...near.map(({ metresAway, ...place }) => ({
      place,
      saved: saved.find((other) => samePlace(other, place)),
      metresAway,
      // We say that we get the names of places nearby, not of those in a town that was said, in an area
      // chosen on the map or near photos.
      isPrivate: isElsewhere,
    })),
    ...mine.map((place) => ({
      place,
      saved: place,
      metresAway: metresTo(place),
      isPrivate: true,
    })),
  ];
}

export default function LogVisitScreen() {
  // With `photos`, the photo library opens first: see `reminder.tsx`.
  const { photos, ...start } = useLocalSearchParams<Start & { photos?: "yes" }>();
  const [kept] = useState(() => draftFrom(start));
  const [choice, setChoice] = useState(() => kept?.choice ?? firstChoice(start));
  const chosen = useChosenPlace(choice);
  // Kept here, so that changing the place loses nothing else.
  const [meal] = useState(() => (kept ? undefined : mealFrom(start)));
  const { meals } = useMeals();
  const theirs = mealAt(meals, start.meal);
  // Without it, or at another place, this is a visit like any other.
  const joins =
    theirs && chosen.place && samePlace(theirs.place, chosen.place) ? joinsFor(theirs) : undefined;
  const draft = useVisitDraft(undefined, {
    fromList: start.listId,
    joins,
    kept: kept?.visit ?? (meal && formFor(meal)),
  });
  /** Photos of several meals, which go on to a screen of their own. */
  const [several, setSeveral] = useState<PickedPhoto[]>();
  const choosePhotos = useRef(photos && !kept ? () => draft.addFirstPhotos(setSeveral) : undefined);
  useEffect(() => {
    if (!choosePhotos.current) return;
    // Only once this screen has come in, or the iPhone wouldn't open the library over it.
    whenNoSheet(() => void choosePhotos.current?.());
    return () => {
      choosePhotos.current = undefined;
    };
  }, []);
  /** The form as they were having it. Closing that loses nothing, because the diary still has it. */
  const [asHaving] = useState(() => meal && JSON.stringify(draft.written));
  /** Another kind for a place that is already saved, kept until the visit is. */
  const [newKind, setNewKind] = useState<{ id: string; kind: Kind } | undefined>(kept?.newKind);
  const [failed, setFailed] = useState(false);
  const router = useRouter();
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const isUntouched = asHaving !== undefined && asHaving === JSON.stringify(draft.written);
  const hasWork = (draft.hasWork && !isUntouched) || newKind !== undefined || isTyped(choice);
  const forget = useKeptDraft(
    hasWork
      ? {
          start: startOf(start),
          choice,
          placeName: chosen.place?.name,
          newKind,
          visit: draft.written,
        }
      : undefined,
  );
  const leave = useAskBeforeClosing(hasWork, {
    title: "Throw this visit away?",
    text: "You haven’t saved it. What you wrote and the photos you added will be gone.",
    onThrow: forget,
  });

  const goThroughMeals = useRef<(picked: PickedPhoto[]) => void>(undefined);
  useEffect(() => {
    goThroughMeals.current = (picked) => {
      leavePicked(picked);
      forget();
      leave();
      router.replace("/past-meals");
    };
  });
  useEffect(() => {
    if (several) goThroughMeals.current?.(several);
  }, [several]);
  // Only for a visit that has nothing yet, and wasn't started from a place, a list or a meal.
  const mayBeSeveral = !hasWork && !kept && Object.values(startOf(start)).every((from) => !from);

  const area = useRef<Position>(undefined);
  const around = useRef<Area["around"]>(undefined);
  const noteArea = useCallback<OnArea>((position, isAround) => {
    area.current = position;
    around.current = isAround;
  }, []);
  /** Another town that they said. Only for this visit: the next one starts where they are again. */
  const [said, setSaid] = useState<SaidArea & { turn: number; photosTakenAt?: Position }>();
  const { photosTakenAt } = draft;
  // Whichever came last wins: the town, or photos from somewhere.
  const isPhotosLast =
    photosTakenAt !== undefined &&
    JSON.stringify(photosTakenAt) !== JSON.stringify(said?.photosTakenAt);
  const town = isPhotosLast ? undefined : said;
  // The names around photos would say where they were taken.
  const hasPhotos = draft.photos.photos.length > 0;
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
      setChoice(known ? { step: "saved", id: known.id } : { step: "found", place }),
  });

  // A second tap can arrive before the screen has closed.
  const saved = useRef(false);
  const save = () => {
    if (saved.current || draft.missing || !chosen.place || draft.score === undefined) return;
    let id: string;
    try {
      if (newKind && newKind.id === chosen.saved?.id) changeKind(newKind.id, newKind.kind);
      id = saveVisit({
        ...draft.details,
        // By hand, the pin may be new even when the place isn't.
        place: choice.step === "saved" ? { id: choice.id } : chosen.place,
        score: draft.score,
        photos: draft.photos.photos,
        lists: draft.lists.added,
        joins,
      });
      draft.shareWithInvited(id);
    } catch (error) {
      console.error(error);
      setFailed(true);
      return;
    }
    saved.current = true;
    learnFromVisit(draft.filled, draft.dishes.names, dishesHad(mine));
    if (start.having) forgetHaving();
    // Nobody asks how it was any more.
    if (start.surprise) void setAlerts();
    forget();
    leave();
    close();
    showSaved(id);
    noteSaved();
  };

  if (!chosen.place || choice.step === "search" || choice.step === "hand") {
    return (
      <WhichPlace
        draft={draft}
        choice={choice}
        onChoice={setChoice}
        missing={chosen.missing}
        voice={voice}
        onSeveral={mayBeSeveral ? setSeveral : undefined}
        town={town}
        onArea={noteArea}
        onUse={() => chosen.place && setChoice({ step: "found", place: chosen.place })}
        onClose={close}
      />
    );
  }

  const { saved: known } = chosen;
  const place = known
    ? { ...known, kind: newKind?.id === known.id ? newKind.kind : known.kind }
    : chosen.place;
  const isNew = choice.step === "found" && !chosen.saved;
  return (
    <VisitForm
      draft={draft}
      place={place}
      subtitle={place.address}
      onKind={(kind) =>
        known
          ? setNewKind({ id: known.id, kind })
          : setChoice({ step: "found", place: { ...place, kind, isKindChosen: true } })
      }
      onChangePlace={
        joins
          ? undefined
          : () =>
              setChoice(
                isNew && !place.overtureId
                  ? { step: "hand", ...place }
                  : { step: "search", text: "" },
              )
      }
      onClose={close}
      action="Save visit"
      onSave={save}
      failed={failed}
      voice={voice}
    />
  );
}

/** The first step, unless the visit starts from a place's own page. */
function WhichPlace({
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
}) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  // On iPhone the screen is a card that already starts below the status bar.
  const top = Platform.OS === "ios" ? 20 : insets.top + 12;
  const hasPhotos = draft.photos.photos.length > 0;
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, paddingTop: top, gap: 24 }}
      >
        <View style={styles.header}>
          <Text accessibilityRole="header" weight={600} size={28}>
            Log a visit
          </Text>
          <RoundButton label="Close" icon={X} onPress={onClose} />
        </View>
        <StartPhotos draft={draft} />
        <PlacePicker
          label="Where did you go?"
          photosTakenAt={draft.photosTakenAt}
          choice={choice}
          onChoice={onChoice}
          said={town}
          onArea={onArea}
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
