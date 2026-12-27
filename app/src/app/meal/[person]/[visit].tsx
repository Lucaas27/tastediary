import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft, Ellipsis } from "lucide-react-native";
import { useCallback, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useProfile } from "../../../account";
import { nameOf } from "../../../list-places";
import { forgetMeal, groupAt, refreshMeals, sayNotThere, useMeals } from "../../../meals";
import { leaveBehind } from "../../../safety";
import { useSharing } from "../../../sharing";
import { onPicture, useTheme } from "../../../theme";
import { Button } from "../../../ui/button";
import { useConfirm } from "../../../ui/confirm";
import { useChoices } from "../../../ui/dots";
import { ListNotice } from "../../../ui/list-notice";
import { ListsNeedAccount } from "../../../ui/lists-need-account";
import { MealDetails } from "../../../ui/meal-details";
import { ReportSheet } from "../../../ui/report-sheet";
import { PictureButton } from "../../../ui/rim";
import { Text } from "../../../ui/text";
import { useWork, wordsFor } from "../../../ui/work";

/** A meal that someone tagged you in. */
export default function MealScreen() {
  const { person, visit } = useLocalSearchParams<{ person: string; visit: string }>();
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const confirm = useConfirm();
  const choose = useChoices();
  const isSignedIn = useProfile() !== undefined;
  const { meals, asOf } = useMeals();
  const sharers = useSharing().people;
  const { busy, problem: notDone, run } = useWork();
  const [notHeard, setNotHeard] = useState<string>();
  const [hasHeard, setHasHeard] = useState(false);
  const [isReporting, setIsReporting] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const meal = meals.find((one) => one.personId === person && one.id === visit);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const refresh = useCallback(async () => {
    try {
      await refreshMeals();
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

  const group = meal && groupAt(meal, sharers, asOf);
  const author = group && nameOf(group, person);
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      {meal && group ? (
        <MealDetails
          meal={meal}
          group={group}
          notice={
            notHeard ? (
              <ListNotice
                what="meal"
                problem={notHeard}
                asOf={asOf}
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
          <Button
            label="I wasn’t there"
            tone="card"
            disabled={busy}
            onPress={() =>
              confirm(
                "You weren’t there?",
                `This meal goes from your app, and you no longer show on it. ${author} can’t add you to it again. This can’t be undone.`,
                "I wasn’t there",
                () => run(() => leave(() => sayNotThere(meal))),
              )
            }
            style={{ borderRadius: 18 }}
          />
        </MealDetails>
      ) : isLeaving ? null : (
        <View style={{ flex: 1, paddingTop: insets.top + 64 }}>
          {!isSignedIn ? (
            <ListsNeedAccount />
          ) : hasHeard ? (
            <Text accessibilityRole="header" weight={700} size={24} style={{ padding: 20 }}>
              You can’t see this meal any more
            </Text>
          ) : notHeard ? (
            <ListNotice problem={notHeard} onRetry={() => void refresh()} />
          ) : (
            <ActivityIndicator accessibilityLabel="Opening the meal" color={colours.muted} />
          )}
        </View>
      )}
      <View style={{ position: "absolute", left: 16, top: insets.top + 4 }}>
        <PictureButton label="Back" onPress={goBack}>
          <ChevronLeft size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
      {meal && !busy ? (
        <View style={{ position: "absolute", right: 16, top: insets.top + 4 }}>
          <PictureButton
            label="Report this meal"
            onPress={() =>
              choose([{ text: "Report this meal", onPress: () => setIsReporting(true) }])
            }
          >
            <Ellipsis size={22} color={onPicture.ink} />
          </PictureButton>
        </View>
      ) : null}
      {isReporting && author ? (
        <ReportSheet
          title={`Report ${author}’s meal`}
          name={author}
          what={{ personId: person, entryId: visit }}
          onClose={() => setIsReporting(false)}
          onSent={(isBlocked) => {
            setIsReporting(false);
            run(() =>
              leave(async () => {
                forgetMeal({ personId: person, id: visit });
                if (isBlocked) await leaveBehind(person);
              }),
            );
          }}
        />
      ) : null}
    </View>
  );
}
