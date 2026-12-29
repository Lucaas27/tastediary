import { useLocalSearchParams, useRouter } from "expo-router";
import { CalendarDays, Clock, UsersRound, X } from "lucide-react-native";
import { useState } from "react";
import { Keyboard, Platform, Pressable, ScrollView, Share, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useProfile } from "../account";
import { setPlanAlerts } from "../plan-alerts";
import { invitees, planMessage, planTitle, shortDay } from "../plan-words";
import { findPlan, lastPlanDay, makePlanLink, removePlan, savePlan } from "../plans";
import { listed } from "../places";
import { onlyPlace, placeOf, startOf } from "../surprises";
import { useTheme } from "../theme";
import { timeName, ukToday } from "../uk-time";
import { Button, RoundButton } from "../ui/button";
import { useConfirm } from "../ui/confirm";
import { DaySheet } from "../ui/day-sheet";
import { FormTile } from "../ui/form-tile";
import { PeopleSheet } from "../ui/people-sheet";
import {
  choiceFromMap,
  isTyped,
  type PlaceChoice,
  PlacePicker,
  useChosenPlace,
} from "../ui/place-picker";
import { useNow } from "../ui/surprise-lines";
import { Text } from "../ui/text";
import { TimeSheet } from "../ui/time-sheet";
import { useAskBeforeClosing } from "../ui/unsaved";
import { useWork } from "../ui/work";

type Written = { choice: PlaceChoice; on?: string; at: string; people: string[] };
type Start = {
  /** Starts at a place on this phone. */
  placeId?: string;
  /** Starts at a real place that isn't in the diary, such as one tapped on the map. */
  overtureId?: string;
  /** Starts with a day from the calendar. */
  on?: string;
  /** Changes this one. */
  id?: string;
  /** With `id`, for when they didn't go: asks for another day. */
  another?: "yes";
};

function firstWritten({ placeId, overtureId, on, id, another }: Start): Written {
  const plan = findPlan(id);
  if (plan) {
    return {
      choice: { step: "found", place: placeOf(plan.place) },
      on: another ? undefined : plan.on,
      at: plan.at,
      people: plan.people,
    };
  }
  return {
    choice: placeId
      ? { step: "saved", id: placeId }
      : overtureId
        ? choiceFromMap(overtureId)
        : { step: "search", text: "" },
    on: on && on >= ukToday() && on <= lastPlanDay() ? on : undefined,
    at: "19:30",
    people: [],
  };
}

