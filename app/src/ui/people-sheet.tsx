import { Plus, X } from "lucide-react-native";
import { useRef, useState } from "react";
import {
  AccessibilityInfo,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { searchPeople } from "../diary-search";
import { sameName } from "../names";
import { hasAnyOf, namesOf, oftenWith, togetherWords, useEveryone } from "../people";
import { useTheme } from "../theme";
import { Button } from "./button";
import { CheckTag, spokenCheck } from "./check-tag";
import { NameFace, PersonFace } from "./person-face";
import { Sheet } from "./sheet";
import { Text } from "./text";

/** How many people typing finds. */
const mostFound = 6;

/** Say who else was there. Names come from earlier visits, or are typed. Never from Contacts. */
export function PeopleSheet({
  people,
  who = "Only you can see these names.",
  toCheck = [],
  onPeople,
  onClose,
}: {
  people: string[];
  /** Says who will see what, when anyone will. */
  who?: string;
  /** Names that were only heard. */
  toCheck?: string[];
  onPeople: (people: string[]) => void;
  onClose: () => void;
}) {
  const known = useEveryone();
  const [text, setText] = useState("");
  const { colours, isDark } = useTheme();
  const picked = useRef<ScrollViewInstance>(null);
  const has = (names: string[], name: string) => names.some((other) => sameName(other, name));

  const typed = text.trim();
  const left = known.filter((person) => !hasAnyOf(people, person));
  // The very name comes first, or "Al" could be lost behind six people such as Alex.
  const found = [
    ...left.filter((person) => has(namesOf(person), typed)),
    ...searchPeople(typed, left, mostFound).filter((person) => !has(namesOf(person), typed)),
  ].slice(0, mostFound);
  const isNew =
    typed !== "" && !has(people, typed) && !known.some((person) => has(namesOf(person), typed));
  const often = oftenWith(known, people);

  /** As the diary already writes it, if it does. */
  const add = (given: string) => {
    const name = given.trim();
    setText("");
    if (!name || has(people, name)) return;
    const added = known.flatMap(namesOf).find((one) => sameName(one, name)) ?? name;
    onPeople([...people, added]);
    // What was tapped goes away, so nothing else tells a screen reader.
    AccessibilityInfo.announceForAccessibility(`Added ${added}`);
  };
  const finish = () => {
    add(text);
    onClose();
  };

  return (
    <Sheet
      title="Who was there?"
      onClose={finish}
      footer={<Button label="Done" onPress={finish} style={{ borderRadius: 18 }} />}
    >
      <ScrollView
        ref={picked}
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        // The field stays in sight below a long row of names.
        onContentSizeChange={() => picked.current?.scrollToEnd({ animated: false })}
        style={[styles.card, { backgroundColor: colours.card }]}
        contentContainerStyle={styles.picked}
      >
        {people.map((name) => {
          const isHeard = has(toCheck, name);
          return (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${name}${isHeard ? `, ${spokenCheck}` : ""}`}
              onPress={() => onPeople(people.filter((other) => !sameName(other, name)))}
              style={({ pressed }) => [
                styles.chip,
                { backgroundColor: colours.float, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <NameFace name={name} size={32} />
              <Text weight={600} size={16} numberOfLines={1} style={{ flexShrink: 1 }}>
                {name}
              </Text>
              {isHeard ? <CheckTag /> : null}
              <X size={16} color={colours.muted} />
            </Pressable>
          );
        })}
        <TextInput
          accessibilityLabel="Find or add a name"
          placeholder="Find or add a name"
          placeholderTextColor={colours.muted}
          selectionColor={colours.accent}
          keyboardAppearance={isDark ? "dark" : "light"}
          maxFontSizeMultiplier={2}
          value={text}
          onChangeText={setText}
          // Quick typing can reach here before the last letter reaches `text`.
          onSubmitEditing={({ nativeEvent }) => add(nativeEvent.text)}
          submitBehavior="submit"
          returnKeyType="done"
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={50}
          style={[styles.input, { color: colours.ink }]}
        />
      </ScrollView>
      {typed ? (
        <View>
          {found.map((person) => {
            const { name, visits } = person;
            return (
              <Pressable
                key={name}
                accessibilityRole="button"
                accessibilityLabel={`${name}, ${togetherWords(visits)}`}
                onPress={() => add(name)}
                style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
              >
                <PersonFace person={person} size={42} />
                <View style={{ flex: 1, gap: 1 }}>
                  <Text weight={600} size={17}>
                    {name}
                  </Text>
                  <Text size={14} colour={colours.muted}>
                    {togetherWords(visits)}
                  </Text>
                </View>
              </Pressable>
            );
          })}
          {isNew ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => add(typed)}
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
            >
              <View style={[styles.plus, { backgroundColor: colours.saucer }]}>
                <Plus size={20} color={colours.ink} />
              </View>
              <Text weight={600} size={17} style={{ flex: 1 }}>
                {`Add “${typed}”`}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : often.length > 0 ? (
        <View style={{ gap: 10 }}>
          <Text accessibilityRole="header" weight={600} size={17}>
            Often with you
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 6 }}
          >
            {often.map((person) => {
              const { name } = person;
              return (
                <Pressable
                  key={name}
                  accessibilityRole="button"
                  accessibilityLabel={name}
                  onPress={() => add(name)}
                  style={({ pressed }) => [styles.face, { opacity: pressed ? 0.8 : 1 }]}
                >
                  <PersonFace person={person} size={54} />
                  <Text size={14} numberOfLines={1} maxFontSizeMultiplier={1.4}>
                    {name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
      <Text size={14} colour={colours.muted}>
        {who}
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  // About three lines of names, and then it scrolls.
  card: { borderRadius: 20, maxHeight: 176, flexGrow: 0 },
  picked: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, padding: 10 },
  chip: {
    minHeight: 44,
    maxWidth: "100%",
    borderRadius: 22,
    paddingLeft: 6,
    paddingRight: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  input: {
    minHeight: 44,
    minWidth: 180,
    flexGrow: 1,
    paddingHorizontal: 8,
    fontFamily: "Onest_400Regular",
    fontSize: 17,
  },
  row: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 14 },
  plus: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  face: { width: 72, minHeight: 80, alignItems: "center", gap: 6 },
});
