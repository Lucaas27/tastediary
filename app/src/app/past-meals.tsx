import { useRouter } from "expo-router";
import { X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { askDiary } from "../diary-ask";
import {
  leavePicked,
  type PastMeal,
  type PickedPhoto,
  readPicked,
  sortIntoMeals,
} from "../past-meals";
import { deletePhoto, preparePhoto } from "../photos";
import { countOf } from "../places";
import { useTheme } from "../theme";
import { noteSaved } from "../ui/ask-to-notify";
import { Button, RoundButton } from "../ui/button";
import { usePickPastMeals } from "../ui/choose-past-meals";
import { OnePastMeal } from "../ui/past-meal";
import { PastMealsSummary } from "../ui/past-meals-summary";
import { PhotoProblem } from "../ui/photo-picker";
import { Loading } from "../ui/place-search";
import { useAskBeforeClosing } from "../ui/unsaved";

/**
 * Makes the small copies that are kept, one at a time, and sorts them once all are there. The originals
 * say where they were taken, so each one is deleted, also after the screen has closed.
 */
function useMeals(picked: PickedPhoto[]) {
  const [sorted, setSorted] = useState<{ of: PickedPhoto[]; meals: PastMeal[]; failed: boolean }>();
  const [done, setDone] = useState(0);
  const copies = useRef(new Set<string>());
  useEffect(() => {
    let isOpen = true;
    const prepareAll = async () => {
      const ready: PickedPhoto[] = [];
      for (const [index, photo] of picked.entries()) {
        if (!isOpen) {
          deletePhoto(photo.uri);
          continue;
        }
        setDone(index);
        try {
          const uri = await preparePhoto(photo.uri);
          if (isOpen) {
            copies.current.add(uri);
            ready.push({ ...photo, uri });
          } else {
            deletePhoto(uri);
          }
        } catch (error) {
          console.error(error);
        }
      }
      if (!isOpen) return;
      setSorted({
        of: picked,
        meals: sortIntoMeals(ready),
        failed: ready.length < picked.length,
      });
    };
    void prepareAll();
    return () => {
      isOpen = false;
    };
  }, [picked]);
  useEffect(() => {
    const made = copies.current;
    return () => {
      // Whatever was saved has a copy of its own by now.
      for (const uri of made) deletePhoto(uri);
      made.clear();
    };
  }, []);
  const isReady = sorted?.of === picked;
  return { meals: isReady ? sorted.meals : undefined, failed: isReady && sorted.failed, done };
}

/** Goes through several past meals from one pick of photos, and ends with one summary. */
export default function PastMealsScreen() {
  const [picked, setPicked] = useState(readPicked);
  const [at, setAt] = useState(0);
  /** The visits' IDs. */
  const [saved, setSaved] = useState<string[]>([]);
  const { meals, failed, done } = useMeals(picked);
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const isEmpty = picked.length === 0;
  useEffect(() => {
    leavePicked([]);
    // Only a link opens this without photos.
    if (isEmpty) router.replace("/");
  }, [isEmpty, router]);

  const meal = meals?.[at];
  const left = (meals?.length ?? 0) - at;
  const leave = useAskBeforeClosing(meal !== undefined, {
    title: "Stop here?",
    text:
      saved.length === 0
        ? "None of these photos will be in your diary."
        : `${saved.length === 1 ? "The visit" : `The ${saved.length} visits`} you saved ${saved.length === 1 ? "stays" : "stay"} in your diary. The other ${left === 1 ? "meal" : countOf(left, "meal")} won’t be added.`,
    action: "Stop",
    keep: "Keep going",
  });

  // Once for all of them, and only when nothing shows about them any more.
  const hasSaved = useRef(false);
  useEffect(
    () => () => {
      if (hasSaved.current) noteSaved();
    },
    [],
  );

  const more = usePickPastMeals((next) => {
    setAt(0);
    setPicked(next);
  });
  const next = (isSaved: boolean) => {
    if (meals && at + 1 >= meals.length && !isSaved && saved.length === 0) {
      // Every one was skipped, so there is nothing to sum up.
      leave();
      close();
    } else setAt(at + 1);
  };

  if (meals && meal) {
    return (
      <OnePastMeal
        // Nothing of one meal may stay on the next.
        key={meal.photos[0]!.uri}
        meal={meal}
        at={at}
        of={meals.length}
        failedPhotos={failed && at === 0}
        onSaved={(id) => {
          hasSaved.current = true;
          setSaved([...saved, id]);
          next(true);
        }}
        onSkip={() => next(false)}
        onClose={close}
      />
    );
  }
  if (meals && saved.length > 0) {
    return (
      <PastMealsSummary
        // The months are those of all that was saved.
        key={saved.length}
        saved={saved}
        isPicking={more.isPicking}
        onDiary={() => {
          askDiary();
          router.dismissTo("/");
        }}
        onMore={() => void more.pick()}
      >
        <PhotoProblem problem={more.problem ?? (failed ? "failed" : undefined)} />
      </PastMealsSummary>
    );
  }
  return (
    <View
      style={[
        styles.waiting,
        {
          backgroundColor: colours.background,
          // On iPhone the screen is a card that already starts below the status bar.
          paddingTop: Platform.OS === "ios" ? 16 : insets.top + 12,
        },
      ]}
    >
      <RoundButton label="Close" icon={X} onPress={close} />
      <View style={styles.middle}>
        {meals && !isEmpty ? (
          <View style={{ gap: 16 }}>
            <PhotoProblem problem="failed" />
            <Button
              label="Choose past meals"
              disabled={more.isPicking}
              onPress={() => void more.pick()}
            />
          </View>
        ) : isEmpty ? null : (
          <Loading text={`Sorting your photos, ${done + 1} of ${picked.length}…`} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  waiting: { flex: 1, paddingHorizontal: 16 },
  middle: { flex: 1, justifyContent: "center", alignSelf: "center" },
});
