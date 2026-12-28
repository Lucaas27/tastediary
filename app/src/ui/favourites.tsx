import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useShownTopThree } from "../hidden-scores";
import { addressToTellApart, photosOf, type Place, usePlaces } from "../places";
import { useTheme } from "../theme";
import { Drawing } from "./drawing";
import { Photo } from "./photo";
import { ScoreCup } from "./score-cup";
import { Text } from "./text";

const best = 124;

/** The three places with the best scores, served on plates, with the best one largest. */
export function Favourites() {
  const { colours } = useTheme();
  const [first, second, third] = usePlaces();
  if (!first) {
    return (
      <Text colour={colours.muted} style={{ lineHeight: 24 }}>
        The places you score highest show here, once you’ve logged a visit.
      </Text>
    );
  }
  return (
    <View style={styles.table}>
      {served([first, second, third].filter((one) => one !== undefined)).map((place) => (
        <Mine key={place.id} place={place} size={place === first ? best : 100} />
      ))}
    </View>
  );
}

/** The best one goes in the middle, as soon as there are three. */
const served = <T,>([first, second, third]: T[]) =>
  [third === undefined ? undefined : second, first, third ?? second].filter(
    (one) => one !== undefined,
  );

/**
 * The three best places of someone else, with drawings, because their photos may not be for you. Nothing
 * while there are none, whatever the reason.
 */
export function TopThree({ personId }: { personId?: string }) {
  const places = useShownTopThree(personId);
  if (places.length === 0) return null;
  return (
    <View style={{ gap: 14 }}>
      <Text accessibilityRole="header" weight={600} size={20}>
        {places.length < 3 ? "Top places" : "Top three places"}
      </Text>
      <View style={styles.table}>
        {served(places).map((place) => {
          const size = place === places[0] ? best : 100;
          return (
            <View
              key={place.key}
              accessible
              accessibilityLabel={[place.name, place.address, `${place.score} out of 10`]
                .filter(Boolean)
                .join(", ")}
              style={[styles.place, { width: size }]}
            >
              <Plate name={place.name} address={place.address} score={place.score} size={size}>
                <Drawing kind={place.kind} style={insideOf(size)} />
              </Plate>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const insideOf = (size: number) => ({
  width: size - 14,
  height: size - 14,
  borderRadius: size / 2,
});

function Mine({ place, size }: { place: Place; size: number }) {
  const router = useRouter();
  const [photo] = photosOf(place);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[place.name, addressToTellApart(place), `${place.score} out of 10`]
        .filter(Boolean)
        .join(", ")}
      onPress={() => router.push({ pathname: "/place/[id]", params: { id: place.id } })}
      style={({ pressed }) => [styles.place, { width: size, opacity: pressed ? 0.8 : 1 }]}
    >
      <Plate name={place.name} score={place.score} size={size}>
        {photo ? (
          <Photo name={photo} kind={place.kind} style={insideOf(size)} />
        ) : (
          <Drawing kind={place.kind} style={insideOf(size)} />
        )}
      </Plate>
    </Pressable>
  );
}

function Plate({
  name,
  address,
  score,
  size,
  children,
}: {
  name: string;
  address?: string;
  score: number;
  size: number;
  /** What is on it. */
  children: ReactNode;
}) {
  const { colours } = useTheme();
  return (
    <>
      <View
        style={[
          styles.plate,
          {
            // Smaller plates start lower, so that all the names line up.
            marginTop: best - size,
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: colours.saucer,
          },
        ]}
      >
        {children}
        <View style={[styles.cup, { backgroundColor: colours.background }]}>
          <ScoreCup score={score} size={46} />
        </View>
      </View>
      <View style={{ gap: 2 }}>
        <Text
          weight={600}
          size={15}
          numberOfLines={2}
          maxFontSizeMultiplier={1.3}
          style={{ textAlign: "center" }}
        >
          {name}
        </Text>
        {address ? (
          <Text
            size={13}
            colour={colours.muted}
            numberOfLines={2}
            maxFontSizeMultiplier={1.3}
            style={{ textAlign: "center" }}
          >
            {address}
          </Text>
        ) : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  table: { flexDirection: "row", justifyContent: "space-evenly", alignItems: "flex-start" },
  place: { gap: 22, alignItems: "center" },
  plate: { alignItems: "center", justifyContent: "center" },
  // Rests on the plate's edge.
  cup: { position: "absolute", bottom: -18, padding: 4, borderRadius: 27 },
});
