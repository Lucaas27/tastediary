import { useRouter } from "expo-router";
import { ChevronRight } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { openIdea } from "../idea-opened";
import { pageOf } from "../people";
import { countOf, photosOf, type PlaceInfo, samePlace, useWants } from "../places";
import { nameOnPhone, type Sharer } from "../sharing";
import { useTheme } from "../theme";
import { whereIs } from "../towns-been";
import {
  agreeWords,
  type Loved,
  type Twin,
  useFreshTable,
  useLoved,
  useTwin,
  useTwinOrMaybe,
} from "../twin";
import { Drawing } from "./drawing";
import { PersonFace } from "./person-face";
import { Photo } from "./photo";
import { ScoreCup } from "./score-cup";
import { useFew } from "./show-more";
import { Text } from "./text";

const title = "Your taste twin";
/** How many places it starts with. */
const mostAtFirst = 3;

/** Whose scores are closest to yours, in Taste. Nothing at all while nobody's are. */
export function TasteTwinRow() {
  const { colours } = useTheme();
  const router = useRouter();
  useFreshTable();
  const { twin, maybe } = useTwinOrMaybe();
  const person = (twin ?? maybe)?.person;
  if (!person) return null;
  const name = nameOnPhone(person);
  const first = twin ? name : `Could it be ${name}?`;
  const second = twin
    ? agreeWords(twin)
    : `${countOf(maybe!.left, "more place")} you’ve both scored will tell`;
  return (
    <View style={{ gap: 14 }}>
      <Text accessibilityRole="header" weight={600} size={20}>
        {title}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${first}${twin ? "," : ""} ${second}`}
        onPress={() => router.push(pageOf(name, person.id))}
        style={({ pressed }) => [
          styles.row,
          { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
        ]}
      >
        <PersonFace person={{ name, visits: 0, sharer: person }} size={46} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight={600} size={17}>
            {first}
          </Text>
          <Text size={15} colour={colours.muted}>
            {second}
          </Text>
        </View>
        <ChevronRight size={20} color={colours.muted} />
      </Pressable>
    </View>
  );
}

/** The top of your twin's page. Nothing on anyone else's. */
export function TasteTwin({ sharer }: { sharer: Sharer }) {
  const twin = useTwin();
  return twin?.person.id === sharer.id ? <Compared twin={twin} /> : null;
}

function Compared({ twin }: { twin: Twin }) {
  const { colours } = useTheme();
  const router = useRouter();
  const name = nameOnPhone(twin.person);
  const { shown, more } = useFew(useLoved(twin), mostAtFirst, "places");
  return (
    <View style={styles.block}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" weight={600} size={20}>
          {title}
        </Text>
        <Text colour={colours.muted}>{agreeWords(twin)}</Text>
      </View>
      {shown.length > 0 ? (
        <Part title={`${name} loved, and you haven’t been`}>
          {shown.map((one) => (
            <LovedRow key={one.place.overtureId} {...one} name={name} personId={twin.person.id} />
          ))}
          {more}
        </Part>
      ) : null}
      {twin.disagreements.length > 0 ? (
        <Part title="Where you don’t agree">
          {twin.disagreements.map(({ place, mine, theirs }) => (
            <PlaceLine
              key={place.id}
              place={place}
              photo={photosOf(place)[0]}
              label={`Your score, ${mine} out of 10, ${name}’s score, ${theirs} out of 10`}
              onPress={() => router.push({ pathname: "/place/[id]", params: { id: place.id } })}
            >
              <Cup score={mine} whose="You" />
              <Cup score={theirs} whose={name} isTheirs />
            </PlaceLine>
          ))}
        </Part>
      ) : null}
    </View>
  );
}

function Part({ title: words, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <Text accessibilityRole="header" weight={600} size={17}>
        {words}
      </Text>
      {children}
    </View>
  );
}

function LovedRow({ place, score, name, personId }: Loved & { name: string; personId: string }) {
  const router = useRouter();
  const want = useWants().find((one) => samePlace(one, place));
  const open = () => {
    if (want) return router.push({ pathname: "/place/[id]", params: { id: want.id } });
    openIdea({
      idea: {
        place,
        score: { value: score, from: "sharers", by: [{ who: personId, score }], people: 1 },
        shared: [],
      },
      reason: `Your taste twin ${name} loved it`,
    });
    router.push("/idea");
  };
  return (
    <PlaceLine place={place} label={`${name}’s score, ${score} out of 10`} onPress={open}>
      <ScoreCup score={score} size={cup} tone="highlight" label={null} />
    </PlaceLine>
  );
}

/** A place with its town, which says more of somewhere new than its street. */
function PlaceLine({
  place,
  photo,
  label,
  onPress,
  children,
}: {
  place: PlaceInfo;
  photo?: string;
  /** The scores in words. */
  label: string;
  onPress: () => void;
  children: ReactNode;
}) {
  const { colours } = useTheme();
  // In large text the cups go below the name, which would otherwise break inside a word.
  const isBigText = useWindowDimensions().fontScale > 1.2;
  const town = place.position && whereIs(place.position).city?.name;
  const about = [place.kind, town ?? place.address].filter(Boolean).join(", ");
  const cups = <View style={styles.cups}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[place.name, about, label].join(", ")}
      onPress={onPress}
      style={({ pressed }) => [styles.place, { opacity: pressed ? 0.8 : 1 }]}
    >
      {photo ? (
        <Photo name={photo} kind={place.kind} style={styles.picture} />
      ) : (
        <Drawing kind={place.kind} style={styles.picture} />
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600} size={17}>
          {place.name}
        </Text>
        <Text size={15} colour={colours.muted}>
          {about}
        </Text>
        {isBigText ? cups : null}
      </View>
      {isBigText ? null : cups}
    </Pressable>
  );
}

const cup = 46;

/** With whose it is below, because colour alone wouldn't say. */
function Cup({ score, whose, isTheirs }: { score: number; whose: string; isTheirs?: boolean }) {
  const { colours } = useTheme();
  return (
    <View style={styles.cup}>
      <ScoreCup score={score} size={cup} tone={isTheirs ? "highlight" : "accent"} label={null} />
      <Text size={12} colour={colours.muted} numberOfLines={1} maxFontSizeMultiplier={1.6}>
        {whose}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14, borderRadius: 20 },
  block: { gap: 18, marginHorizontal: 20, marginTop: 20 },
  place: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 14 },
  picture: { width: 60, height: 60, borderRadius: 16 },
  cups: { flexDirection: "row", gap: 8 },
  cup: { alignItems: "center", gap: 2, maxWidth: 72 },
});
