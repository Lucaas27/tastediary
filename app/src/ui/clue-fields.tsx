import { RefreshCw } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { anotherClue, type ClueKind, clueKinds, suggestClues } from "../clues";
import { longest } from "../surprises";
import { useTheme } from "../theme";
import { Button, RoundButton } from "./button";
import { TextButton } from "./place-search";
import { Sheet } from "./sheet";
import { Text } from "./text";

const boxes = ["First clue", "Second clue", "Third clue", "Extra clue"];

/** Three clues, one a day, and one more that only the app shows. */
export function ClueFields({
  clues,
  onClues,
}: {
  /** Four, with the extra one last. */
  clues: string[];
  onClues: (clues: string[]) => void;
}) {
  const { colours, isDark } = useTheme();
  const [kind, setKind] = useState<ClueKind>();
  const [isChoosing, setIsChoosing] = useState(false);
  const change = (box: number, words: string) =>
    onClues(clues.map((clue, index) => (index === box ? words : clue)));

  const box = (index: number): ReactNode => {
    const name = boxes[index]!;
    return (
      <View key={name} style={styles.clue}>
        <TextInput
          accessibilityLabel={name}
          placeholder={name}
          placeholderTextColor={colours.muted}
          selectionColor={colours.accent}
          keyboardAppearance={isDark ? "dark" : "light"}
          maxFontSizeMultiplier={2}
          maxLength={longest.clue}
          value={clues[index]}
          onChangeText={(words) => change(index, words)}
          style={[styles.box, { backgroundColor: colours.card, color: colours.ink }]}
        />
        {kind ? (
          <RoundButton
            label={`Another ${name.toLowerCase()}`}
            icon={RefreshCw}
            tone="soft"
            onPress={() => change(index, anotherClue(kind, index, clues[index] ?? ""))}
          />
        ) : null}
      </View>
    );
  };

  return (
    <View style={{ gap: 10 }}>
      <View>
        <Text accessibilityRole="header" weight={600} size={17}>
          Clues, one a day
        </Text>
        {kind ? (
          <Text size={15} colour={colours.muted}>
            Change any, or tap an arrow for another.
          </Text>
        ) : null}
      </View>
      {[0, 1, 2].map(box)}
      <View style={{ marginTop: 8 }}>
        <Text accessibilityRole="header" weight={600} size={17}>
          Extra clue
        </Text>
        <Text size={15} colour={colours.muted}>
          Opens only in the app. Leave it empty if you like.
        </Text>
      </View>
      {box(3)}
      <View style={{ alignSelf: "center" }}>
        <TextButton label="Suggest clues" onPress={() => setIsChoosing(true)} />
      </View>
      {isChoosing ? (
        <Sheet
          title="What kind of food is it?"
          about="We’ll fill in the clues, and you can change them."
          onClose={() => setIsChoosing(false)}
        >
          <View style={styles.kinds}>
            {clueKinds.map((option) => (
              <Button
                key={option}
                label={option}
                tone="card"
                height={44}
                onPress={() => {
                  setKind(option);
                  onClues(suggestClues(option));
                  setIsChoosing(false);
                }}
              />
            ))}
          </View>
        </Sheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  clue: { flexDirection: "row", alignItems: "center", gap: 8 },
  box: {
    flex: 1,
    minHeight: 52,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 24,
    fontFamily: "Onest_400Regular",
    fontSize: 17,
  },
  kinds: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
