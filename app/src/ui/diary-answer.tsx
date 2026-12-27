import { X } from "lucide-react-native";
import { useMemo } from "react";
import { Pressable, SectionList, StyleSheet, View } from "react-native";
import { answerWords, askLabel, askWords, closeLine, notesLine } from "../ask-words";
import { answerTo, type Close } from "../diary-answer";
import { type Question, without } from "../diary-question";
import { eachName, sameName } from "../names";
import { calledNow, useEveryone } from "../people";
import { type Entry, toPounds } from "../places";
import { useSharing } from "../sharing";
import { useTheme } from "../theme";
import { Button } from "./button";
import { FoundVisit } from "./found-row";
import { PersonRow } from "./person-row";
import { Text } from "./text";

type Section = { key: string; title?: string; close?: Close; data: Entry[] };

/** What someone had comes first, whatever order it was asked in. */
const order = ["latest", "food", "kind", "place", "person", "town", "dates", "rating", "score"];

/** How many visits of each kind that comes close to show. */
const closeShown = 1;

/** The answer to a question: what was understood, one line, and the visits it comes from. */
export function DiaryAnswer({
  question,
  entries,
  onChange,
}: {
  question: Question;
  entries: Entry[];
  /** Without a question once the last filter is gone. */
  onChange: (question?: Question) => void;
}) {
  const { colours } = useTheme();
  const { people } = useSharing();
  const answer = useMemo(() => answerTo(question, entries, people), [question, entries, people]);
  const { title, more } = answerWords(question, answer);
  const isPrice = question.asks === "spent" || question.asks === "spent on average";
  const sections: Section[] =
    answer.entries.length > 0
      ? [{ key: "found", data: answer.entries }]
      : [
          ...(answer.inNotes.length > 0
            ? [{ key: "notes", title: notesLine(answer.inNotes), data: answer.inNotes }]
            : []),
          ...answer.close.map((close) => ({
            key: closeLine(close),
            title: closeLine(close),
            close,
            data: close.entries.slice(0, closeShown),
          })),
        ];
  const about = askLabel(question);
  const filters = [...question.filters].sort(
    (a, b) => order.indexOf(a.type) - order.indexOf(b.type),
  );
  const known = useEveryone();
  const asked = filters.filter(({ type }) => type === "person");
  const [who] = asked;
  const person =
    asked.length === 1 &&
    who?.type === "person" &&
    eachName(who.names.map((name) => calledNow(name, people))).length === 1
      ? known.find(({ name }) => sameName(name, calledNow(who.names[0]!, people)))
      : undefined;
  const change = (next: Question) =>
    onChange(next.filters.length > 0 || next.asks !== "visits" ? next : undefined);
  return (
    <SectionList<Entry, Section>
      testID="answer"
      style={{ flex: 1 }}
      sections={sections}
      keyExtractor={({ visit }) => visit.id}
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 6, paddingBottom: 24 }}
      ListHeaderComponent={
        <View style={{ gap: 8, marginBottom: 20 }}>
          <View style={styles.filters}>
            {about ? (
              <Chip label={about} onRemove={() => change({ ...question, asks: "visits" })} />
            ) : null}
            {filters.map((filter) => (
              <Chip
                key={`${filter.type} ${filter.label}`}
                label={filter.label}
                onRemove={() => change(without(question, filter))}
              />
            ))}
          </View>
          <Text accessibilityRole="header" weight={600} size={22} style={{ lineHeight: 28 }}>
            {title}
          </Text>
          {more.map((line) => (
            <Text key={line} size={15} colour={colours.muted} style={{ lineHeight: 21 }}>
              {line}
            </Text>
          ))}
          {person ? <PersonRow person={person} /> : null}
        </View>
      }
      renderSectionHeader={({ section }) =>
        section.title ? (
          <Text accessibilityRole="header" size={15} colour={colours.muted} style={styles.title}>
            {section.title}
          </Text>
        ) : null
      }
      renderItem={({ item }) => (
        <FoundVisit
          entry={item}
          end={
            isPrice ? (
              <Text weight={600}>
                {item.visit.pricePence === undefined
                  ? askWords.noPrice
                  : toPounds(item.visit.pricePence)}
              </Text>
            ) : undefined
          }
        />
      )}
      renderSectionFooter={({ section: { close } }) =>
        close && close.entries.length > closeShown ? (
          <Button
            label={askWords.showAll(close.entries.length)}
            tone="card"
            height={48}
            onPress={() => change(without(question, close.left))}
            style={{ borderRadius: 16, marginBottom: 20 }}
          />
        ) : null
      }
    />
  );
}

/** One thing that was understood. A tap takes it off. */
function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={askWords.remove(label)}
      onPress={onRemove}
      hitSlop={4}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Text weight={600} size={15} style={{ flexShrink: 1 }}>
        {label}
      </Text>
      <X size={16} color={colours.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 6 },
  chip: {
    minHeight: 40,
    maxWidth: "100%",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  title: { marginBottom: 14 },
});
