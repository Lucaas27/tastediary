import { useRouter } from "expo-router";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { planTitle } from "../plan-words";
import { lastPlanDay, useOpenPlans } from "../plans";
import { countOf, dayName, type Entry, monthName, toDate, today, useEntries } from "../places";
import { onPicture, useTheme } from "../theme";
import { Button, RoundButton } from "./button";
import { SmallEntryRow } from "./entry-row";
import { MonthGrid, seventh } from "./month-grid";
import { Photo } from "./photo";
import { PlanRow } from "./plan-lines";
import { StatusBarOverPicture } from "./rim";
import { Text } from "./text";

/** The first seven characters of a day, "2026-12", name its month. */
const monthOf = (day: string) => day.slice(0, 7);

/** A calendar with your photos on the days you went out, and ahead to those that you plan. */
export function MonthView() {
  const [month, setMonth] = useState(() => monthOf(today()));
  const [tapped, setTapped] = useState<string>();
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const entries = useEntries();
  const inMonth = entries.filter(({ visit }) => monthOf(visit.visitedOn) === month);
  const planned = useOpenPlans().filter(({ on }) => monthOf(on) === month);
  const onDay = (day: string) => inMonth.filter(({ visit }) => visit.visitedOn === day);
  const plansOn = (day: string) => planned.filter(({ on }) => on === day);
  const lastDay = lastPlanDay();
  const mayPlan = (day: string) => day >= today() && day <= lastDay;
  const hasAny = (day: string) => onDay(day).length + plansOn(day).length > 0;
  // The latest day out, or the next one planned, until you tap another.
  const chosen =
    tapped && monthOf(tapped) === month && (hasAny(tapped) || mayPlan(tapped))
      ? tapped
      : (inMonth[0]?.visit.visitedOn ?? planned[0]?.on);
  const first = toDate(`${month}-01`);
  const move = (by: number) =>
    setMonth(monthOf(today(new Date(first.getFullYear(), first.getMonth() + by, 1))));
  const thisMonth = monthOf(today());
  const lastMonth = monthOf(lastDay);
  const isAhead = month > thisMonth;
  const counts = [
    (inMonth.length > 0 || (!isAhead && planned.length === 0)) && countOf(inMonth.length, "visit"),
    (planned.length > 0 || isAhead) && countOf(planned.length, "plan"),
  ].filter((count) => count !== false);
  return (
    <>
      <StatusBarOverPicture isPast />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          // Below the switch between list, month and map.
          paddingTop: insets.top + 66,
          paddingHorizontal: 20,
          paddingBottom: 32,
        }}
      >
        <View style={styles.header}>
          <View accessibilityLiveRegion="polite" style={{ flex: 1 }}>
            <Text accessibilityRole="header" weight={600} size={24}>
              {monthName(`${month}-01`)}
            </Text>
            <Text size={15} colour={colours.muted}>
              {counts.join(", ")}
            </Text>
          </View>
          {month === thisMonth ? null : (
            <Button
              label="Today"
              tone="card"
              height={44}
              maxFontSizeMultiplier={1.2}
              onPress={() => setMonth(thisMonth)}
              style={{ paddingHorizontal: 14 }}
            />
          )}
          <RoundButton label="Previous month" icon={ChevronLeft} onPress={() => move(-1)} />
          <RoundButton
            label="Next month"
            icon={ChevronRight}
            disabled={month >= lastMonth}
            onPress={() => move(1)}
          />
        </View>
        <MonthGrid month={first} isLast={month >= lastMonth} onMove={move}>
          {(day, date) => (
            <DayOut
              day={day}
              date={date}
              entries={onDay(day)}
              plans={plansOn(day).length}
              isOpen={mayPlan(day)}
              selected={day === chosen}
              onPress={() => setTapped(day)}
            />
          )}
        </MonthGrid>
        {chosen ? (
          <View style={{ marginTop: 24, gap: 14 }}>
            <Text accessibilityRole="header" weight={600} size={20}>
              {dayName(chosen)}
            </Text>
            {onDay(chosen).map((entry) => (
              <SmallEntryRow key={entry.visit.id} entry={entry} />
            ))}
            {plansOn(chosen).map((plan) => (
              <PlanRow key={plan.id} plan={plan} />
            ))}
            {hasAny(chosen) ? null : (
              <>
                <Text colour={colours.muted}>Nothing planned.</Text>
                <Button
                  label={planTitle}
                  icon={CalendarDays}
                  tone="soft"
                  onPress={() => router.push({ pathname: "/plan-visit", params: { on: chosen } })}
                  style={{ borderRadius: 18 }}
                />
              </>
            )}
          </View>
        ) : (
          <Text colour={colours.muted} style={{ marginTop: 24, textAlign: "center" }}>
            {isAhead ? "Tap a day to plan a visit." : "Nothing logged this month."}
          </Text>
        )}
      </ScrollView>
    </>
  );
}

