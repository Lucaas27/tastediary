import { useRouter } from "expo-router";
import { CalendarDays, ChevronRight } from "lucide-react-native";
import { Alert, Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import {
  howWas,
  plannedFor,
  plannedRow,
  planLine,
  planTitle,
  seePlan,
  unratedRow,
} from "../plan-words";
import { type Plan, removePlan, stageOf, useOpenPlans } from "../plans";
import { type PlaceInfo, samePlace } from "../places";
import { placeOf } from "../surprises";
import { useTheme } from "../theme";
import { withOtherIds } from "../uk-places";
import { ukToday } from "../uk-time";
import { Button } from "./button";
import { Drawing } from "./drawing";
import { TextButton } from "./place-search";
import { DiaryLine, useNow } from "./surprise-lines";
import { Text } from "./text";
import { WantMark } from "./want-mark";

/** Opens one of your own to change it, and somebody else's as they sent it. */
function useOpenPlan() {
  const router = useRouter();
  return ({ id, from }: Plan) =>
    router.push(
      from === undefined
        ? { pathname: "/plan-visit", params: { id } }
        : { pathname: "/plan", params: { id } },
    );
}

function useAddScore() {
  const router = useRouter();
  return ({ id }: Plan) => router.push({ pathname: "/log", params: { plan: id } });
}

/** "We didn’t go" is no reason to lose it: they may go another day. */
function useDidNotGo() {
  const router = useRouter();
  const { isDark } = useTheme();
  return ({ id, place }: Plan) =>
    Alert.alert(
      "Go another day?",
      `Pick another day for ${place.name}, or remove the plan.`,
      [
        {
          text: "Pick another day",
          onPress: () => router.push({ pathname: "/plan-visit", params: { id, another: "yes" } }),
        },
        { text: "Remove the plan", style: "destructive", onPress: () => removePlan(id) },
        { text: "Cancel", style: "cancel" },
      ],
      { userInterfaceStyle: isDark ? "dark" : "light" },
    );
}

/** On a place's page and under the map: a way to plan going there, or the plan that there is. */
export function PlanVisit({
  place,
  start,
  isShort = false,
  height,
  style,
}: {
  place: PlaceInfo;
  /** How the form finds the place: by its ID in the diary, or as a real place that isn't there. */
  start: { placeId?: string; overtureId?: string };
  /** For beside other buttons, where there is no room to say it in full. */
  isShort?: boolean;
  height?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const router = useRouter();
  const openPlan = useOpenPlan();
  const now = useNow();
  const plan = useOpenPlans().find(
    (one) => stageOf(one, now) === "ahead" && samePlace(withOtherIds(placeOf(one.place)), place),
  );
  return (
    <Button
      label={plan ? seePlan : isShort ? "Plan" : planTitle}
      accessibilityLabel={plan ? `${seePlan}. ${plannedFor(plan, now)}` : planTitle}
      icon={CalendarDays}
      tone="soft"
      height={height}
      onPress={() =>
        plan ? openPlan(plan) : router.push({ pathname: "/plan-visit", params: start })
      }
      style={style}
    />
  );
}

/** At the top of the diary: each visit that is planned, and for a week after its day, how it was. */
export function DiaryPlans() {
  const plans = useOpenPlans();
  const openPlan = useOpenPlan();
  const now = useNow();
  return (
    <>
      {plans
        .filter((plan) => stageOf(plan, now) === "asking")
        .map((plan) => (
          <HowWasIt key={plan.id} plan={plan} />
        ))}
      {plans
        .filter((plan) => stageOf(plan, now) === "ahead")
        .map((plan) => (
          <DiaryLine
            key={plan.id}
            isInset
            icon={CalendarDays}
            text={planLine(plan, now)}
            onPress={() => openPlan(plan)}
          />
        ))}
    </>
  );
}

function HowWasIt({ plan }: { plan: Plan }) {
  const { colours } = useTheme();
  const addScore = useAddScore();
  const didNotGo = useDidNotGo();
  return (
    <View style={[styles.card, { backgroundColor: colours.card }]}>
      <View style={styles.question}>
        <CalendarDays size={20} color={colours.highlight} />
        <Text weight={600} style={{ flex: 1 }}>
          {howWas(plan)}
        </Text>
      </View>
      <View style={styles.answers}>
        <Button
          label="Add your score"
          accessibilityLabel={`Add your score for ${plan.place.name}`}
          height={46}
          onPress={() => addScore(plan)}
          style={styles.answer}
        />
        <Button
          label="We didn’t go"
          accessibilityLabel={`We didn’t go to ${plan.place.name}`}
          tone="float"
          height={46}
          onPress={() => didNotGo(plan)}
          style={styles.answer}
        />
      </View>
    </View>
  );
}

/** In the calendar, under its day. Once the day is over, it asks how it was. */
export function PlanRow({ plan }: { plan: Plan }) {
  const { colours } = useTheme();
  const openPlan = useOpenPlan();
  const addScore = useAddScore();
  const didNotGo = useDidNotGo();
  const isAhead = plan.on >= ukToday();
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        onPress={() => (isAhead ? openPlan(plan) : addScore(plan))}
        style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
      >
        <Drawing kind={placeOf(plan.place).kind} style={styles.picture} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text weight={600} size={18}>
            {plan.place.name}
          </Text>
          <Text size={15} colour={colours.muted}>
            {isAhead ? plannedRow(plan) : unratedRow(plan)}
          </Text>
        </View>
        {isAhead ? (
          <View accessibilityElementsHidden>
            <WantMark size={44} />
          </View>
        ) : (
          <ChevronRight size={20} color={colours.muted} />
        )}
      </Pressable>
      {isAhead ? null : (
        <View style={styles.under}>
          <TextButton
            label="We didn’t go"
            accessibilityLabel={`We didn’t go to ${plan.place.name}`}
            onPress={() => didNotGo(plan)}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 20,
    marginTop: 14,
    marginBottom: 6,
    borderRadius: 24,
    padding: 16,
    gap: 14,
  },
  question: { flexDirection: "row", alignItems: "center", gap: 12 },
  answers: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  answer: { flexGrow: 1, borderRadius: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 14 },
  picture: { width: 64, height: 64, borderRadius: 16 },
  // In line with the words above it.
  under: { marginLeft: 78, alignSelf: "flex-start" },
});
