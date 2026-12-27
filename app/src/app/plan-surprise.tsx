import { useLocalSearchParams, useRouter } from "expo-router";
import { CalendarDays, Clock, X } from "lucide-react-native";
import { type ReactNode, useEffect, useState } from "react";
import {
  AppState,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useProfile } from "../account";
import { isListOf, isRecord } from "../records";
import { setAlerts } from "../surprise-alerts";
import { messageFor, surpriseTitle, whenWords } from "../surprise-words";
import {
  changeSurprise,
  forgetPlanDraft,
  linkOf,
  longest,
  mostDaysAhead,
  onlyPlace,
  placeOf,
  planSurprise,
  readPlanDraft,
  readPlanned,
  savePlanDraft,
  startOf,
  type Surprise,
} from "../surprises";
import { useTheme } from "../theme";
import { daysAfter, timeName, ukToday } from "../uk-time";
import { Button, RoundButton } from "../ui/button";
import { ClueFields } from "../ui/clue-fields";
import { DaySheet } from "../ui/day-sheet";
import { Field } from "../ui/field";
import { isTyped, type PlaceChoice, PlacePicker, useChosenPlace } from "../ui/place-picker";
import { useNow } from "../ui/surprise-lines";
import { Text } from "../ui/text";
import { TimeSheet } from "../ui/time-sheet";
import { useAskBeforeClosing } from "../ui/unsaved";
import { useWork } from "../ui/work";

/** What the form holds, and what this phone keeps of it until the link is made. */
type Plan = {
  /** The place's page that it was started from. */
  placeId?: string;
  choice: PlaceChoice;
  guest: string;
  on?: string;
  at: string;
  meet: string;
  /** With the extra one last. */
  clues: string[];
};

const isText = (value: unknown): value is string => typeof value === "string";
const isPlan = (value: unknown): value is Plan =>
  isRecord(value) &&
  isRecord(value.choice) &&
  isText(value.choice.step) &&
  [value.guest, value.at, value.meet].every(isText) &&
  (value.on === undefined || isText(value.on)) &&
  isListOf(value.clues, isText) &&
  value.clues.length === 4;

function firstPlan(placeId?: string, id?: string): Plan {
  const known = id ? readPlanned().find((one) => one.id === id) : undefined;
  if (known) {
    const { place, guest, on, at, meet, clues, extra } = known;
    const choice: PlaceChoice = { step: "found", place: placeOf(place) };
    return { choice, guest, on, at, meet, clues: [...clues, extra] };
  }
  const kept: unknown = readPlanDraft();
  // One that was started from another place waits for that one.
  if (isPlan(kept) && (kept.placeId === placeId || !placeId)) return kept;
  return {
    placeId,
    choice: placeId ? { step: "saved", id: placeId } : { step: "search", text: "" },
    guest: "",
    at: "19:30",
    meet: "",
    clues: ["", "", "", ""],
  };
}