/** One day of a month, with a photo on it if there were visits, and a dashed line if there is a plan. */
export function DayOut({
  day,
  date,
  entries,
  plans = 0,
  isOpen = false,
  selected = false,
  onPress,
}: {
  day: string;
  date: number;
  entries: Entry[];
  /** How many visits are planned. */
  plans?: number;
  /** Can be tapped without anything on it. */
  isOpen?: boolean;
  selected?: boolean;
  /** Without it, it only shows the day. */
  onPress?: () => void;
}) {
  const { colours } = useTheme();
  const count = entries.length;
  const dashed = plans > 0 && { ...styles.dashed, borderColor: colours.highlight };
  if (count === 0 && (plans > 0 || isOpen)) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[dayName(day), plans > 0 && countOf(plans, "plan")]
          .filter(Boolean)
          .join(", ")}
        accessibilityState={{ selected }}
        onPress={onPress}
        style={styles.day}
      >
        <View style={[styles.ring, { borderColor: selected ? colours.accent : "transparent" }]}>
          <View style={[styles.mark, dashed]}>
            <Text
              weight={plans > 0 ? 600 : undefined}
              colour={plans > 0 ? colours.ink : colours.muted}
              maxFontSizeMultiplier={1.2}
            >
              {date}
            </Text>
          </View>
        </View>
      </Pressable>
    );
  }
  if (count === 0) {
    return (
      <View style={styles.day}>
        <Text
          colour={colours.muted}
          maxFontSizeMultiplier={1.2}
          style={{ opacity: day > today() ? 0.45 : 1 }}
        >
          {date}
        </Text>
      </View>
    );
  }
  const pictured = entries.find(({ visit }) => visit.photos.length > 0);
  const photo = pictured?.visit.photos[0];
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : "text"}
      accessibilityLabel={[
        dayName(day),
        countOf(count, "visit"),
        ...(plans > 0 ? [countOf(plans, "plan")] : []),
      ].join(", ")}
      accessibilityState={onPress && { selected }}
      disabled={!onPress}
      onPress={onPress}
      style={styles.day}
    >
      <View style={[styles.ring, { borderColor: selected ? colours.accent : "transparent" }]}>
        <View style={[styles.mark, { backgroundColor: colours.accent }, dashed]}>
          {photo ? (
            <>
              <Photo name={photo} kind={pictured?.place.kind} style={StyleSheet.absoluteFill} />
              <View style={[StyleSheet.absoluteFill, styles.shade]} />
            </>
          ) : null}
          <Text
            weight={600}
            colour={photo ? onPicture.ink : colours.onAccent}
            maxFontSizeMultiplier={1.2}
          >
            {date}
          </Text>
        </View>
      </View>
      {count > 1 ? (
        <View
          style={[
            styles.count,
            { backgroundColor: colours.accent, borderColor: colours.background },
          ]}
        >
          <Text weight={600} size={13} colour={colours.onAccent} maxFontSizeMultiplier={1}>
            {count}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 24, marginBottom: 10 },
  day: { width: seventh, height: 62, alignItems: "center", justifyContent: "center" },
  ring: { width: "100%", height: 60, borderWidth: 2.5, borderRadius: 18, padding: 2 },
  mark: {
    flex: 1,
    borderRadius: 14,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  dashed: { borderWidth: 2, borderStyle: "dashed" },
  // Keeps the number readable on a bright photo.
  shade: { backgroundColor: "rgba(12, 15, 24, 0.38)" },
  count: {
    position: "absolute",
    right: -3,
    top: -4,
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2.5,
    alignItems: "center",
    justifyContent: "center",
  },
});
