import { Link, useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { countOf, dateName } from "../places";
import { layTable, mostPlates } from "../table";
import type { Period, Plate, Taste } from "../taste";
import { onPicture, useTheme } from "../theme";
import { Button } from "./button";
import { Drawing } from "./drawing";
import { kindColours } from "./kind-colours";
import { kindIcons } from "./kind-pill";
import { Photo } from "./photo";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";

/** A plate for each place you went to most, bigger the more you went. Tap one to see it below. */
export function YourTable({
  table,
  kinds,
  visits,
  period,
}: Pick<Taste, "table" | "kinds" | "visits"> & { period: Period }) {
  const { colours } = useTheme();
  const router = useRouter();
  const width = useWindowDimensions().width - 40;
  const plates = useMemo(() => table.slice(0, mostPlates), [table]);
  const laid = useMemo(() => layTable(plates, width), [plates, width]);
  const [tapped, setTapped] = useState<string>();
  const chosen = plates.find(({ place }) => place.id === tapped) ?? plates[0]!;
  const hasMore = table.length > plates.length;
  return (
    <View style={{ gap: 18 }}>
      <View style={{ gap: 2 }}>
        <Text accessibilityRole="header" weight={600} size={20}>
          {period === "all" ? "Your plates" : `Your ${period} plates`}
        </Text>
        <Text size={15} colour={colours.muted}>
          {countOf(visits, "visit")} to {countOf(table.length, "place")}.
          {hasMore ? ` Here are the ${mostPlates} you went to most.` : ""}
        </Text>
      </View>
      <View style={{ height: laid.height }}>
        {plates.map((plate, index) => (
          <OnePlate
            key={plate.place.id}
            plate={plate}
            {...laid.plates[index]!}
            isChosen={plate === chosen}
            onPress={() => setTapped(plate.place.id)}
          />
        ))}
        {/* After every plate, so that none of them covers a number. */}
        {plates.map(({ place, visits: times }, index) => {
          if (times === 1) return null;
          const { x, y, radius } = laid.plates[index]!;
          return (
            <View
              key={place.id}
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[
                styles.count,
                {
                  right: width - x - radius,
                  top: y + radius - countSize,
                  backgroundColor: colours.accent,
                  borderColor: colours.background,
                },
              ]}
            >
              <Text weight={700} size={14} colour={colours.onAccent} maxFontSizeMultiplier={1}>
                {times}
              </Text>
            </View>
          );
        })}
      </View>
      <View style={styles.key}>
        {kinds.map(({ kind, visits: times }) => {
          const Icon = kindIcons[kind];
          return (
            <View
              key={kind}
              accessible
              accessibilityLabel={`${kind}, ${countOf(times, "visit")}`}
              style={styles.kind}
            >
              <View style={[styles.dot, { backgroundColor: kindColours[kind] }]}>
                <Icon size={12} color={onPicture.ink} strokeWidth={2.4} />
              </View>
              <Text size={14} colour={colours.muted}>
                {kind} {times}
              </Text>
            </View>
          );
        })}
      </View>
      <View style={[styles.chosen, { backgroundColor: colours.card }]}>
        <PlateRow plate={chosen} />
      </View>
      {hasMore ? (
        <Button
          label={`See all ${table.length} places`}
          tone="card"
          height={48}
          onPress={() => router.push({ pathname: "/table", params: { period } })}
          style={{ borderRadius: 14 }}
        />
      ) : null}
    </View>
  );
}

function OnePlate({
  plate: { place, visits, photo },
  x,
  y,
  radius,
  isChosen,
  onPress,
}: {
  plate: Plate;
  x: number;
  y: number;
  radius: number;
  isChosen: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  const round = (size: number) => ({ width: size, height: size, borderRadius: size / 2 });
  const food = round(2 * (radius - 12));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${place.name}, ${countOf(visits, "visit")}`}
      accessibilityHint="Shows it below"
      accessibilityState={{ selected: isChosen }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.plate,
        round(2 * radius),
        {
          left: x - radius,
          top: y - radius,
          backgroundColor: isChosen ? colours.accent : colours.saucer,
          opacity: pressed ? 0.8 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.rim,
          round(2 * (radius - 6)),
          { borderColor: kindColours[place.kind], backgroundColor: colours.background },
        ]}
      >
        {photo ? (
          <Photo name={photo} kind={place.kind} style={food} />
        ) : (
          <Drawing kind={place.kind} style={food} />
        )}
      </View>
    </Pressable>
  );
}

/** One place with how often you went. It opens the place. */
export function PlateRow({ plate: { place, visits, last, photo } }: { plate: Plate }) {
  const { colours } = useTheme();
  const day = dateName(last, "short");
  // "last on 21 Dec", but "last today".
  const when = /^\d/.test(day) ? `on ${day}` : day.toLowerCase();
  const text = visits === 1 ? `1 visit, ${when}` : `${visits} visits, last ${when}`;
  return (
    <Link href={{ pathname: "/place/[id]", params: { id: place.id } }} asChild>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${place.name}, ${text}, ${place.score} out of 10`}
        style={styles.row}
      >
        {photo ? (
          <Photo name={photo} kind={place.kind} style={styles.photo} />
        ) : (
          <Drawing kind={place.kind} style={styles.photo} />
        )}
        <View style={{ flex: 1 }}>
          <Text weight={600} size={17}>
            {place.name}
          </Text>
          <Text size={15} colour={colours.muted}>
            {text}
          </Text>
        </View>
        <ScoreCup score={place.score} size={44} />
      </Pressable>
    </Link>
  );
}

const countSize = 32;

const styles = StyleSheet.create({
  plate: { position: "absolute", alignItems: "center", justifyContent: "center" },
  rim: { borderWidth: 3, alignItems: "center", justifyContent: "center" },
  count: {
    position: "absolute",
    minWidth: countSize,
    height: countSize,
    paddingHorizontal: 6,
    borderRadius: countSize / 2,
    borderWidth: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  key: { flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 8 },
  kind: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  chosen: { borderRadius: 22, paddingHorizontal: 12, paddingVertical: 4 },
  row: { minHeight: 72, flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 8 },
  photo: { width: 56, height: 56, borderRadius: 16 },
});
