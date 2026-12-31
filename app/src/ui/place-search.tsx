import { useRouter } from "expo-router";
import { ChevronDown, ChevronRight, MapPin, PencilLine } from "lucide-react-native";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import {
  addressToTellApart,
  findSaved,
  type Place,
  type PlaceInfo,
  samePlace,
  usePlaces,
  useWants,
  type Want,
} from "../places";
import { type SameAgain, sameAgain } from "../same-again";
import { type Area, areaMapStart, distance, type OnArea, useSearchArea } from "../search-area";
import type { Position } from "../squares";
import { useTheme } from "../theme";
import { placeWords } from "../voice-words";
import { finds, metresBetween, savePlacesAround, searchUkPlaces } from "../uk-places";
import { AreaPicker } from "./area-picker";
import { Button } from "./button";
import { Field } from "./field";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";
import { WantMark } from "./want-mark";

type Download = "loading" | "done" | "some-missing" | "failed" | "no-signal";

/** Copies the places around an area to the phone. Searching works before, during and after. */
function useDownload(area: Area | undefined) {
  const [result, setResult] = useState<{ of: string; download: Download }>();
  const [attempt, setAttempt] = useState(0);
  const wanted = area && JSON.stringify([area.position, attempt]);
  useEffect(() => {
    if (!wanted) return;
    let open = true;
    const finish = (download: Download) => {
      if (open) setResult({ of: wanted, download });
    };
    const [position] = JSON.parse(wanted) as [Position, number];
    savePlacesAround(position).then(
      ({ missing, noSignal }) => {
        if (missing === 0) finish("done");
        else if (missing < 9) finish("some-missing");
        else finish(noSignal ? "no-signal" : "failed");
      },
      (error) => {
        console.error(error);
        finish("failed");
      },
    );
    return () => {
      open = false;
    };
  }, [wanted]);
  return {
    download: result && result.of === wanted ? result.download : ("loading" as const),
    retry: () => setAttempt(attempt + 1),
  };
}

/** How many places to list at first, and how many more each time. */
const firstFew = 15;
const more = 20;

type Option = { saved?: Place | Want; place: PlaceInfo; metresAway?: number };

/** Your own places first when you type, then real ones. Nothing is offered twice, `above` neither. */
function options(
  text: string,
  saved: (Place | Want)[],
  area: Area | undefined,
  limit: number,
  above: (Place | Want)[],
): { options: Option[]; anyFound: boolean; hasMore: boolean } {
  const typed = text.trim() !== "";
  // One extra, to know whether there are more.
  const all = (area ? searchUkPlaces(text, area.position, limit + 1 + above.length) : [])
    .map(({ metresAway, ...place }) => ({ place, metresAway, known: findSaved(saved, place) }))
    .filter(({ known }) => !known || !above.some(({ id }) => id === known.id));
  const found = all.slice(0, limit);
  const mine = typed ? saved.filter((place) => finds(text, place)).slice(0, 4) : [];
  const near = found
    .map(({ place, metresAway, known }): Option => ({
      saved: known,
      place: known ?? place,
      metresAway,
    }))
    .filter(({ saved: known }) => !known || !mine.includes(known));
  const metresTo = (place: PlaceInfo) =>
    found.find((other) => samePlace(other.place, place))?.metresAway;
  const shown = [
    ...mine.map((place): Option => ({ saved: place, place, metresAway: metresTo(place) })),
    ...near,
  ];
  // With nothing nearby to suggest, the places you know are better than an empty screen.
  return shown.length > 0 || typed
    ? { options: shown, anyFound: found.length > 0, hasMore: all.length > limit }
    : {
        options: saved
          .filter((place) => !above.some(({ id }) => id === place.id))
          .slice(0, 4)
          .map((place) => ({ saved: place, place })),
        anyFound: false,
        hasMore: false,
      };
}

/** The first few places to try, the nearest first once we know where to look. */
const nearestWants = (wants: Want[], here?: Position): (Option & { saved: Want })[] =>
  wants
    .map((place) => ({
      saved: place,
      place,
      metresAway: here && place.position ? metresBetween(here, place.position) : undefined,
    }))
    .sort((a, b) => (here ? (a.metresAway ?? Infinity) - (b.metresAway ?? Infinity) || 0 : 0))
    .slice(0, 4);

/** The line under the name of a place that was found. */
const detailsOf = ({ place, metresAway }: Option, showDistance: boolean) => [
  place.kind,
  place.address ?? "no address",
  showDistance && metresAway !== undefined ? distance(metresAway) : undefined,
];

