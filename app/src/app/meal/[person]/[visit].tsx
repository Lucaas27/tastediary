import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft, Ellipsis } from "lucide-react-native";
import { useCallback, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useProfile } from "../../../account";
import { nameOf } from "../../../list-places";
import {
  forgetMeal,
  isSame,
  type Meal,
  mealsNow,
  type Part,
  refreshMeals,
  sayNotThere,
} from "../../../meals";
import { type Entry, joinMeal } from "../../../places";
import { leaveBehind } from "../../../safety";
import { hearLinks } from "../../../shared-links";
import { nameOnPhone, type Sharer } from "../../../sharing";
import { isSharedWith, upToThree } from "../../../tagging";
import { onPicture, useTheme } from "../../../theme";
import { Button } from "../../../ui/button";
import { useConfirm } from "../../../ui/confirm";
import { useChoices } from "../../../ui/dots";
import { ListNotice } from "../../../ui/list-notice";
import { ListsNeedAccount } from "../../../ui/lists-need-account";
import { MealDetails } from "../../../ui/meal-details";
import { ReportSheet } from "../../../ui/report-sheet";
import { PictureButton } from "../../../ui/rim";
import { SameMeal } from "../../../ui/same-meal";
import { Text } from "../../../ui/text";
import { useWork, wordsFor } from "../../../ui/work";
import {
  loggedApart,
  maybeSame,
  sayNotSame,
  useAround,
  useNotSame,
  wholeMeal,
} from "../../../whole-meal";

