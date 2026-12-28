import { Check, X } from "lucide-react-native";
import { type ComponentRef, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { PastMeal } from "../past-meals";
import { maxPhotos } from "../photos";
import { changeKind, dayName, type Kind, saveVisit } from "../places";
import { useTheme } from "../theme";
import { Button, RoundButton } from "./button";
import { useConfirm } from "./confirm";
import { MealBar, SkipMeal } from "./meal-steps";
import { PhotoProblem } from "./photo-picker";
import { type PlaceChoice, PlacePicker, useChosenPlace } from "./place-picker";
import { Text } from "./text";
import { useVisitDraft, type VisitDraft, VisitForm } from "./visit-form";

/** One of several past meals: which place it was, and then the form of any visit. */
export function OnePastMeal({
  meal,
  at,
  of,
  failedPhotos,
  onSaved,
  onSkip,
  onClose,
}: {
  meal: PastMeal;
  at: number;
  of: number;
  /** Some of what was picked couldn't be added. */
  failedPhotos: boolean;
  onSaved: (id: string) => void;
  onSkip: () => void;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState<PlaceChoice>({ step: "search", text: "" });
  const chosen = useChosenPlace(choice);
  const draft = useVisitDraft(undefined, { past: meal });
  /** Another kind for a place that is already saved, kept until the visit is. */
  const [newKind, setNewKind] = useState<{ id: string; kind: Kind }>();
  const [failed, setFailed] = useState(false);
  const confirm = useConfirm();

  const { written } = draft;
  const isWritten =
    draft.score !== undefined ||
    written.dishes.length + written.people.length > 0 ||
    [written.price, written.note].some((text) => text.trim() !== "");
  const skip = () =>
    isWritten
      ? confirm(
          "Skip this meal?",
          "What you wrote about it will be gone.",
          "Skip",
          onSkip,
          "Keep editing",
        )
      : onSkip();

  // A second tap can arrive before the next meal is there.
  const saved = useRef(false);
  const save = () => {
    if (saved.current || draft.missing || !chosen.place || draft.score === undefined) return;
    let id: string;
    try {
      if (newKind && newKind.id === chosen.saved?.id) changeKind(newKind.id, newKind.kind);
      id = saveVisit({
        ...draft.details,
        place: choice.step === "saved" ? { id: choice.id } : chosen.place,
        score: draft.score,
        photos: draft.photos.photos,
        lists: draft.lists.added,
      });
    } catch (error) {
      console.error(error);
      setFailed(true);
      return;
    }
    // From here on it is in the diary, so trying again would save it twice.
    saved.current = true;
    try {
      draft.shareWithInvited(id);
    } catch (error) {
      console.error(error);
    }
    onSaved(id);
  };

  if (!chosen.place || choice.step === "search" || choice.step === "hand") {
    return (
      <WhereWasThis
        meal={meal}
        draft={draft}
        at={at}
        of={of}
        failedPhotos={failedPhotos}
        choice={choice}
        onChoice={setChoice}
        missing={chosen.missing}
        onUse={() => chosen.place && setChoice({ step: "found", place: chosen.place })}
        onSkip={skip}
        onClose={onClose}
      />
    );
  }

  const { saved: known } = chosen;
  const place = known
    ? { ...known, kind: newKind?.id === known.id ? newKind.kind : known.kind }
    : chosen.place;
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
      onChangePlace={() =>
        setChoice(
          !known && !place.overtureId ? { step: "hand", ...place } : { step: "search", text: "" },
        )
      }
      onClose={onClose}
      action={at + 1 < of ? "Save and next" : "Save visit"}
      onSave={save}
      failed={failed}
      steps={{
        bar: <MealBar at={at} of={of} isOverPicture />,
        skip: <SkipMeal isOverPicture onSkip={skip} />,
      }}
    />
  );
}

function WhereWasThis({
  meal,
  draft,
  at,
  of,
  failedPhotos,
  choice,
  onChoice,
  missing,
  onUse,
  onSkip,
  onClose,
}: {
  meal: PastMeal;
  draft: VisitDraft;
  at: number;
  of: number;
  failedPhotos: boolean;
  choice: PlaceChoice;
  onChoice: (choice: PlaceChoice) => void;
  missing: string | undefined;
  onUse: () => void;
  onSkip: () => void;
  onClose: () => void;
}) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const title = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    // VoiceOver would stay where the last meal's button was.
    const timer = setTimeout(
      () => title.current && AccessibilityInfo.sendAccessibilityEvent(title.current, "focus"),
      400,
    );
    return () => clearTimeout(timer);
  }, []);
  // On iPhone the screen is a card that already starts below the status bar.
  const top = Platform.OS === "ios" ? 16 : insets.top + 12;
  const day = draft.visitedOn;
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <View style={[styles.top, { paddingTop: top }]}>
        <RoundButton label="Close" icon={X} onPress={onClose} />
        <MealBar at={at} of={of} />
        <SkipMeal onSkip={onSkip} />
      </View>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, paddingTop: 12, gap: 18 }}
      >
        <MealPhotos meal={meal} draft={draft} />
        <PhotoProblem problem={failedPhotos ? "failed" : undefined} />
        <View ref={title} accessible accessibilityRole="header" style={{ gap: 4 }}>
          <Text weight={600} size={24}>
            Where was this?
          </Text>
          <Text colour={colours.muted}>
            {day
              ? `${dayName(day)}${draft.dayFromPhotos ? ", from your photos" : ""}`
              : "Your photos don’t say when. You can pick the day next."}
          </Text>
        </View>
        <PlacePicker
          label="Find the place"
          photosTakenAt={meal.position}
          choice={choice}
          onChoice={onChoice}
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
      ) : null}
    </View>
  );
}

