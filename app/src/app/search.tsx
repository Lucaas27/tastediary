import { useRouter } from "expo-router";
import { ChevronRight, Mic } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Keyboard,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { loadSmallAreas } from "../areas";
import { answerWords, askWords } from "../ask-words";
import { answerTo } from "../diary-answer";
import { examplesFrom } from "../diary-examples";
import { askedOf, type Question } from "../diary-question";
import { searchDiary, searchPeople } from "../diary-search";
import { type Known, useEveryone } from "../people";
import { readSharing } from "../sharing";
import { expectedWords } from "../listening";
import { countOf, type Entry, today, useEntries, useWants, type Want } from "../places";
import { mapStart } from "../search-area";
import { useTheme } from "../theme";
import { AboveKeyboard } from "../ui/above-keyboard";
import { Button } from "../ui/button";
import { DiaryAnswer } from "../ui/diary-answer";
import { FoundVisit, FoundWant } from "../ui/found-row";
import { PersonRow } from "../ui/person-row";
import { StatusBarOverPicture } from "../ui/rim";
import { SearchBar } from "../ui/search-bar";
import { Text } from "../ui/text";
import { useListening } from "../ui/use-listening";
import { DownloadSheet, VoicePanel } from "../ui/voice-parts";
import { buttonWords } from "../voice-words";

/** Fewer words than this are seldom a question. */
const fewestWords = 3;

type Found =
  | { type: "person"; person: Known }
  | { type: "entry"; entry: Entry }
  | { type: "want"; want: Want };

