import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { showSaved } from "../after-saving";
import { draftFrom, type Start, startOf } from "../draft";
import { forgetHaving, formFor, readHaving } from "../having";
import { dishesHad, learnFromVisit } from "../learned-dishes";
import { readListContent } from "../lists";
import { useMeals } from "../meals";
import { leavePicked, type PickedPhoto } from "../past-meals";
import { changeKind, type Kind, samePlace, saveVisit, usePlaces, useWants } from "../places";
import { clearDonePlans, planToLog, removePlan } from "../plans";
import { readSharing } from "../sharing";
import { dinnerToLog, setAlerts } from "../surprise-alerts";
import { whoSees } from "../tagging";
import { useFreshTable } from "../twin";
import { joinsFor, mealAt, mealToAdd, namesAt } from "../whole-meal";
import { choiceFromMap, isTyped, type PlaceChoice, useChosenPlace } from "../ui/place-picker";
import { withOtherIds } from "../uk-places";
import { noteSaved } from "../ui/ask-to-notify";
import { whenNoSheet } from "../ui/sheet";
import { useAskBeforeClosing, useKeptDraft } from "../ui/unsaved";
import { useVisitDraft, VisitForm } from "../ui/visit-form";
import { useSayVisit, WhichPlace } from "../ui/which-place";

/** What the form starts with when it was opened for a meal that the phone knows about. */
const mealFrom = ({ having, surprise, plan, meal }: Start) => {
  if (having) return readHaving();
  const theirs = mealToAdd(meal);
  if (theirs) {
    const { place, visit } = theirs;
    return { place, day: visit.visitedOn, dishes: [], people: namesAt(theirs) };
  }
  const planned = plan ? planToLog(plan) : undefined;
  // They chose these people themselves, so none of them is a guess.
  if (planned) return { ...planned, dishes: [] };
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
  // What they chose, as the one that is saved may have another ID.
  const at = choice.step === "found" ? choice.place : chosen.place;
  // Without a meal, or at another place, this is a visit like any other.
  const joins =
    theirs && at && samePlace(withOtherIds(theirs.place), at) ? joinsFor(theirs) : undefined;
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

  // For whether you and your taste twin agree, on the card after saving.
  useFreshTable();
  const mine = [...usePlaces(), ...useWants()];
  const { voice, town, onArea } = useSayVisit({ draft, choice, chosen, onChoice: setChoice });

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
    // Whatever place and day they ended up with, this is how it went.
    if (start.plan) removePlan(start.plan);
    clearDonePlans();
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
        onArea={onArea}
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
          : () => {
              draft.dishes.dropAgain();
              setChoice(
                isNew && !place.overtureId
                  ? { step: "hand", ...place }
                  : { step: "search", text: "" },
              );
            }
      }
      onClose={close}
      action="Save visit"
      onSave={save}
      failed={failed}
      voice={voice}
    />
  );
}
