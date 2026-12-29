import { Plus } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { dishIdeas, startBest } from "../best-dishes";
import { type DishGroup, groupCalled } from "../dish-groups";
import { countOf, type Entry } from "../places";
import { useTheme } from "../theme";
import { DishChip } from "./dish-chip";
import { Sheet } from "./sheet";
import { Text } from "./text";

/** Enough to choose from without typing. */
const mostIdeas = 12;

/** Starts finding your best of any dish: one you had, or one you type. */
export function ChooseDish({
  entries,
  onChosen,
  onClose,
}: {
  entries: Entry[];
  onChosen: (group: DishGroup) => void;
  onClose: () => void;
}) {
  const { colours, isDark } = useTheme();
  const [text, setText] = useState("");
  const ideas = useMemo(() => dishIdeas(entries), [entries]);
  const wanted = text.trim().toLocaleLowerCase("en-GB");
  const found = ideas
    .filter(({ name }) => name.toLocaleLowerCase("en-GB").includes(wanted))
    .slice(0, mostIdeas);
  const typed = groupCalled(text);
  const choose = (group: DishGroup) => {
    startBest(group);
    onChosen(group);
  };
  return (
    <Sheet
      title="Find your best"
      about="Each time you have it, we’ll ask which was better."
      onClose={onClose}
    >
      <TextInput
        autoFocus={ideas.length === 0}
        accessibilityLabel="Dish"
        placeholder={ideas.length > 0 ? "Find or type a dish" : "Type a dish"}
        placeholderTextColor={colours.muted}
        selectionColor={colours.accent}
        keyboardAppearance={isDark ? "dark" : "light"}
        maxFontSizeMultiplier={2}
        value={text}
        onChangeText={setText}
        onSubmitEditing={() => typed && choose(typed)}
        submitBehavior="submit"
        returnKeyType="done"
        autoCapitalize="sentences"
        maxLength={60}
        style={[styles.input, { backgroundColor: colours.card, color: colours.ink }]}
      />
      {typed && !found.some(({ group }) => group === typed) ? (
        <Pressable accessibilityRole="button" onPress={() => choose(typed)} style={styles.add}>
          <Plus size={18} color={colours.accent} strokeWidth={2.5} />
          <Text weight={600} colour={colours.accent} style={{ flexShrink: 1 }}>
            Find your best “{text.trim()}”
          </Text>
        </Pressable>
      ) : null}
      <View style={styles.chips}>
        {found.map(({ group, name, count }) => (
          <DishChip
            key={group}
            name={name}
            about={countOf(count, "place")}
            isPicked={false}
            onPress={() => choose(group)}
          />
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 52,
    paddingHorizontal: 16,
    borderRadius: 16,
    fontFamily: "Onest_400Regular",
    fontSize: 17,
  },
  add: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 9 },
});