const pickedWords = (count: number) => `${count} of ${maxPhotos} photos picked`;

/** The meal's photos. When there are more than a visit holds, a tap says which ones go on it. */
function MealPhotos({ meal, draft }: { meal: PastMeal; draft: VisitDraft }) {
  const { colours } = useTheme();
  const { photos, spare, swap } = draft.photos;
  const isTooMany = meal.photos.length > maxPhotos;
  // Those that were removed on the form are gone.
  const shown = meal.photos
    .map(({ uri }) => uri)
    .filter((uri) => [...photos, ...spare].includes(uri));
  if (shown.length === 0) return null;
  const inRow = isTooMany ? 4 : Math.min(shown.length, 3);
  const isFull = photos.length >= maxPhotos;
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.photos}>
        {shown.map((uri, index) => {
          const isOn = photos.includes(uri);
          const picture = (
            <Image
              source={{ uri }}
              accessible={!isTooMany}
              accessibilityRole="image"
              accessibilityLabel={`Photo ${index + 1}`}
              style={[styles.photo, { opacity: isOn ? 1 : 0.4 }]}
            />
          );
          const size = { width: `${100 / inRow}%`, height: inRow === 1 ? 210 : undefined } as const;
          return (
            <View
              key={uri}
              style={[styles.cell, size, inRow === 1 ? undefined : { aspectRatio: 1 }]}
            >
              {isTooMany ? (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={`Photo ${index + 1}`}
                  accessibilityState={{ checked: isOn, disabled: !isOn && isFull }}
                  disabled={!isOn && isFull}
                  onPress={() => {
                    swap(uri);
                    // An iPhone doesn't read out words that change by themselves.
                    if (Platform.OS === "ios") {
                      AccessibilityInfo.announceForAccessibility(
                        pickedWords(photos.length + (isOn ? -1 : 1)),
                      );
                    }
                  }}
                  style={{ flex: 1 }}
                >
                  {picture}
                  {isOn ? (
                    <View style={[styles.tick, { backgroundColor: colours.accent }]}>
                      <Check size={15} color={colours.onAccent} strokeWidth={3} />
                    </View>
                  ) : null}
                </Pressable>
              ) : (
                picture
              )}
            </View>
          );
        })}
      </View>
      {isTooMany ? (
        <Text accessibilityLiveRegion="polite" size={15} colour={colours.muted}>
          {isFull
            ? `A visit holds ${maxPhotos} photos. Tap one to take it off, then pick another.`
            : pickedWords(photos.length)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  // The gap between photos is room around each, so that they always fill the row.
  photos: { flexDirection: "row", flexWrap: "wrap", margin: -4 },
  cell: { padding: 4 },
  photo: { flex: 1, borderRadius: 18 },
  tick: {
    position: "absolute",
    right: 6,
    top: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
});
