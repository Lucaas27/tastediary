import { Link } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { lovedMatches, noteAround } from "../diary-search";
import { ratingWords } from "../dish-ratings";
import { useVisitLine } from "../people";
import { addressToTellApart, capital, dateName, type Entry, type Want } from "../places";
import { useTheme } from "../theme";
import { EntryPicture } from "./entry-row";
import { Marked } from "./marked";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";
import { WantMark } from "./want-mark";

/** One visit that was found. `end` stands where its score would, such as what it cost. */
export function FoundVisit({
  entry,
  typed = "",
  end,
}: {
  entry: Entry;
  typed?: string;
  end?: ReactNode;
}) {
  const { place, visit } = entry;
  const visitLine = useVisitLine();
  const note = noteAround(visit.note, typed);
  // Says why it comes before the others.
  const loved = lovedMatches(typed, entry);
  return (
    <Row
      id={place.id}
      picture={<EntryPicture entry={entry} />}
      title={place.name}
      lines={[
        visitLine(visit) || place.kind,
        loved.length > 0 ? `${ratingWords.loved}: ${loved.join(", ")}` : undefined,
        note && `“${note}”`,
        [capital(dateName(visit.visitedOn)), addressToTellApart(place)].filter(Boolean).join(", "),
      ]}
      end={end ?? <ScoreCup score={visit.score} size={48} />}
      typed={typed}
    />
  );
}

export function FoundWant({ want, typed }: { want: Want; typed: string }) {
  const note = noteAround(want.note, typed);
  return (
    <Row
      id={want.id}
      title={want.name}
      lines={[
        [want.kind, addressToTellApart(want)].filter(Boolean).join(", "),
        note && `“${note}”`,
      ]}
      end={<WantMark size={44} />}
      typed={typed}
    />
  );
}

function Row({
  id,
  picture,
  title,
  lines,
  end,
  typed,
}: {
  id: string;
  picture?: ReactNode;
  title: string;
  lines: (string | undefined)[];
  end: ReactNode;
  typed: string;
}) {
  const { colours } = useTheme();
  return (
    <Link href={{ pathname: "/place/[id]", params: { id } }} asChild>
      <Pressable accessibilityRole="button" style={styles.row}>
        {picture}
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight={600} size={18}>
            <Marked text={title} typed={typed} />
          </Text>
          {lines.filter(Boolean).map((line) => (
            <Text key={line} size={15} colour={colours.muted} numberOfLines={3}>
              <Marked text={line!} typed={typed} />
            </Text>
          ))}
        </View>
        {end}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 14, marginBottom: 20 },
});