/** Find a place: one of your own, a real one nearby, or go on to add it by hand. */
export function PlaceSearch({
  label,
  text,
  lookFirst,
  onArea,
  wantsFirst = false,
  onText,
  onPick,
  onHand,
  onAgain,
}: {
  label: string;
  text: string;
  /**
   * Where a maps app or someone's words said the place is, or photos were taken. Give it a `key`
   * that changes with it.
   */
  lookFirst?: Area;
  /** Hears where it is looking, once it is. */
  onArea?: OnArea;
  /** Offers the places they want to try before the ones nearby, until they type. */
  wantsFirst?: boolean;
  onText: (text: string) => void;
  onPick: (place: PlaceInfo, saved?: Place | Want) => void;
  onHand: () => void;
  /** Offers the places they go to often, with what they had there last. */
  onAgain?: (again: SameAgain) => void;
}) {
  const [choosingArea, setChoosingArea] = useState(false);
  const { colours } = useTheme();
  const router = useRouter();
  const been = usePlaces();
  const wants = useWants();
  const saved = [...been, ...wants];
  const { area, location, locate, choose } = useSearchArea(lookFirst);
  const typed = text.trim();
  // Until you answer about location, there's no point downloading Manchester unless you search.
  const waiting = location === "ask" && area?.around === "Manchester" && !typed;
  const searched = waiting ? undefined : area;
  const { download, retry } = useDownload(searched);
  const looking = searched?.position;
  const around = searched?.around;
  useEffect(() => onArea?.(looking, around), [onArea, looking, around]);
  // Another search starts from the first few again.
  const search = JSON.stringify([typed, searched?.position]);
  const [asked, setAsked] = useState({ of: search, limit: firstFew });
  const limit = asked.of === search ? asked.limit : firstFew;
  const tries = wantsFirst && !typed ? nearestWants(wants, searched?.position) : [];
  // Not before it knows where to look, or they would change places under someone's finger. Central
  // Manchester is only where the search starts when it doesn't know where they are.
  const again =
    onAgain && area && !typed
      ? sameAgain(been, area.around === "Manchester" ? undefined : area.position)
      : [];
  const above = [...tries.map(({ saved: want }) => want), ...again.map(({ place }) => place)];
  const { options: shown, anyFound, hasMore } = options(text, saved, searched, limit, above);
  const showDistance = (area?.around === "you" && !area.rough) || area?.around === "photos";
  const near =
    area &&
    {
      you: "near you",
      chosen: "in the area you chose",
      shared: "near there",
      photos: "near your photos",
      said: placeWords.near(area.name ?? ""),
      Manchester: "near central Manchester",
    }[area.around];

  return (
    <View style={{ gap: 14 }}>
      <Field
        label={label}
        value={text}
        onChangeText={onText}
        placeholder="Name of the place"
        autoCapitalize="words"
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
        maxLength={100}
      />

      {tries.length > 0 ? (
        <View style={{ gap: 4 }}>
          <Text accessibilityRole="header" size={15} colour={colours.muted}>
            Want to try
          </Text>
          {tries.map((option) => (
            <OptionRow
              key={option.saved.id}
              option={option}
              details={detailsOf(option, showDistance)}
              onPress={() => onPick(option.place, option.saved)}
            />
          ))}
        </View>
      ) : null}

      {again.length > 0 ? (
        <View style={{ gap: 4 }}>
          <Text size={15} colour={colours.muted}>
            Same again
          </Text>
          {again.map((one) => (
            <OptionRow
              key={one.place.id}
              option={{ saved: one.place, place: one.place }}
              details={[one.dish ?? one.place.kind, addressToTellApart(one.place)]}
              onPress={() => onAgain?.(one)}
            />
          ))}
        </View>
      ) : null}

      {location === "ask" ? (
        <View style={[styles.card, { backgroundColor: colours.card }]}>
          <Text>Allow your location to see places near you. We don’t store where you are.</Text>
          <Button label="Use my location" icon={MapPin} height={44} onPress={locate} />
        </View>
      ) : null}
      {location === "off" && area?.around === "Manchester" ? (
        <Notice
          text="Location is off for TasteDiary, so choose an area to search."
          action="Open Settings"
          onPress={() => void Linking.openSettings()}
        />
      ) : null}
      {location === "failed" ? (
        <Notice text="Couldn’t find where you are." action="Find me again" onPress={locate} />
      ) : null}

      {near ? (
        <View style={styles.area}>
          <Text size={15} colour={colours.muted} style={styles.areaName}>
            {waiting ? "Or choose where to look" : `Places ${near}`}
          </Text>
          {location === "on" && area.around !== "you" ? (
            <TextButton label="Near me" onPress={locate} />
          ) : null}
          {location === "off" && area.around === "chosen" ? (
            <TextButton label="Turn on location" onPress={() => void Linking.openSettings()} />
          ) : null}
          <TextButton
            label={waiting ? "Choose area" : "Change area"}
            onPress={() => setChoosingArea(true)}
          />
        </View>
      ) : (
        <Loading text="Finding where you are…" />
      )}

      {shown.length > 0 ? (
        <View style={{ gap: 4 }}>
          {shown.map((option) => (
            <OptionRow
              key={option.saved?.id ?? option.place.overtureId}
              option={option}
              details={detailsOf(option, showDistance)}
              onPress={() => onPick(option.place, option.saved)}
            />
          ))}
        </View>
      ) : null}
      {hasMore ? (
        <Button
          label="Show more places"
          icon={ChevronDown}
          tone="card"
          height={48}
          onPress={() => setAsked({ of: search, limit: limit + more })}
        />
      ) : null}

      {!searched ? null : download === "loading" ? (
        anyFound ? null : (
          <Loading text="Getting places for this area…" />
        )
      ) : download === "no-signal" ? (
        <Notice
          text="No signal, and this area isn’t on your phone yet. You can still add a place by hand."
          action="Try again"
          onPress={retry}
        />
      ) : download === "failed" ? (
        <Notice
          text="Couldn’t download the places here. You can still add one by hand."
          action="Try again"
          onPress={retry}
        />
      ) : (
        <>
          {shown.length + above.length > 0 ? null : (
            <Text accessibilityLiveRegion="polite" size={15} colour={colours.muted}>
              {typed
                ? `No “${typed}” ${near}. Change the area, or add it by hand.`
                : `No places ${near} yet. We only know places in the UK. Change the area, or add one by hand.`}
            </Text>
          )}
          {download === "some-missing" ? (
            <Notice
              text="Some of the places here couldn’t be downloaded."
              action="Try again"
              onPress={retry}
            />
          ) : null}
        </>
      )}

      <Button
        label={typed ? `Add “${typed}” by hand` : "Add a place by hand"}
        icon={PencilLine}
        tone="card"
        height={48}
        onPress={onHand}
      />
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push("/credits")}
        style={styles.credit}
      >
        <Text size={13} colour={colours.muted}>
          Places from Overture Maps and others. See credits
        </Text>
      </Pressable>

      {choosingArea ? (
        <AreaPicker
          start={areaMapStart(area)}
          onArea={(position) => {
            setChoosingArea(false);
            choose(position);
          }}
          onPlace={(place, known) => {
            setChoosingArea(false);
            onPick(place, known);
          }}
          onClose={() => setChoosingArea(false)}
        />
      ) : null}
    </View>
  );
}