/** Finds visits as you type. A question is answered once someone asks it, all of it on the phone. */
export default function SearchScreen() {
  const [typed, setTyped] = useState("");
  const [question, setQuestion] = useState<Question>();
  /** Whether this was asked already, as it is, and wasn't understood. */
  const [wasAsked, setWasAsked] = useState(false);
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const entries = useEntries();
  const wants = useWants();
  /** Goes up when something else is typed or asked, so that a late answer is dropped. */
  const turn = useRef(0);

  const change = (text: string) => {
    turn.current += 1;
    setQuestion(undefined);
    setWasAsked(false);
    setTyped(text);
  };
  const ask = async (versions: string[], isTyped = false) => {
    const mine = ++turn.current;
    // Without the small areas it still knows the towns.
    await loadSmallAreas().catch(() => undefined);
    const asked = await askedOf(versions, entries, today(), mapStart());
    if (mine !== turn.current) return;
    setTyped(asked.text);
    setWasAsked(true);
    if (!asked.question) return;
    // Words such as "coffee" or "April" are a search, which looks in notes too, unless it finds nothing.
    if (isTyped && !asked.question.isPut) {
      const search = searchDiary(asked.text, entries, wants);
      if (search.entries.length + search.wants.length > 0) return;
    }
    Keyboard.dismiss();
    setQuestion(asked.question);
    const { title, more } = answerWords(
      asked.question,
      answerTo(asked.question, entries, readSharing().people),
    );
    AccessibilityInfo.announceForAccessibility([title, ...more].join(" "));
  };
  /** The keyboard already covers the space that is kept free at the foot of the phone. */
  const [isTyping, setIsTyping] = useState(false);
  useEffect(() => {
    const listening = [
      Keyboard.addListener("keyboardWillShow", () => setIsTyping(true)),
      Keyboard.addListener("keyboardWillHide", () => setIsTyping(false)),
    ];
    return () => {
      for (const one of listening) one.remove();
    };
  }, []);
  const expected = useMemo(() => {
    const recent = entries.slice(0, 300);
    return expectedWords(
      [...new Set(recent.map(({ place }) => place.name))],
      [...new Set(recent.flatMap(({ visit }) => visit.people))],
    );
  }, [entries]);
  const voice = useListening(expected, (versions) => void ask(versions));

  return (
    <AboveKeyboard>
      <View style={{ flex: 1, paddingTop: insets.top + 4 }}>
        <StatusBarOverPicture isPast />
        <SearchBar
          label="Search your diary"
          placeholder={askWords.placeholder}
          value={typed}
          onChange={change}
          onSubmit={() => void ask([typed], true)}
          onCancel={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        />
        {question ? (
          <DiaryAnswer
            question={question}
            entries={entries}
            onChange={(next) => (next ? setQuestion(next) : change(""))}
          />
        ) : typed.trim() === "" ? (
          <Examples
            entries={entries}
            onAsk={(text) => {
              change(text);
              void ask([text]);
            }}
          />
        ) : (
          <Matches typed={typed} entries={entries} wants={wants} mayAsk={!wasAsked} />
        )}
        {voice.isOpen ? (
          <VoicePanel voice={voice} />
        ) : voice.canListen ? (
          <View
            style={[
              styles.foot,
              {
                borderColor: colours.saucer,
                paddingBottom: isTyping ? 11 : Math.max(insets.bottom, 11),
              },
            ]}
          >
            <Button
              label={buttonWords.say}
              icon={Mic}
              height={50}
              onPress={() => {
                void loadSmallAreas().catch(() => undefined);
                voice.start();
              }}
              style={{ borderRadius: 18 }}
            />
          </View>
        ) : null}
      </View>
      {voice.needsDownload ? <DownloadSheet onDone={voice.listen} onClose={voice.cancel} /> : null}
    </AboveKeyboard>
  );
}

/** What to look for, with questions that this diary can answer. */
function Examples({ entries, onAsk }: { entries: Entry[]; onAsk: (text: string) => void }) {
  const { colours } = useTheme();
  const [examples, setExamples] = useState<string[]>([]);
  useEffect(() => {
    // Once the screen is there, because a big diary takes a moment.
    const timer = setTimeout(() => setExamples(examplesFrom(entries, today())), 0);
    return () => clearTimeout(timer);
  }, [entries]);
  return (
    <ScrollView
      style={{ flex: 1 }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={styles.examples}
    >
      <Text accessibilityLiveRegion="polite" size={15} colour={colours.muted} style={styles.about}>
        {examples.length > 0 ? `${askWords.about} ${askWords.orAsk}` : askWords.about}
      </Text>
      {examples.map((text) => (
        <Pressable
          key={text}
          accessibilityRole="button"
          onPress={() => onAsk(text)}
          style={({ pressed }) => [
            styles.example,
            { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
          ]}
        >
          <Text style={{ flex: 1 }}>{text}</Text>
          <ChevronRight size={20} color={colours.muted} />
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** Everything that has the words typed so far. */
function Matches({
  typed,
  entries,
  wants,
  mayAsk,
}: {
  typed: string;
  entries: Entry[];
  wants: Want[];
  mayAsk: boolean;
}) {
  const { colours } = useTheme();
  const people = useEveryone();
  const sections = useMemo(() => {
    const found = searchDiary(typed, entries, wants);
    return [
      {
        title: "People",
        data: searchPeople(typed, people).map((person): Found => ({ type: "person", person })),
      },
      {
        title: countOf(found.entries.length, "visit"),
        data: found.entries.map((entry): Found => ({ type: "entry", entry })),
      },
      { title: "Want to try", data: found.wants.map((want): Found => ({ type: "want", want })) },
    ].filter(({ data }) => data.length > 0);
  }, [typed, entries, wants, people]);
  if (sections.length === 0) {
    return (
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <Text accessibilityLiveRegion="polite" colour={colours.muted} style={styles.empty}>
          {`Nothing in your diary matches “${typed.trim()}”.`}
        </Text>
        {mayAsk && typed.trim().split(/\s+/).length >= fewestWords ? (
          <Text colour={colours.muted} style={styles.tapSearch}>
            {askWords.tapSearch}
          </Text>
        ) : null}
      </ScrollView>
    );
  }
  return (
    <SectionList<Found, (typeof sections)[number]>
      style={{ flex: 1 }}
      sections={sections}
      keyExtractor={(found) =>
        found.type === "person"
          ? `person ${found.person.name}`
          : found.type === "entry"
            ? found.entry.visit.id
            : found.want.id
      }
      stickySectionHeadersEnabled={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}
      renderSectionHeader={({ section }) => (
        <Text accessibilityRole="header" size={15} colour={colours.muted} style={styles.title}>
          {section.title}
        </Text>
      )}
      renderItem={({ item }) =>
        item.type === "person" ? (
          <PersonRow person={item.person} />
        ) : item.type === "entry" ? (
          <FoundVisit entry={item.entry} typed={typed} />
        ) : (
          <FoundWant want={item.want} typed={typed} />
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  title: { paddingTop: 14, paddingBottom: 14 },
  empty: { textAlign: "center", paddingTop: 48, paddingHorizontal: 20, lineHeight: 23 },
  tapSearch: { textAlign: "center", paddingTop: 8, paddingHorizontal: 20, lineHeight: 23 },
  examples: { gap: 10, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 24 },
  about: { lineHeight: 21, marginBottom: 4 },
  example: {
    minHeight: 52,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  foot: { borderTopWidth: 1, paddingHorizontal: 20, paddingTop: 11 },
});
