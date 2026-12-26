import { useRouter } from "expo-router";
import { type ReactNode, useMemo, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { askDiary } from "../diary-ask";
import { countOf, listed, type Place } from "../places";
import { useTheme } from "../theme";
import {
  type Been,
  type Circle,
  circleName,
  type CountryBeen,
  drawUk,
  drawWorld,
  whereBeen,
} from "../towns-been";
import { Button } from "./button";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";

/** The list starts with this many. The button is never for just one more. */
const few = 5;
type Area = "uk" | "world";

/** The towns and countries this person has been to, on a map and in a list. Each opens on the diary's own map. */
export function WhereBeen({ places }: { places: Place[] }) {
  const { colours } = useTheme();
  const router = useRouter();
  const { towns, countries, unplaced } = useMemo(() => whereBeen(places), [places]);
  const [picked, setPicked] = useState<Area>();
  const [isLong, setIsLong] = useState(false);
  if (countries.length === 0) return null;
  const view = picked ?? (towns.length > 0 ? "uk" : "world");
  const open = (chosen: Been[]) => {
    askDiary(chosen.flatMap((been) => been.places.map(({ id }) => id)));
    router.navigate("/");
  };
  const shown = view === "uk" ? towns : countries;
  const count = shown.reduce((sum, been) => sum + been.places.length, 0);
  const isShort = !isLong && shown.length > few + 1;
  const [one, many] = view === "uk" ? ["town", "towns"] : ["country", "countries"];
  return (
    <View style={{ gap: 18 }}>
      <View style={styles.top}>
        <View style={{ gap: 2, flexGrow: 1 }}>
          <Text accessibilityRole="header" weight={600} size={20}>
            Where you’ve been
          </Text>
          <Text size={15} colour={colours.muted}>
            {shown.length === 0
              ? "Nowhere in the UK yet"
              : `${countOf(shown.length, one!, many)}, ${countOf(count, "place")}`}
          </Text>
        </View>
        <Switcher
          view={view}
          onChange={(next) => {
            setPicked(next);
            setIsLong(false);
          }}
        />
      </View>
      {view === "uk" ? <UkMap towns={towns} onOpen={open} /> : <WorldMap countries={countries} />}
      {shown.length > 0 ? (
        <View>
          {(isShort ? shown.slice(0, few) : shown).map((been, index) => (
            <Row key={been.id} been={been} isFirst={index === 0} onPress={() => open([been])} />
          ))}
        </View>
      ) : null}
      {isShort ? (
        <Button
          label={`Show all ${shown.length} ${many}`}
          tone="card"
          height={48}
          onPress={() => setIsLong(true)}
          style={{ borderRadius: 14 }}
        />
      ) : null}
      {unplaced > 0 ? (
        <Text size={14} colour={colours.muted}>
          {unplaced === 1
            ? "1 more place has no pin, so it isn’t here."
            : `${unplaced} more places have no pin, so they aren’t here.`}
        </Text>
      ) : null}
    </View>
  );
}

function Switcher({ view, onChange }: { view: Area; onChange: (view: Area) => void }) {
  const { colours } = useTheme();
  return (
    <View style={[styles.switch, { backgroundColor: colours.card }]}>
      {(["uk", "world"] as const).map((option) => {
        const selected = option === view;
        return (
          <Pressable
            key={option}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            hitSlop={{ top: 6, bottom: 6 }}
            onPress={() => onChange(option)}
            style={[styles.option, selected && { backgroundColor: colours.ink }]}
          >
            <Text
              weight={600}
              size={15}
              colour={selected ? colours.background : colours.muted}
              maxFontSizeMultiplier={1.4}
            >
              {option === "uk" ? "UK" : "World"}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Row({
  been: { name, places },
  isFirst,
  onPress,
}: {
  been: Been;
  isFirst: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  const [best] = places;
  const text =
    places.length === 1 ? best.name : `${countOf(places.length, "place")}, best is ${best.name}`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${text}, ${best.score} out of 10`}
      accessibilityHint="Opens it on your map"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { borderColor: colours.card, borderTopWidth: isFirst ? 0 : 1, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text weight={600} size={17}>
          {name}
        </Text>
        <Text size={15} colour={colours.muted}>
          {text}
        </Text>
      </View>
      <ScoreCup score={best.score} size={44} />
    </Pressable>
  );
}

/** Land as rows of dots, brighter where you've been. */
function Dots({
  land,
  lit,
  width,
  height,
  viewBox,
  litSize,
}: {
  land: string;
  lit: string;
  width: number;
  height: number;
  viewBox?: string;
  litSize: number;
}) {
  const { colours } = useTheme();
  return (
    <Svg width={width} height={height} viewBox={viewBox}>
      <Path
        d={land}
        stroke={colours.muted}
        strokeOpacity={0.38}
        strokeWidth={2.9}
        strokeLinecap="round"
      />
      <Path d={lit} stroke={colours.accent} strokeWidth={litSize} strokeLinecap="round" />
    </Svg>
  );
}

const Picture = ({ children }: { children: ReactNode }) => (
  <View
    pointerEvents="none"
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
  >
    {children}
  </View>
);

function UkMap({ towns, onOpen }: { towns: Been[]; onOpen: (towns: Been[]) => void }) {
  const width = useWindowDimensions().width - 40;
  const { height, land, lit, circles } = useMemo(() => drawUk(towns, width), [towns, width]);
  return (
    <View style={{ width, height }}>
      <Picture>
        <Dots land={land} lit={lit} width={width} height={height} litSize={2.9} />
      </Picture>
      {circles.map((circle) => (
        <TownCircle key={circle.towns[0].id} circle={circle} onPress={() => onOpen(circle.towns)} />
      ))}
    </View>
  );
}

function WorldMap({ countries }: { countries: CountryBeen[] }) {
  const width = useWindowDimensions().width - 40;
  const world = useMemo(() => drawWorld(countries), [countries]);
  return (
    <Picture>
      <Dots
        land={world.land}
        lit={world.lit}
        width={width}
        height={(world.height * width) / world.width}
        viewBox={`0 0 ${world.width} ${world.height}`}
        litSize={4.6}
      />
    </Picture>
  );
}

function TownCircle({ circle, onPress }: { circle: Circle; onPress: () => void }) {
  const { colours } = useTheme();
  const { towns, places, x, y, size, label } = circle;
  return (
    <>
      {label ? (
        <Text
          accessible={false}
          accessibilityElementsHidden
          weight={600}
          size={14}
          maxFontSizeMultiplier={1}
          numberOfLines={1}
          style={[
            styles.name,
            label,
            {
              textAlign:
                label.left > x ? "left" : label.left + label.width < x ? "right" : "center",
              textShadowColor: colours.background,
            },
          ]}
        >
          {circleName(circle)}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${listed(towns.map(({ name }) => name))}, ${countOf(places, "place")}`}
        accessibilityHint="Opens it on your map"
        hitSlop={Math.max(0, (44 - size) / 2)}
        onPress={onPress}
        style={({ pressed }) => [
          styles.circle,
          {
            left: x - size / 2,
            top: y - size / 2,
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor: colours.background,
            backgroundColor: colours.accent,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <Text weight={700} size={13} colour={colours.onAccent} maxFontSizeMultiplier={1}>
          {places}
        </Text>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  // In large text the switch goes below the words.
  top: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 },
  switch: { flexDirection: "row", borderRadius: 22, padding: 4 },
  option: { minHeight: 36, paddingHorizontal: 16, borderRadius: 18, justifyContent: "center" },
  circle: { position: "absolute", borderWidth: 3, alignItems: "center", justifyContent: "center" },
  name: {
    position: "absolute",
    height: 20,
    lineHeight: 20,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 4,
  },
  row: { minHeight: 68, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 14 },
});
