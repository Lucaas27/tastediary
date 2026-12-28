import { ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { clockName, dayNames, type When } from "../reminder";
import { useTheme } from "../theme";
import { Button } from "./button";
import { SettingsGroup } from "./settings-page";
import { Sheet } from "./sheet";
import { Text } from "./text";
import { TimeSheet } from "./time-sheet";

/** The day and time of the weekly reminder. Each choice counts straight away. */
export function WhenSheet({
  when,
  onWhen,
  onClose,
}: {
  when: When;
  onWhen: (when: When) => void;
  onClose: () => void;
}) {
  const [choosing, setChoosing] = useState<"day" | "time">();
  const stop = () => setChoosing(undefined);
  return (
    <Sheet
      title="When to remind you"
      about="Only in a week when you logged nothing. Your phone does it by itself, and we never hear of it."
      onClose={onClose}
      footer={<Button label="Done" height={52} onPress={onClose} style={{ borderRadius: 16 }} />}
    >
      <SettingsGroup>
        <ValueRow label="Day" value={dayNames[when.day] ?? ""} onPress={() => setChoosing("day")} />
        <ValueRow label="Time" value={clockName(when.time)} onPress={() => setChoosing("time")} />
      </SettingsGroup>
      {choosing === "day" ? (
        <WeekdaySheet day={when.day} onDay={(day) => onWhen({ ...when, day })} onClose={stop} />
      ) : null}
      {choosing === "time" ? (
        <TimeSheet time={when.time} onTime={(time) => onWhen({ ...when, time })} onClose={stop} />
      ) : null}
    </Sheet>
  );
}

/** What was chosen, and a way to change it. */
export function ValueRow({
  label,
  value,
  onPress,
}: {
  label: string;
  value: string;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
    >
      <Text weight={500}>{label}</Text>
      <View style={styles.value}>
        <Text weight={600} colour={colours.accent} style={{ flexShrink: 1, textAlign: "right" }}>
          {value}
        </Text>
        <ChevronRight size={18} color={colours.accent} />
      </View>
    </Pressable>
  );
}

/** The week as people here say it. */
const fromMonday = [1, 2, 3, 4, 5, 6, 0];

function WeekdaySheet({
  day,
  onDay,
  onClose,
}: {
  day: number;
  onDay: (day: number) => void;
  onClose: () => void;
}) {
  return (
    <Sheet title="Which day?" onClose={onClose}>
      <View style={styles.days}>
        {fromMonday.map((one) => (
          <Button
            key={one}
            label={dayNames[one] ?? ""}
            tone={one === day ? "accent" : "card"}
            selected={one === day}
            height={48}
            onPress={() => {
              onDay(one);
              onClose();
            }}
            style={styles.day}
          />
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 58,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  value: { flexShrink: 1, flexDirection: "row", alignItems: "center", gap: 4 },
  days: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  day: { flexGrow: 1, flexBasis: "46%", borderRadius: 14 },
});
