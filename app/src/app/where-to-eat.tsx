import { useRouter } from "expo-router";
import { ChevronDown, type LucideIcon, MapPin, Mic, UsersRound, X } from "lucide-react-native";
import { useCallback, useDeferredValue, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  FlatList,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useProfile } from "../account";
import { loadSmallAreas } from "../areas";
import { eatSaid } from "../eat-said";
import { aboutLine, eatTitle, eatWords, reasonFor, saidWords } from "../eat-words";
import { type Fancy, isSameFancy, keyOf, labelOf } from "../food-kinds";
import { openIdea } from "../idea-opened";
import { useHidden, useIsHidden, useShownAverages } from "../hidden-scores";
import { readListContent, useLists } from "../lists";
import { useMyTaste } from "../my-taste";
import { today, useEntries, usePlaces, useWants } from "../places";
import { manchester } from "../search-area";
import { useSharing } from "../sharing";
import { useTheme } from "../theme";
import {
  fanciesHere,
  findIdeas,
  type Idea,
  ideasAtOnce,
  sharedIn,
  sharersIn,
} from "../where-to-eat";
import { Button, RoundButton } from "../ui/button";
import { useEatArea } from "../ui/eat-area";
import { useEatPlaces } from "../ui/eat-places";
import { EatersSheet } from "../ui/eaters-sheet";
import { IdeaRow } from "../ui/idea-row";
import { Loading } from "../ui/place-search";
import { StatusBarOverPicture } from "../ui/rim";
import { Text } from "../ui/text";
import { TownSheet } from "../ui/town-sheet";
import { useListening } from "../ui/use-listening";
import { DownloadSheet, VoicePanel } from "../ui/voice-parts";

