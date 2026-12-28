import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { capital, countOf, dateName, type Entry } from "../places";
import type { Sharer } from "../sharing";
import { shareEarlier } from "../tagging";
import { useTheme } from "../theme";
import { Button } from "./button";
import { tapped } from "./name-row";
import { TextButton } from "./place-search";
import { ScoreCup } from "./score-cup";
import { Sheet } from "./sheet";
import { Text } from "./text";
import { Tick } from "./tick";

const pageOfVisits = 50;

/** Visits from before you both agreed, to share with someone who was there. None is picked at first. */
export function EarlierSheet({
  sharer,
  name,
  entries,
  onClose,
}: {
  sharer: Sharer;
  name: string;
  entries: Entry[];
  onClose: () => void;
}) {
  const { colours } = useTheme();
  const [picked, setPicked] = useState<string[]>([]);
  const [shown, setShown] = useState(pageOfVisits);
  const [failed, setFailed] = useState(false);
  const isAll = picked.length === entries.length;
  const share = () => {
    try {
      shareEarlier(picked, sharer);
    } catch (error) {
      console.error(error);
      setFailed(true);
      return;
    }
    onClose();
  };
  return (
    <Sheet
      title={`Share earlier visits with ${name}`}
      about={`${name} will see the place, day, score, dishes and how they were, photos, and who was there. Your note only where you’ve shared it. Never the price.`}
      onClose={onClose}
      footer={
        <Button
          label={
            picked.length > 0 ? `Share ${countOf(picked.length, "visit")}` : "Pick visits to share"
          }
          disabled={picked.length === 0}
          onPress={share}
          style={{ borderRadius: 18 }}
        />
      }
    >
      {failed ? (
        <Text accessibilityRole="alert" weight={600}>
          That didn’t save. Try again.
        </Text>
      ) : null}
      <TextButton
        label={isAll ? "Pick none" : "Pick all"}
        onPress={() => setPicked(isAll ? [] : entries.map(({ visit }) => visit.id))}
      />
      {entries.slice(0, shown).map(({ visit, place }) => {
        const checked = picked.includes(visit.id);
        const day = capital(dateName(visit.visitedOn));
        return (
          <Pressable
            key={visit.id}
            accessibilityRole="checkbox"
            accessibilityLabel={`${place.name}, ${day}`}
            accessibilityState={{ checked }}
            onPress={() => setPicked(tapped(picked, visit.id))}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
          >
            <ScoreCup score={visit.score} size={42} />
            <View style={{ flex: 1, gap: 1 }}>
              <Text weight={600} size={17}>
                {place.name}
              </Text>
              <Text size={14} colour={colours.muted}>
                {day}
              </Text>
            </View>
            <Tick checked={checked} />
          </Pressable>
        );
      })}
      {shown < entries.length ? (
        <TextButton label="Show more" onPress={() => setShown(shown + pageOfVisits)} />
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 14 },
});
