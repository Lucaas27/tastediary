import { useLocalSearchParams, useRouter } from "expo-router";
import { Bookmark, MapPin, X } from "lucide-react-native";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { setPlanAlerts } from "../plan-alerts";
import {
  addSeenPlan,
  findPlan,
  isPlanGone,
  lookAtPlan,
  type PlanSeen,
  removePlan,
  stageOf,
  useOpenPlans,
} from "../plans";
import { countOf } from "../places";
import { shortDay } from "../plan-words";
import { saveSetting } from "../settings";
import { placeOf } from "../surprises";
import { onPicture, useTheme } from "../theme";
import { daysBetween, timeName, ukToday } from "../uk-time";
import { Button } from "../ui/button";
import { useConfirm } from "../ui/confirm";
import { KindPicture } from "../ui/kind-picture";
import { MessagePage } from "../ui/message-page";
import { openInMaps } from "../ui/place-actions";
import {
  PictureButton,
  PictureTitle,
  RimWithSeat,
  SideFact,
  StatusBarOverPicture,
  usePastPicture,
} from "../ui/rim";
import { useNow } from "../ui/surprise-lines";
import { Text } from "../ui/text";
import { wordsFor } from "../ui/work";

/**
 * Where the link to a planned visit leads, for whoever is invited. iOS opens it here with the code still
 * after the #, or a link of the app's own does, with `?code=`. The diary opens one by its ID here.
 */
export default function PlanScreen() {
  const {
    code,
    id,
    "#": afterHash,
  } = useLocalSearchParams<{ code?: string | string[]; id?: string; "#"?: string }>();
  // Before the first screen underneath offers to sign in, which would cover the invitation. That one
  // does so in an ordinary effect, and those all come after this.
  useLayoutEffect(() => saveSetting("sign-in-offered", "yes"), []);
  if (id) return <Added id={id} />;
  const one = typeof code === "string" ? code : (afterHash ?? "");
  // Another link starts afresh.
  return <FromLink key={one} code={one} />;
}

function useClose() {
  const router = useRouter();
  return () => (router.canGoBack() ? router.back() : router.replace("/"));
}

const Gone = () => (
  <MessagePage
    title="This invitation doesn’t work any more"
    text="The day may be over, or the plan may have changed. Ask whoever sent it to you."
    no={{ label: "Close", onPress: useClose() }}
  />
);

/** One that is in this diary already. */
function Added({ id }: { id: string }) {
  const plan = useOpenPlans().find((one) => one.id === id);
  // Keeps the page as it was while it slides away after being removed.
  const [last, setLast] = useState(plan);
  if (plan && plan !== last) setLast(plan);
  const shown = plan ?? last;
  return shown ? <Invitation seen={{ from: "", ...shown }} /> : <Gone />;
}

function FromLink({ code }: { code: string }) {
  const [seen, setSeen] = useState<PlanSeen>();
  const [isGone, setIsGone] = useState(!code);
  const [problem, setProblem] = useState<string>();
  const close = useClose();
  const look = useCallback(() => {
    if (!code) return;
    lookAtPlan(code).then(setSeen, (error: unknown) => {
      if (isPlanGone(error)) setIsGone(true);
      else setProblem(wordsFor(error));
    });
  }, [code]);
  useEffect(look, [look]);

  if (isGone) return <Gone />;
  if (seen) return <Invitation seen={seen} onAdd={() => addSeenPlan(seen, code)} />;
  if (!problem) return <MessagePage title="Opening your invitation…" />;
  return (
    <MessagePage
      title="Your invitation didn’t open"
      text={problem}
      no={{ label: "Not now", onPress: close }}
    >
      <Button
        label="Try again"
        onPress={() => {
          setProblem(undefined);
          look();
        }}
        style={styles.button}
      />
    </MessagePage>
  );
}

function Invitation({
  seen,
  onAdd,
}: {
  seen: Pick<PlanSeen, "id" | "from" | "place" | "on" | "at">;
  /** Only for one that came from a link. */
  onAdd?: () => void;
}) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const confirm = useConfirm();
  const close = useClose();
  // A long title takes two lines when text is large.
  const height = insets.top + (useWindowDimensions().fontScale > 1.3 ? 370 : 310);
  const { isPast, onScroll } = usePastPicture(height);
  const now = useNow();
  useOpenPlans();
  const mine = findPlan(seen.id);
  const isSender = mine !== undefined && mine.from === undefined;
  const place = placeOf(seen.place);
  const days = daysBetween(ukToday(now), seen.on);
  const isOver = stageOf({ people: [], ...seen }, now) !== "ahead";

  const add = () => {
    try {
      onAdd?.();
    } catch (error) {
      console.error(error);
      Alert.alert("That didn’t work", "The plan isn’t in your diary yet, so try again.");
      return;
    }
    close();
    void setPlanAlerts(true);
  };
  const remove = () =>
    confirm(
      "Remove this plan?",
      `It leaves your diary. ${seen.from || "Whoever sent it"} still has it.`,
      "Remove",
      () => {
        removePlan(seen.id);
        close();
      },
    );

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={isPast} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        contentContainerStyle={{ paddingBottom: 24 }}
      >
        <RimWithSeat
          height={height}
          picture={<KindPicture kind={place.kind} top={insets.top - 42} scale={1.1} />}
          colour={colours.highlight}
          seat={
            <View
              accessibilityElementsHidden
              style={[styles.mark, { backgroundColor: colours.highlight }]}
            >
              <Bookmark size={38} color={colours.onHighlight} strokeWidth={2.5} />
            </View>
          }
          left={<SideFact label="When" value={shortDay(seen.on)} />}
          right={<SideFact end label="Time" value={timeName(seen.at)} />}
        >
          <PictureTitle title={place.name} text={place.address} />
        </RimWithSeat>
        <View style={styles.words}>
          <Text weight={600} size={20} style={styles.middle}>
            {isSender ? "This is what they see" : `${seen.from || "A friend"} wants to go with you`}
          </Text>
          <Text colour={colours.muted} style={styles.middle}>
            {isOver ? "How was it?" : days > 0 ? `${countOf(days, "day")} to go` : "It’s today"}
          </Text>
        </View>
      </ScrollView>
      <View style={[styles.foot, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        {mine === undefined && onAdd ? (
          <Button label="Add to my diary" onPress={add} style={styles.button} />
        ) : (
          <>
            <Button
              label="Open in Maps"
              icon={MapPin}
              tone="card"
              onPress={() => void openInMaps(place)}
              style={styles.button}
            />
            {mine && !isSender ? (
              <Pressable accessibilityRole="button" onPress={remove} style={styles.remove}>
                <Text weight={600} colour={colours.muted}>
                  Remove from my diary
                </Text>
              </Pressable>
            ) : null}
          </>
        )}
      </View>
      <View style={[styles.top, { top: insets.top + 4 }]}>
        <PictureButton label="Close" onPress={close}>
          <X size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { width: 92, height: 92, borderRadius: 46, alignItems: "center", justifyContent: "center" },
  words: { gap: 4, paddingHorizontal: 20, paddingTop: 8 },
  middle: { textAlign: "center" },
  foot: { gap: 4, paddingHorizontal: 20, paddingTop: 12 },
  button: { borderRadius: 18 },
  remove: { minHeight: 48, justifyContent: "center", alignSelf: "center" },
  top: { position: "absolute", left: 16 },
});
