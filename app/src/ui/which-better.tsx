import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { answerBest, justNow } from "../after-saving";
import { type Asking, rivalOf, type Tried } from "../best-dishes";
import { addressToTellApart } from "../places";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Drawing } from "./drawing";
import { Photo } from "./photo";
import { Text } from "./text";

/** Two places with the same dish, to tap the one that was better. It is about the dish, not the place. */
export function WhichBetter({ asking }: { asking: Asking }) {
  const isBigText = useWindowDimensions().fontScale > 1.3;
  const other = rivalOf(asking);
  if (!other) return null;
  const { mine } = asking;
  return (
    <>
      <View style={[styles.two, { flexDirection: isBigText ? "column" : "row" }]}>
        <One
          tried={mine}
          about={`${mine.dish}, ${justNow(mine.visit.visitedOn)}`}
          isWide={isBigText}
          onPress={() => answerBest("mine")}
        />
        <One
          tried={other}
          about={other.dish}
          isWide={isBigText}
          onPress={() => answerBest("other")}
        />
      </View>
      <Button
        label="Can’t choose"
        tone="plain"
        height={48}
        onPress={() => answerBest("same")}
        style={styles.neither}
      />
    </>
  );
}

function One({
  tried: { place, photo },
  about,
  isWide,
  onPress,
}: {
  tried: Tried;
  about: string;
  /** One below the other, for large text. */
  isWide: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  const address = addressToTellApart(place);
  const picture = isWide ? styles.small : styles.large;
  const textAlign = isWide ? "left" : "center";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[place.name, address, about].filter(Boolean).join(", ")}
      onPress={onPress}
      style={({ pressed }) => [
        isWide ? styles.row : styles.tile,
        { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      {photo ? (
        <Photo name={photo} kind={place.kind} style={picture} />
      ) : (
        <Drawing kind={place.kind} style={picture} />
      )}
      <View style={[styles.words, isWide && { flex: 1 }]}>
        <Text weight={600} size={17} style={{ textAlign }}>
          {place.name}
        </Text>
        {address ? (
          <Text size={14} colour={colours.muted} style={{ textAlign }}>
            {address}
          </Text>
        ) : null}
        <Text size={15} colour={colours.muted} style={{ textAlign }}>
          {about}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  two: { gap: 10, marginTop: 20, marginHorizontal: 20 },
  tile: { flex: 1, padding: 9, paddingBottom: 13, gap: 9, borderRadius: 20 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, padding: 9, borderRadius: 20 },
  large: { width: "100%", height: 104, borderRadius: 13 },
  small: { width: 84, height: 84, borderRadius: 13 },
  words: { gap: 2 },
  neither: { marginTop: 8, marginHorizontal: 20 },
});
