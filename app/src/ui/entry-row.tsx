import { Link } from "expo-router";
import { type ReactNode, useState } from "react";
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { useIsComing, useIsMissing } from "../outbox";
import { useVisitLine } from "../people";
import { addressToTellApart, type Entry, toDate, today } from "../places";
import { onPicture, useTheme } from "../theme";
import { Drawing } from "./drawing";
import { OwnPhotos } from "./own-photos";
import { Photo } from "./photo";
import { Rim } from "./rim";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";

/** Space at each side of a visit's card, and the same between two of them. */
const gap = 16;

/**
 * One visit in the diary, on a card: a wide photo, or a drawing until there is one, that ends in a
 * saucer's rim. A tap on the photo opens it whole, and on anything else the place.
 */
export function EntryRow({ entry }: { entry: Entry }) {
  const { colours } = useTheme();
  const { width } = useWindowDimensions();
  const { visitedOn, score, photos } = entry.visit;
  const card = [styles.card, { backgroundColor: colours.card }];
  const [photo] = photos;
  const date = toDate(visitedOn);
  const { seePhotos, viewer } = useVisitPhotos(entry);
  return (
    <>
      <EntryLink entry={entry} style={card} onSeePhotos={seePhotos}>
        <View>
          <PhotosButton onPress={seePhotos}>
            <Rim
              height={180}
              width={width - gap * 2}
              background={colours.card}
              shaded
              picture={
                photo ? (
                  <Photo name={photo} kind={entry.place.kind} style={{ flex: 1 }} />
                ) : (
                  <Drawing kind={entry.place.kind} style={{ flex: 1 }} />
                )
              }
            >
              <View style={{ flex: 1 }} />
              <View style={styles.date}>
                <Text
                  weight={600}
                  size={38}
                  colour={onPicture.ink}
                  maxFontSizeMultiplier={1.2}
                  style={{ lineHeight: 46 }}
                >
                  {date.getDate()}
                </Text>
                <Text weight={600} colour={onPicture.ink} maxFontSizeMultiplier={1.2}>
                  {weekday(visitedOn)}
                </Text>
              </View>
            </Rim>
          </PhotosButton>
          <View style={[styles.seat, { backgroundColor: colours.card }]}>
            <ScoreCup score={score} size={60} />
          </View>
        </View>
        <View style={{ paddingHorizontal: 18, paddingTop: 8, paddingBottom: 18 }}>
          <Words entry={entry} size={21} withNote />
        </View>
      </EntryLink>
      {viewer}
    </>
  );
}

/** The visit's first photo, or a drawing until there is one. */
export function EntryPicture({ entry }: { entry: Entry }) {
  const [photo] = entry.visit.photos;
  return photo ? (
    <Photo name={photo} kind={entry.place.kind} style={styles.picture} />
  ) : (
    <Drawing kind={entry.place.kind} style={styles.picture} />
  );
}

/** One visit where its day is already named above it. */
export function SmallEntryRow({ entry }: { entry: Entry }) {
  const { seePhotos, viewer } = useVisitPhotos(entry);
  return (
    <>
      <EntryLink entry={entry} style={styles.row} onSeePhotos={seePhotos}>
        <PhotosButton onPress={seePhotos}>
          <EntryPicture entry={entry} />
        </PhotosButton>
        <Words entry={entry} />
        <ScoreCup score={entry.visit.score} size={48} />
      </EntryLink>
      {viewer}
    </>
  );
}

const weekday = (day: string) =>
  day === today() ? "Today" : toDate(day).toLocaleDateString("en-GB", { weekday: "long" });

/** A visit's photos, whole and one at a time. There is nothing to open until the first is here. */
function useVisitPhotos({ place, visit: { photos } }: Entry) {
  const [isOpen, setIsOpen] = useState(false);
  const first = photos[0] ?? "";
  const isComing = useIsComing(first);
  const isMissing = useIsMissing(first);
  return {
    seePhotos: first && !isComing && !isMissing ? () => setIsOpen(true) : undefined,
    // Goes beside the link, not in it, so that a tap in here doesn't also open the place.
    viewer: isOpen ? (
      <OwnPhotos place={place} photos={photos} onClose={() => setIsOpen(false)} />
    ) : null,
  };
}

/** The part of a visit's link that opens its photos. Screen readers have an action for it instead. */
function PhotosButton({ onPress, children }: { onPress?: () => void; children: ReactNode }) {
  if (!onPress) return children;
  return (
    <Pressable testID="see-photos" accessible={false} onPress={onPress}>
      {children}
    </Pressable>
  );
}

/** All of a visit can be tapped, and opens its place, except for a photo. */
function EntryLink({
  entry,
  style,
  onSeePhotos,
  children,
}: {
  entry: Entry;
  style: StyleProp<ViewStyle>;
  onSeePhotos?: () => void;
  children: ReactNode;
}) {
  return (
    <Link href={{ pathname: "/place/[id]", params: { id: entry.place.id } }} asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityActions={onSeePhotos && [{ name: "photos", label: "See photos" }]}
        onAccessibilityAction={onSeePhotos}
        style={StyleSheet.flatten(style)}
      >
        {children}
      </Pressable>
    </Link>
  );
}

function Words({
  entry: { place, visit },
  size = 18,
  withNote = false,
}: {
  entry: Entry;
  size?: number;
  withNote?: boolean;
}) {
  const { colours } = useTheme();
  const visitLine = useVisitLine();
  const address = addressToTellApart(place);
  return (
    <View style={{ flex: 1, gap: 3 }}>
      <Text weight={600} size={size}>
        {place.name}
      </Text>
      {[visitLine(visit) || place.kind, address].filter(Boolean).map((line) => (
        <Text key={line} size={15} colour={colours.muted}>
          {line}
        </Text>
      ))}
      {withNote && visit.note ? <Text numberOfLines={4}>{visit.note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: gap, marginBottom: gap, borderRadius: 24, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 14 },
  picture: { width: 64, height: 64, borderRadius: 16 },
  date: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
    paddingHorizontal: 20,
    paddingBottom: 4,
  },
  // Rests on the rim, clear of the words below.
  seat: {
    position: "absolute",
    right: 20,
    bottom: 2,
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
  },
});