/** A meal that you and others see: one that someone tagged you in, or your own. */
export default function MealScreen() {
  const { person, visit } = useLocalSearchParams<{ person: string; visit: string }>();
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const confirm = useConfirm();
  const choose = useChoices();
  const isSignedIn = useProfile() !== undefined;
  const around = useAround();
  const notSame = useNotSame();
  const { busy, problem: notDone, run } = useWork();
  const [notHeard, setNotHeard] = useState<string>();
  const [hasHeard, setHasHeard] = useState(false);
  const [picked, setPicked] = useState<string>();
  const [reporting, setReporting] = useState<Pick<Part, "personId" | "id">>();
  const [isLeaving, setIsLeaving] = useState(false);
  // The address may be of what someone added to it.
  const whole = wholeMeal({ personId: person, id: visit }, around);
  const meal = whole && around.meals.find((one) => isSame(one, whole));
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const refresh = useCallback(async () => {
    try {
      await refreshMeals();
      void hearLinks(
        "/meals",
        mealsNow().meals.map(({ place }) => place),
      );
      setNotHeard(undefined);
      setHasHeard(true);
    } catch (error) {
      setNotHeard(wordsFor(error));
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (isSignedIn) void refresh();
    }, [isSignedIn, refresh]),
  );

  /** Takes the meal away and leaves, without saying that it can't be seen. */
  const leave = async (work: () => Promise<void>) => {
    setIsLeaving(true);
    try {
      await work();
      goBack();
    } catch (error) {
      setIsLeaving(false);
      throw error;
    }
  };

  const group = whole?.group;
  const nameFor = (id: string) => (group ? nameOf(group, id) : "Someone");
  const isAuthors = (part: Pick<Part, "personId" | "id">) =>
    meal !== undefined && isSame(part, meal);
  const added =
    whole?.parts.filter((part) => part.personId !== around.me && !isAuthors(part)) ?? [];
  const choices = [
    ...(meal && whole.mine
      ? [{ text: "Take mine out of this visit", onPress: () => takeOut(meal, whole.mine!) }]
      : []),
    ...(meal ? [{ text: "Report this visit", onPress: () => setReporting(meal) }] : []),
    // The one on the screen, or everyone's while that shows.
    ...added
      .filter(({ personId }) => !picked || picked === personId)
      .map((part) => ({
        text: `Report what ${nameFor(part.personId)} added`,
        onPress: () => setReporting(part),
      })),
  ];
  const takeOut = (from: Meal, mine: Entry) =>
    confirm(
      "Take yours out of this visit?",
      ["It stays in your diary.", stillSeen(mine, around.sharers)].filter(Boolean).join(" "),
      "Take it out",
      () => {
        // Otherwise this page would ask at once whether they are the same meal.
        sayNotSame(from, mine);
        joinMeal(mine.visit.id);
      },
    );
  const add = () =>
    whole && router.push({ pathname: "/log", params: { meal: `${whole.personId}/${whole.id}` } });
  const same = meal && maybeSame(meal, around, notSame);
  const mine = whole?.mine ?? (meal && loggedApart(meal, around));

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      {whole ? (
        <MealDetails
          whole={whole}
          // They may have been blocked, or have left.
          picked={whole.group.people.some(({ id }) => id === picked) ? picked : undefined}
          onPick={setPicked}
          onAdd={add}
          isSame={same !== undefined}
          notice={
            notHeard ? (
              <ListNotice
                what="visit"
                problem={notHeard}
                asOf={around.asOf}
                onRetry={() => void refresh()}
              />
            ) : null
          }
        >
          {notDone ? (
            <Text accessibilityRole="alert" weight={600}>
              {notDone}
            </Text>
          ) : null}
          {mine ? (
            <Button
              label="Change how it was"
              tone="card"
              onPress={() =>
                router.push({ pathname: "/visit/[id]", params: { id: mine.visit.id } })
              }
              style={{ borderRadius: 18 }}
            />
          ) : same ? (
            <SameMeal meal={meal} entry={same} />
          ) : (
            <Button label="Add how it was" onPress={add} style={{ borderRadius: 18 }} />
          )}
          {meal && !whole.mine ? (
            <Button
              label="I wasn’t there"
              tone="card"
              disabled={busy}
              onPress={() =>
                confirm(
                  "You weren’t there?",
                  `This visit goes from your app, and you no longer show on it. ${nameFor(meal.personId)} can’t add you to it again. This can’t be undone.`,
                  "I wasn’t there",
                  () => run(() => leave(() => sayNotThere(meal))),
                )
              }
              style={{ borderRadius: 18 }}
            />
          ) : null}
        </MealDetails>
      ) : isLeaving ? null : (
        <View style={{ flex: 1, paddingTop: insets.top + 64 }}>
          {!isSignedIn ? (
            <ListsNeedAccount />
          ) : hasHeard ? (
            <Text accessibilityRole="header" weight={700} size={24} style={{ padding: 20 }}>
              You can’t see this visit any more
            </Text>
          ) : notHeard ? (
            <ListNotice problem={notHeard} onRetry={() => void refresh()} />
          ) : (
            <ActivityIndicator accessibilityLabel="Opening the visit" color={colours.muted} />
          )}
        </View>
      )}
      <View style={{ position: "absolute", left: 16, top: insets.top + 4 }}>
        <PictureButton label="Back" onPress={goBack}>
          <ChevronLeft size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
      {choices.length > 0 && !busy ? (
        <View style={{ position: "absolute", right: 16, top: insets.top + 4 }}>
          <PictureButton
            label={choices.length > 1 ? "More" : choices[0]!.text}
            onPress={() => choose(choices)}
          >
            <Ellipsis size={22} color={onPicture.ink} />
          </PictureButton>
        </View>
      ) : null}
      {reporting && group ? (
        <ReportSheet
          title={
            isAuthors(reporting)
              ? `Report ${nameFor(reporting.personId)}’s visit`
              : `Report what ${nameFor(reporting.personId)} added`
          }
          name={nameFor(reporting.personId)}
          what={{ personId: reporting.personId, entryId: reporting.id }}
          onClose={() => setReporting(undefined)}
          onSent={(isBlocked) => {
            const { personId } = reporting;
            const forget = async () => {
              forgetMeal(reporting);
              if (isBlocked) await leaveBehind(personId);
            };
            setReporting(undefined);
            setPicked(undefined);
            // Without its author's part there is no meal to stay on.
            run(isAuthors(reporting) ? () => leave(forget) : forget);
          }}
        />
      ) : null}
    </View>
  );
}

/** Your tags stay on a visit that leaves a meal, so those people see it as a meal of its own. */
function stillSeen({ visit }: Entry, sharers: Sharer[]) {
  const names = sharers.filter((one) => isSharedWith(visit, one)).map(nameOnPhone);
  return names.length > 0
    ? `${upToThree(names)} will still see it, as a visit of its own.`
    : undefined;
}