function OptionRow({
  option: { saved, place },
  details,
  onPress,
}: {
  option: Option;
  /** The line under its name. */
  details: (string | undefined)[];
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.option, { opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600} size={17}>
          {place.name}
        </Text>
        <Text size={15} colour={colours.muted}>
          {details.filter(Boolean).join(", ")}
        </Text>
      </View>
      {!saved ? (
        <ChevronRight size={20} color={colours.muted} />
      ) : "score" in saved ? (
        <ScoreCup score={saved.score} size={36} />
      ) : (
        <WantMark size={36} />
      )}
    </Pressable>
  );
}

export function Loading({ text }: { text: string }) {
  const { colours } = useTheme();
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colours.muted} />
      <Text accessibilityLiveRegion="polite" size={15} colour={colours.muted}>
        {text}
      </Text>
    </View>
  );
}

function Notice({ text, action, onPress }: { text: string; action: string; onPress: () => void }) {
  // Beside the button, large words would break in the middle.
  const isBigText = useWindowDimensions().fontScale > 1.5;
  return (
    <View style={isBigText ? undefined : styles.notice}>
      <Text accessibilityLiveRegion="polite" size={15} style={isBigText ? undefined : { flex: 1 }}>
        {text}
      </Text>
      <TextButton label={action} onPress={onPress} />
    </View>
  );
}

export function TextButton({
  label,
  accessibilityLabel,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={{ minHeight: 44, justifyContent: "center" }}
    >
      <Text weight={600} size={15} colour={colours.accent}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: 18, gap: 14, borderRadius: 24 },
  area: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 16 },
  // With large text, the buttons go to a line of their own instead of squeezing the words out.
  areaName: { flex: 1, minWidth: "45%" },
  option: {
    minHeight: 56,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  loading: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10 },
  notice: { flexDirection: "row", alignItems: "center", gap: 16 },
  credit: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
});