/** Plans a visit, or changes one. Saving works without an account, and sending someone a link needs one. */
export default function PlanVisitScreen() {
  const start = useLocalSearchParams<Start>();
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const confirm = useConfirm();
  const isSignedIn = useProfile() !== undefined;
  const { busy, problem, run } = useWork();
  /** What is saved already, to know whether anything would be lost. */
  const [kept, setKept] = useState(() => firstWritten(start));
  const [written, setWritten] = useState(kept);
  const [id, setId] = useState(() => findPlan(start.id)?.id);
  const [open, setOpen] = useState<"day" | "time" | "people">();
  const [isOver, setIsOver] = useState(false);
  const set = (more: Partial<Written>) => setWritten((now) => ({ ...now, ...more }));
  const { choice, on, at, people } = written;
  const { place, missing: missingPlace } = useChosenPlace(choice);
  const now = useNow();

  const isChanged = JSON.stringify(written) !== JSON.stringify(kept);
  // A place that was only looked for is no loss.
  const hasWork =
    !isOver && isChanged && (id !== undefined || isTyped(choice) || people.length > 0);
  const leave = useAskBeforeClosing(hasWork, {
    title: "Throw this away?",
    text: id ? "Your changes to this plan will be gone." : "You haven’t saved this plan yet.",
  });

  const missing = missingPlace
    ? choice.step === "hand" && choice.name.trim()
      ? missingPlace
      : "Choose the place"
    : !on
      ? "Choose a day"
      : startOf({ on, at }) <= now
        ? "Choose a later time"
        : undefined;
  const invited = invitees(people);
  const invites = people.length > 0 && isSignedIn;
  const isPlanned = id !== undefined;
  const label = !isPlanned
    ? invites
      ? `Save and invite ${invited}`
      : "Save the plan"
    : "Save changes";

  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const finish = () => {
    setIsOver(true);
    leave();
    close();
    void setPlanAlerts(true);
  };
  /** On this phone first, so that nothing is lost if the link can't be made. */
  const keep = () => {
    if (missing || !place || !on) return undefined;
    const saved = savePlan({ place: onlyPlace(place), on, at, people }, id);
    setId(saved);
    setKept(written);
    return saved;
  };
  const invite = async (saved: string) => {
    const link = await makePlanLink(saved);
    const plan = findPlan(saved);
    // It can be sent again from the plan, so nothing is lost if this doesn't open.
    if (plan) await Share.share({ message: planMessage(plan, link) }).catch(() => undefined);
    finish();
  };
  const save = () =>
    run(async () => {
      const saved = keep();
      if (!saved) return;
      if (!isPlanned && invites) await invite(saved);
      else finish();
    });
  const send = () =>
    run(async () => {
      const saved = isChanged ? keep() : id;
      if (saved) await invite(saved);
    });
  const cancel = () =>
    confirm(
      "Cancel this plan?",
      "It leaves your diary. If you sent someone a link to it, the link stops working and the plan leaves their diary too.",
      "Cancel the plan",
      () => {
        if (id) removePlan(id);
        finish();
      },
      "Keep it",
    );

  const openSheet = (sheet: "day" | "time" | "people") => {
    Keyboard.dismiss();
    setOpen(sheet);
  };
  // On iPhone the screen is a card that already starts below the status bar.
  const top = Platform.OS === "ios" ? 20 : insets.top + 12;
  const who = `The link is for ${listed(people)}, and shows the place, day and time.`;
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: top, padding: 20, gap: 24 }}
      >
        <View style={styles.head}>
          <Text accessibilityRole="header" weight={700} size={28} style={{ flex: 1 }}>
            {start.another ? "Pick another day" : isPlanned ? "Change the plan" : planTitle}
          </Text>
          <RoundButton label="Close" icon={X} onPress={close} />
        </View>
        <PlacePicker
          label="Where are you going?"
          choice={choice}
          wantsFirst
          onChoice={(next) => set({ choice: next })}
        />
        <View style={{ gap: 10 }}>
          <View style={styles.tiles}>
            <FormTile
              label="When"
              value={on ? shortDay(on) : "Choose a day"}
              icon={CalendarDays}
              isEmpty={!on}
              onPress={() => openSheet("day")}
            />
            <FormTile
              label="Time"
              value={timeName(at)}
              icon={Clock}
              onPress={() => openSheet("time")}
            />
          </View>
          <FormTile
            label="With"
            value={people.length > 0 ? listed(people) : "Add people"}
            icon={UsersRound}
            isEmpty={people.length === 0}
            onPress={() => openSheet("people")}
          />
        </View>
        <Text size={15} colour={colours.muted}>
          {`Book the table yourself.${invites ? ` ${who}` : ""}`}
        </Text>
        {people.length > 0 && !isSignedIn ? (
          <View style={{ gap: 4 }}>
            <Text size={15} colour={colours.muted}>
              {`To send ${invited} a link, you need an account. You can also save the plan without one.`}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push({ pathname: "/sign-in", params: { then: "back" } })}
              style={styles.link}
            >
              <Text weight={600} colour={colours.accent}>
                Sign in or create an account
              </Text>
            </Pressable>
          </View>
        ) : null}
        {isPlanned ? (
          <Pressable accessibilityRole="button" onPress={cancel} style={styles.cancel}>
            <Text weight={600} colour={colours.muted}>
              Cancel this plan
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
      <View style={[styles.foot, { paddingBottom: insets.bottom + 8 }]}>
        {problem ? (
          <Text accessibilityRole="alert" weight={600}>
            {isPlanned ? `${problem} The plan is saved.` : problem}
          </Text>
        ) : null}
        {isPlanned && invites ? (
          <Button
            label={`Send ${invited} the link`}
            tone={isChanged ? "card" : "ink"}
            disabled={busy || missing !== undefined}
            onPress={send}
          />
        ) : null}
        {!isPlanned || isChanged || !invites ? (
          <Button
            label={busy ? "Saving…" : (missing ?? label)}
            tone="ink"
            disabled={busy || missing !== undefined || (isPlanned && !isChanged)}
            onPress={save}
          />
        ) : null}
      </View>
      {open === "day" ? (
        <DaySheet
          day={on ?? ukToday(now)}
          until={lastPlanDay(now)}
          onDay={(next) => set({ on: next })}
          onClose={() => setOpen(undefined)}
        />
      ) : null}
      {open === "time" ? (
        <TimeSheet
          time={at}
          onTime={(next) => set({ at: next })}
          onClose={() => setOpen(undefined)}
        />
      ) : null}
      {open === "people" ? (
        <PeopleSheet
          title="Who’s going?"
          people={people}
          who="Only you see these names. A link never shows who else is going."
          onPeople={(next) => set({ people: next })}
          onClose={() => setOpen(undefined)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  // One above the other when large text leaves no room.
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  link: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  cancel: { minHeight: 44, justifyContent: "center", alignSelf: "center" },
  foot: { gap: 12, paddingHorizontal: 20, paddingTop: 14 },
});
