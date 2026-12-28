import { StyleSheet, View } from "react-native";
import { timeName } from "../uk-time";
import { Button } from "./button";
import { Sheet } from "./sheet";

const two = (value: number) => String(value).padStart(2, "0");
/** From breakfast to a late dinner. */
const hours = Array.from({ length: 16 }, (_, index) => two(index + 8));
const quarters = ["00", "15", "30", "45"];

/** Pick a time for a meal or the weekly reminder, to the nearest quarter of an hour: first the hour, then the quarter. */
export function TimeSheet({
  time,
  onTime,
  onClose,
}: {
  /** Like 19:30. */
  time: string;
  onTime: (time: string) => void;
  onClose: () => void;
}) {
  const [hour = "19", quarter = "30"] = time.split(":");
  const chip = (option: string, isPicked: boolean) => (
    <Button
      key={option}
      label={timeName(option)}
      tone={isPicked ? "accent" : "card"}
      selected={isPicked}
      height={44}
      onPress={() => onTime(option)}
      style={styles.chip}
    />
  );
  return (
    <Sheet
      title="What time?"
      onClose={onClose}
      footer={<Button label="Done" onPress={onClose} style={{ borderRadius: 18 }} />}
    >
      <View style={styles.chips}>
        {hours.map((option) => (
          <Button
            key={option}
            label={timeName(`${option}:00`)}
            accessibilityLabel={`Around ${timeName(`${option}:00`)}`}
            tone={option === hour ? "accent" : "card"}
            selected={option === hour}
            height={44}
            onPress={() => onTime(`${option}:${quarter}`)}
            style={styles.chip}
          />
        ))}
      </View>
      <View style={[styles.chips, { marginTop: 14 }]}>
        {quarters.map((option) => chip(`${hour}:${option}`, option === quarter))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { flexGrow: 1, flexBasis: "22%", paddingHorizontal: 6 },
});