/** Plans a surprise dinner, or changes one that was planned. */
export default function PlanSurpriseScreen() {
  const { placeId, id } = useLocalSearchParams<{ placeId?: string; id?: string }>();
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isSignedIn = useProfile() !== undefined;
  const { busy, problem, run } = useWork();
  const [first] = useState(() => firstPlan(placeId, id));
  const [plan, setPlan] = useState(first);
  const [open, setOpen] = useState<"day" | "time">();
  const [isDone, setIsDone] = useState(false);
  const set = (more: Partial<Plan>) => setPlan((now) => ({ ...now, ...more }));
  const { choice, guest, on, at, meet, clues } = plan;
  const { place, missing: missingPlace } = useChosenPlace(choice);

  const isChanged = JSON.stringify(plan) !== JSON.stringify(first);
  const isKept = guest !== "" || on !== undefined || meet !== "" || clues.some(Boolean);
  const hasWork = !isDone && (id ? isChanged : isKept || isTyped(choice));
  const leave = useAskBeforeClosing(hasWork, {
    title: "Throw this away?",
    text: id
      ? "Your changes to this surprise will be gone."
      : "You haven’t made the link. What you wrote will be gone.",
    onThrow: id ? undefined : forgetPlanDraft,
  });
  const text = !id && hasWork ? JSON.stringify(plan) : undefined;
  useEffect(() => {
    if (!text) return;
    const keep = () => savePlanDraft(JSON.parse(text) as Plan);
    // Not at every letter.
    const timer = setTimeout(keep, 500);
    // This is the last the app hears before iOS may end it.
    const away = AppState.addEventListener("change", (state) => {
      if (state !== "active") keep();
    });
    return () => {
      clearTimeout(timer);
      away.remove();
    };
  }, [text]);

  const now = useNow();
  const last = daysAfter(ukToday(now), mostDaysAhead);
  const ahead = on ? startOf({ on, at }) - now : 0;
  const missing = missingPlace
    ? "Choose the place"
    : !guest.trim()
      ? "Say who it’s for"
      : !on
        ? "Choose a day"
        : ahead <= 0
          ? "Choose a later time"
          : ahead > mostDaysAhead * 24 * 3_600_000
            ? "Choose an earlier time"
            : !clues[0]?.trim()
              ? "Write the first clue"
              : undefined;

  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const save = () => {
    if (missing || !place || !on) return;
    const [one = "", two = "", three = "", extra = ""] = clues.map((clue) => clue.trim());
    const surprise: Surprise = {
      guest: guest.trim(),
      place: onlyPlace(place),
      on,
      at,
      meet: meet.trim() || "home",
      clues: [one, two, three],
      extra,
    };
    run(async () => {
      if (id) {
        await changeSurprise(id, surprise);
        setIsDone(true);
        leave();
        return close();
      }
      const made = await planSurprise(surprise);
      setIsDone(true);
      leave();
      const link = linkOf(made);
      // It can be shared again from the next screen, so nothing is lost if this doesn't open.
      if (link) {
        await Share.share({ message: messageFor(surprise.guest, link) }).catch(() => undefined);
      }
      router.replace({ pathname: "/planned/[id]", params: { id: made } });
      void setAlerts(true);
    });
  };

  // On iPhone the screen is a card that already starts below the status bar.
  const top = Platform.OS === "ios" ? 20 : insets.top + 12;
  const openSheet = (sheet: "day" | "time") => {
    Keyboard.dismiss();
    setOpen(sheet);
  };
  const when = on ? whenWords({ on, at }) : undefined;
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
            {id ? "Change the surprise" : surpriseTitle}
          </Text>
          <RoundButton label="Close" icon={X} onPress={close} />
        </View>
        <PlacePicker
          label="Where are you taking them?"
          choice={choice}
          onChoice={(next) => set({ choice: next })}
        />
        <Field
          label="Who’s it for?"
          value={guest}
          onChangeText={(next) => set({ guest: next })}
          placeholder="Their first name"
          autoCapitalize="words"
          maxLength={longest.guest}
        />
        <View style={styles.tiles}>
          <Tile
            label="When"
            value={when?.day ?? "Choose a day"}
            isEmpty={!when}
            onPress={() => openSheet("day")}
          >
            <CalendarDays size={20} color={colours.muted} />
          </Tile>
          <Tile label="Time" value={timeName(at)} onPress={() => openSheet("time")}>
            <Clock size={20} color={colours.muted} />
          </Tile>
        </View>
        <Field
          label="Where will you meet?"
          value={meet}
          onChangeText={(next) => set({ meet: next })}
          placeholder="Home"
          maxLength={longest.meet}
        />
        <ClueFields clues={clues} onClues={(next) => set({ clues: next })} />
        <Text size={15} colour={colours.muted}>
          Check what they can’t eat, then book the table yourself. The link stops working a week
          after dinner.
        </Text>
      </ScrollView>
      <View style={[styles.foot, { paddingBottom: insets.bottom + 8 }]}>
        {problem ? (
          <Text accessibilityRole="alert" weight={600}>
            {problem} What you wrote is still here.
          </Text>
        ) : isSignedIn ? null : (
          <Text size={15} colour={colours.muted}>
            You need an account to plan a surprise. You come back here after signing in.
          </Text>
        )}
        {isSignedIn ? (
          <Button
            label={
              busy
                ? id
                  ? "Saving…"
                  : "Making the link…"
                : (missing ?? (id ? "Save changes" : "Make the link"))
            }
            tone="ink"
            disabled={busy || missing !== undefined}
            onPress={save}
          />
        ) : (
          <Button
            label="Sign in or create an account"
            tone="ink"
            maxFontSizeMultiplier={1.3}
            onPress={() => router.push({ pathname: "/sign-in", params: { then: "back" } })}
          />
        )}
      </View>
      {open === "day" ? (
        <DaySheet
          day={on ?? ukToday(now)}
          until={last}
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
    </View>
  );
}

function Tile({
  label,
  value,
  isEmpty = false,
  onPress,
  children,
}: {
  label: string;
  value: string;
  isEmpty?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text size={14} colour={colours.muted}>
          {label}
        </Text>
        <Text weight={600} colour={isEmpty ? colours.accent : colours.ink}>
          {value}
        </Text>
      </View>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  // One above the other when large text leaves no room.
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: {
    flexGrow: 1,
    flexBasis: 140,
    minHeight: 64,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  foot: { gap: 12, paddingHorizontal: 20, paddingTop: 14 },
});
