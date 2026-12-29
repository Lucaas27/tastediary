import { type ComponentRef, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import { dishesHad, learnFromVisit } from "../learned-dishes";
import type { PastMeal } from "../past-meals";
import { changeKind, type Kind, saveVisit, usePlaces, useWants } from "../places";
import { useConfirm } from "./confirm";
import { MealBar, SkipMeal } from "./meal-steps";
import { type PlaceChoice, useChosenPlace } from "./place-picker";
import { useVisitDraft, VisitForm } from "./visit-form";
import { useSayVisit, WhichPlace } from "./which-place";

/** One of several past meals, in the same two steps as any visit: which place it was, and the form. */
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
  const mine = [...usePlaces(), ...useWants()];
  // It stops with this meal, because the next one is another `OnePastMeal`.
  const { voice, town, onArea } = useSayVisit({
    draft,
    choice,
    chosen,
    onChoice: setChoice,
    meal,
  });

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
    learnFromVisit(draft.filled, draft.dishes.names, dishesHad(mine));
    onSaved(id);
  };

  if (!chosen.place || choice.step === "search" || choice.step === "hand") {
    return (
      <WhichPlace
        draft={draft}
        choice={choice}
        onChoice={setChoice}
        missing={chosen.missing}
        voice={voice}
        town={town}
        onArea={onArea}
        onUse={() => chosen.place && setChoice({ step: "found", place: chosen.place })}
        onClose={onClose}
        past={{ meal, failedPhotos, steps: <MealSteps at={at} of={of} onSkip={skip} /> }}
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
      voice={voice}
      steps={{
        bar: <MealBar at={at} of={of} isOverPicture />,
        skip: <SkipMeal isOverPicture onSkip={skip} />,
      }}
    />
  );
}

/** How far they are, and leaving this meal out. */
function MealSteps({ at, of, onSkip }: { at: number; of: number; onSkip: () => void }) {
  const bar = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    // VoiceOver would stay where the last meal's button was.
    const timer = setTimeout(
      () => bar.current && AccessibilityInfo.sendAccessibilityEvent(bar.current, "focus"),
      400,
    );
    return () => clearTimeout(timer);
  }, []);
  return (
    <View style={styles.steps}>
      <MealBar ref={bar} at={at} of={of} />
      <SkipMeal onSkip={onSkip} />
    </View>
  );
}

const styles = StyleSheet.create({
  steps: { flexDirection: "row", alignItems: "center", gap: 12 },
});