/** "Where should I eat?": places nearby, the best score first, each with why it is there. */
export default function WhereToEatScreen() {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const me = useProfile()?.id;
  const places = usePlaces();
  const wants = useWants();
  const taste = useMyTaste();
  const isDiaryEmpty = useEntries().length === 0;
  const { lists } = useLists();
  const agreed = useSharing().people;
  const { area, why, nearYou, choose, say } = useEatArea();
  const { rows, isReady } = useEatPlaces(area);
  const averages = useShownAverages(area?.town);
  const hidden = useHidden();
  const isHidden = useIsHidden();
  const [picked, setPicked] = useState<string[]>([]);
  const [fancy, setFancy] = useState<Fancy>();
  const [count, setCount] = useState(ideasAtOnce);
  const [sheet, setSheet] = useState<"town" | "eaters">();
  /** What was said and not understood. */
  const [problem, setProblem] = useState<string>();

  const sharers = useMemo(() => sharersIn(lists, me, agreed), [lists, me, agreed]);
  const shared = useMemo(
    () => sharedIn(lists, sharers, readListContent, hidden),
    [lists, sharers, hidden],
  );
  const names = useMemo(
    () => new Map(sharers.map(({ person }) => [person.id, person.name])),
    [sharers],
  );
  // Someone may have left the list since.
  const eating = useMemo(
    () => [...names.keys()].filter((id) => picked.includes(id)),
    [picked, names],
  );

  const asked = useMemo(
    () =>
      area &&
      isReady && {
        here: area.middle,
        places,
        wants,
        shared,
        averages,
        isHidden,
        diaryNames: new Map(agreed.map(({ id, names: all }) => [id, all])),
        rows,
        taste,
      },
    [area, isReady, places, wants, shared, averages, isHidden, agreed, rows, taste],
  );
  // The tap shows at once, and the ideas follow.
  const lookedFor = useDeferredValue(fancy);
  const ideas = useMemo(() => {
    if (!asked || !area) return undefined;
    let found: Idea[] = [];
    for (const metres of area.reach) {
      found = findIdeas({ ...asked, metres, eating, fancy: lookedFor });
      if (found.length > 0) break;
    }
    return found;
  }, [asked, area, eating, lookedFor]);
  const fancies = useMemo(
    () => (asked && area ? fanciesHere({ ...asked, metres: area.reach[0]! }) : []),
    [asked, area],
  );
  const shown = ideas?.slice(0, count) ?? [];

  const change = (act: () => void) => {
    setProblem(undefined);
    setCount(ideasAtOnce);
    act();
  };
  const hear = async (versions: string[]) => {
    await loadSmallAreas();
    const people = sharers.flatMap(({ person: { id }, names: all }) =>
      all.map((name) => ({ id, name })),
    );
    const said = await eatSaid(versions, people, area?.middle ?? manchester);
    const { town, eating: named, fancy: wished, missed, unclear } = said;
    change(() => {
      if (town === "near-me") nearYou();
      else if (town) say(town);
      if (named) setPicked(named);
      if (wished) setFancy(wished);
    });
    if (unclear) {
      setProblem(
        unclear.what === "person"
          ? saidWords.whichPerson(unclear.name)
          : saidWords.whichTown(unclear.name),
      );
    } else if (missed.length > 0) setProblem(saidWords.missed(missed));
    else if (!town && !named && !wished) setProblem(saidWords.nothing);
    else {
      const party =
        named && (named.length > 0 ? eatWords.party(named.length + 1) : eatWords.justMe);
      const place = town === "near-me" ? eatWords.nearMe : town?.name;
      const heard = [place, party, wished && labelOf(wished)].filter(Boolean).join(", ");
      AccessibilityInfo.announceForAccessibility(heard);
    }
  };
  const voice = useListening([...names.values()], (versions) => void hear(versions));

  const reasonOf = (idea: Idea) => reasonFor(idea, (id) => names.get(id) ?? "Someone", today());
  const open = useCallback(
    (idea: Idea) => {
      if (idea.savedId) {
        router.push({ pathname: "/place/[id]", params: { id: idea.savedId } });
        return;
      }
      openIdea({ idea, reason: reasonFor(idea, (id) => names.get(id) ?? "Someone", today()) });
      router.push("/idea");
    },
    [router, names],
  );
  const showsDistance = area !== undefined && !area.name && !area.isRough;
  const hasScores = shown.some(({ score }) => score !== undefined);
  const none = !me
    ? eatWords.noneWithoutAccount
    : eatWords[isDiaryEmpty && !fancy ? "noneYet" : "none"];

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast />
      <FlatList
        testID="ideas"
        data={shown}
        keyExtractor={({ key }) => key}
        renderItem={({ item }) => (
          <IdeaRow
            idea={item}
            about={aboutLine(item, showsDistance)}
            reason={reasonOf(item)}
            me={me}
            onPress={open}
          />
        )}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          gap: 15,
          paddingHorizontal: 20,
          paddingTop: insets.top + 8,
          paddingBottom: 24,
        }}
        ListHeaderComponent={
          <View style={{ gap: 16 }}>
            <View style={styles.top}>
              <Text accessibilityRole="header" weight={600} size={28} style={{ flex: 1 }}>
                {eatTitle}
              </Text>
              <RoundButton
                label="Close"
                icon={X}
                onPress={() => (router.canGoBack() ? router.back() : router.replace("/lists"))}
              />
            </View>
            <View style={styles.controls}>
              <Control
                icon={MapPin}
                label={area?.name ?? eatWords.nearMe}
                does="change area"
                onPress={() => setSheet("town")}
              />
              <Control
                icon={UsersRound}
                label={eating.length > 0 ? eatWords.party(eating.length + 1) : eatWords.justMe}
                does="change who’s eating"
                onPress={() => setSheet("eaters")}
              />
            </View>
            {why && area?.name ? (
              <Text size={15} colour={colours.muted} style={styles.line}>
                {why === "off" ? eatWords.noLocation(area.name) : eatWords.notFound(area.name)}
              </Text>
            ) : null}
            {asked ? (
              <Fancies
                all={fancies}
                fancy={fancy}
                onFancy={(next) => change(() => setFancy(next))}
              />
            ) : null}
            {problem ? (
              <Text accessibilityRole="alert" size={15} style={styles.line}>
                {problem}
              </Text>
            ) : null}
            {!ideas ? <Loading text={eatWords.looking} /> : null}
            {isDiaryEmpty && hasScores ? (
              <Text size={15} colour={colours.muted} style={styles.line}>
                {eatWords.empty}
              </Text>
            ) : null}
            {ideas?.length === 0 ? (
              <Text accessibilityLiveRegion="polite" colour={colours.muted} style={styles.line}>
                {none}
              </Text>
            ) : null}
          </View>
        }
        ListFooterComponent={
          ideas && ideas.length > 0 ? (
            <View style={{ gap: 16 }}>
              {ideas.length > count ? (
                <Button
                  label={eatWords.more}
                  tone="card"
                  height={50}
                  onPress={() => setCount((now) => now + ideasAtOnce)}
                  style={{ borderRadius: 16 }}
                />
              ) : null}
              <Text size={14} colour={colours.muted} style={{ lineHeight: 20 }}>
                {eatWords.opening}
              </Text>
            </View>
          ) : undefined
        }
      />
      {voice.isOpen ? (
        <VoicePanel voice={voice} />
      ) : voice.canListen ? (
        <View style={[styles.foot, { paddingBottom: Math.max(insets.bottom, 18) }]}>
          <Button
            label={eatWords.say}
            icon={Mic}
            height={54}
            onPress={() => {
              setProblem(undefined);
              void loadSmallAreas();
              voice.start();
            }}
            style={{ borderRadius: 18 }}
          />
        </View>
      ) : null}
      {voice.needsDownload ? <DownloadSheet onDone={voice.listen} onClose={voice.cancel} /> : null}
      {sheet === "town" ? (
        <TownSheet
          onTown={(town) => {
            setSheet(undefined);
            change(() => choose(town));
          }}
          onNearMe={() => {
            setSheet(undefined);
            change(nearYou);
          }}
          onClose={() => setSheet(undefined)}
        />
      ) : null}
      {sheet === "eaters" ? (
        <EatersSheet
          sharers={sharers}
          me={me}
          eating={eating}
          onEating={(next) => change(() => setPicked(next))}
          onClose={() => setSheet(undefined)}
        />
      ) : null}
    </View>
  );
}

