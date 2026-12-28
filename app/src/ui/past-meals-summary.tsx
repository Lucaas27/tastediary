import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { type ComponentRef, type ReactNode, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { spanOf } from "../past-meals";
import { countOf, monthName, toDate, today, useEntries } from "../places";
import { useTheme } from "../theme";
import { Button, RoundButton } from "./button";
import { MonthGrid } from "./month-grid";
import { DayOut } from "./month-view";
import { Photo } from "./photo";
import { Text } from "./text";

const monthOf = (day: string) => day.slice(0, 7);

/** What the diary has now, once instead of a card after each visit. `saved` are the visits' IDs. */
export function PastMealsSummary({
  saved,
  isPicking,
  onDiary,
  onMore,
  children,
}: {
  saved: string[];
  isPicking: boolean;
  onDiary: () => void;
  onMore: () => void;
  children?: ReactNode;
}) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const entries = useEntries();
  // The latest first, as in the diary.
  const added = entries.filter(({ visit }) => saved.includes(visit.id));
  const days = added.map(({ visit }) => visit.visitedOn);
  const newest = monthOf(days[0] ?? today());
  const oldest = monthOf(days.at(-1) ?? today());
  const [month, setMonth] = useState(newest);
  const first = toDate(`${month}-01`);
  const move = (by: number) => {
    const next = monthOf(today(new Date(first.getFullYear(), first.getMonth() + by, 1)));
    if (next >= oldest && next <= newest) setMonth(next);
  };
  const pictures = added.flatMap(({ visit, place }) =>
    visit.photos[0] ? [{ name: visit.photos[0], kind: place.kind }] : [],
  );
  // The latest goes in the middle, over the other two.
  const [middle, left, right] = pictures;
  const title = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    const timer = setTimeout(
      () => title.current && AccessibilityInfo.sendAccessibilityEvent(title.current, "focus"),
      400,
    );
    return () => clearTimeout(timer);
  }, []);
  const count = countOf(added.length, entries.length > added.length ? "more visit" : "visit");
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <ScrollView contentContainerStyle={styles.page}>
        {middle ? (
          <View style={styles.fan}>
            {left ? <Photo {...left} style={[styles.side, { marginRight: -14 }]} /> : null}
            <Photo
              {...middle}
              style={[styles.middle, { borderColor: colours.background, zIndex: 1 }]}
            />
            {right ? <Photo {...right} style={[styles.side, { marginLeft: -14 }]} /> : null}
          </View>
        ) : null}
        <View ref={title} accessible accessibilityRole="header" style={{ gap: 6 }}>
          <Text weight={600} size={28} style={styles.centred}>
            {`${count} in your diary`}
          </Text>
          {days.length > 0 ? (
            <Text colour={colours.muted} style={styles.centred}>
              {spanOf(days)}
            </Text>
          ) : null}
        </View>
        <View style={[styles.calendar, { backgroundColor: colours.card }]}>
          <View style={styles.month}>
            <Text accessibilityRole="header" weight={600} size={17} style={{ flex: 1 }}>
              {monthName(`${month}-01`)}
            </Text>
            {oldest < newest ? (
              <>
                <RoundButton
                  label="Previous month"
                  icon={ChevronLeft}
                  disabled={month <= oldest}
                  onPress={() => move(-1)}
                />
                <RoundButton
                  label="Next month"
                  icon={ChevronRight}
                  disabled={month >= newest}
                  onPress={() => move(1)}
                />
              </>
            ) : null}
          </View>
          <MonthGrid month={first} isLast={month >= newest} onMove={move}>
            {(day, date) => (
              <DayOut
                day={day}
                date={date}
                entries={entries.filter(({ visit }) => visit.visitedOn === day)}
              />
            )}
          </MonthGrid>
        </View>
        {children}
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 8 }}>
        <Button label="See your diary" onPress={onDiary} style={{ borderRadius: 18 }} />
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: isPicking }}
          disabled={isPicking}
          onPress={onMore}
          style={styles.more}
        >
          <Text weight={600} colour={colours.accent}>
            Add more photos
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, paddingTop: 36, gap: 20 },
  centred: { textAlign: "center" },
  fan: { flexDirection: "row", alignItems: "center", justifyContent: "center" },
  middle: { width: 104, height: 104, borderRadius: 52, borderWidth: 4 },
  side: { width: 76, height: 76, borderRadius: 38 },
  calendar: { borderRadius: 24, padding: 12 },
  month: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 6 },
  more: { minHeight: 48, alignItems: "center", justifyContent: "center" },
});
