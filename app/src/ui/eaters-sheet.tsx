import { Pressable, StyleSheet, View } from "react-native";
import { whoWords } from "../eat-words";
import type { Group } from "../list-places";
import { useTheme } from "../theme";
import type { Sharer } from "../where-to-eat";
import { Button } from "./button";
import { MemberFace } from "./member-face";
import { Sheet } from "./sheet";
import { Text } from "./text";
import { Tick } from "./tick";

/** Says who else is eating: only people who share something with this person. */
export function EatersSheet({
  sharers,
  me,
  eating,
  onEating,
  onClose,
}: {
  sharers: Sharer[];
  me?: string;
  eating: string[];
  onEating: (eating: string[]) => void;
  onClose: () => void;
}) {
  const { colours } = useTheme();
  const group: Group = { listId: "", me, people: sharers.map(({ person }) => person) };
  return (
    <Sheet
      title={whoWords.title}
      about={whoWords.about}
      onClose={onClose}
      footer={<Button label={whoWords.done} onPress={onClose} style={{ borderRadius: 18 }} />}
    >
      {sharers.length === 0 ? <Text style={{ lineHeight: 23 }}>{whoWords.nobody}</Text> : null}
      {sharers.map(({ person: { id, name }, lists, hasScores }) => {
        const checked = eating.includes(id);
        return (
          <Pressable
            key={id}
            accessibilityRole="checkbox"
            accessibilityLabel={`${name}, ${whoWords.shares(lists, hasScores)}`}
            accessibilityState={{ checked }}
            onPress={() =>
              onEating(checked ? eating.filter((other) => other !== id) : [...eating, id])
            }
            style={styles.person}
          >
            <MemberFace group={group} personId={id} size={44} />
            <View style={{ flex: 1, gap: 1 }}>
              <Text weight={600} size={17}>
                {name}
              </Text>
              <Text size={15} colour={colours.muted}>
                {whoWords.shares(lists, hasScores)}
              </Text>
            </View>
            <Tick checked={checked} />
          </Pressable>
        );
      })}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  person: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 14 },
});