function Control({
  icon: Icon,
  label,
  does,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  /** For a screen reader. */
  does: string;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${does}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.control,
        { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Icon size={20} color={colours.ink} />
      <Text weight={600} size={15} style={{ flex: 1 }}>
        {label}
      </Text>
      <ChevronDown size={18} color={colours.muted} />
    </Pressable>
  );
}

/** The kinds to pick from, in one row. One that was said and isn't here comes first. */
function Fancies({
  all,
  fancy,
  onFancy,
}: {
  all: Fancy[];
  fancy?: Fancy;
  onFancy: (fancy?: Fancy) => void;
}) {
  const row = useRef<ScrollViewInstance>(null);
  const starts = useRef(new Map<string, number>());
  const isHere = !fancy || all.some((one) => isSameFancy(one, fancy));
  const options = [undefined, ...(isHere ? [] : [fancy]), ...all];
  const show = (key: string) =>
    row.current?.scrollTo({ x: Math.max(0, (starts.current.get(key) ?? 0) - 60) });
  return (
    <ScrollView
      ref={row}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -20 }}
      contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}
    >
      {options.map((option) => {
        const key = option ? keyOf(option) : "all";
        const isOn = isSameFancy(option, fancy);
        return (
          <View
            key={key}
            onLayout={({ nativeEvent }) => {
              starts.current.set(key, nativeEvent.layout.x);
            }}
          >
            <Button
              label={option ? labelOf(option) : eatWords.all}
              tone={isOn ? "accent" : "card"}
              selected={isOn}
              height={44}
              onPress={() => {
                show(key);
                onFancy(isOn ? undefined : option);
              }}
            />
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  top: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 },
  // One above the other when large text leaves no room.
  controls: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  control: {
    flexGrow: 1,
    flexBasis: 140,
    minHeight: 52,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  line: { lineHeight: 22 },
  foot: { paddingHorizontal: 20, paddingTop: 12 },
});
