import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { dayName, toDate, today } from "../places";
import { useTheme } from "../theme";
import { Button, RoundButton } from "./button";
import { MonthGrid, seventh } from "./month-grid";
import { Sheet } from "./sheet";
import { Text } from "./text";

/**
 * Pick the day of a visit. Days still to come can't be picked. With `until`, it is for a day from today
 * up to that one instead.
 */
export function DaySheet({
  day,
  until,
  onDay,
  onClose,
}: {
  day: string;
  until?: string;
  onDay: (day: string) => void;
  onClose: () => void;
}) {
  const [month, setMonth] = useState(() => {
    const date = toDate(day);
    return new Date(date.getFullYear(), date.getMonth(), 1);
  });
  const { colours } = useTheme();
  const now = toDate(today());
  const year = month.getFullYear();
  const index = month.getMonth();
  const isThisMonth = year === now.getFullYear() && index === now.getMonth();
  const end = until ? toDate(until) : now;
  const isLast = year === end.getFullYear() && index === end.getMonth();
  const isFirst = until !== undefined && isThisMonth;
  const move = (by: number) => {
    if (!(isFirst && by < 0)) setMonth(new Date(year, index + by, 1));
  };
  const pick = (next: string) => {
    onDay(next);
    onClose();
  };
  const beside = (days: number) =>
    today(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));
  return (
    <Sheet title={until ? "When is it?" : "When was it?"} onClose={onClose}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {[
          { label: "Today", value: today() },
          until
            ? { label: "Tomorrow", value: beside(1) }
            : { label: "Yesterday", value: beside(-1) },
        ].map(({ label, value }) => (
          <Button
            key={label}
            label={label}
            tone={value === day ? "accent" : "card"}
            selected={value === day}
            height={48}
            onPress={() => pick(value)}
            style={{ flex: 1, borderRadius: 14 }}
          />
        ))}
      </View>
      <View style={styles.month}>
        <Text accessibilityLiveRegion="polite" weight={600} size={17} style={{ flex: 1 }}>
          {month.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}
        </Text>
        <RoundButton
          label="Previous month"
          icon={ChevronLeft}
          disabled={isFirst}
          onPress={() => move(-1)}
        />
        <RoundButton
          label="Next month"
          icon={ChevronRight}
          disabled={isLast}
          onPress={() => move(1)}
        />
      </View>
      <MonthGrid month={month} isLast={isLast} onMove={move} steadyRow={dayHeight}>
        {(value, date) => {
          const selected = value === day;
          const disabled = until ? value < today() || value > until : value > today();
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={dayName(value)}
              accessibilityState={{ selected, disabled }}
              disabled={disabled}
              onPress={() => pick(value)}
              style={styles.day}
            >
              <View
                style={[styles.mark, selected ? { backgroundColor: colours.accent } : undefined]}
              >
                <Text
                  weight={selected ? 700 : 500}
                  colour={selected ? colours.onAccent : disabled ? colours.muted : colours.ink}
                  style={{ opacity: disabled ? 0.45 : 1 }}
                  maxFontSizeMultiplier={1.2}
                >
                  {date}
                </Text>
              </View>
            </Pressable>
          );
        }}
      </MonthGrid>
    </Sheet>
  );
}

const dayHeight = 46;

const styles = StyleSheet.create({
  month: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
  day: { width: seventh, height: dayHeight, alignItems: "center", justifyContent: "center" },
  mark: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});
