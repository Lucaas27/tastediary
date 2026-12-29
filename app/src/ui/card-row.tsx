import type { ReactNode } from "react";
import { Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import type { Kind } from "../places";
import { useTheme } from "../theme";
import { Drawing } from "./drawing";
import { Photo } from "./photo";
import { Text } from "./text";

/** How big what it starts with is. */
export const cardPicture = 62;

/** A photo, or the drawing of its kind of place until there is one. For a person, their face. */
type Start = { photo?: string; kind: Kind } | { face: ReactNode };

/** A row of Taste on a card of its own. */
export function CardRow({
  title,
  lines,
  label,
  onPress,
  style,
  children,
  ...start
}: Start & {
  title: string;
  lines: string[];
  /** For screen readers, all that the row says. */
  label: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  /** What is at its end. */
  children: ReactNode;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
        style,
      ]}
    >
      {"face" in start ? (
        start.face
      ) : start.photo ? (
        <Photo name={start.photo} kind={start.kind} style={styles.picture} />
      ) : (
        <Drawing kind={start.kind} style={styles.picture} />
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600} size={18}>
          {title}
        </Text>
        {lines.map((line) => (
          <Text key={line} size={15} colour={colours.muted}>
            {line}
          </Text>
        ))}
      </View>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 14, padding: 12, borderRadius: 20 },
  picture: { width: cardPicture, height: cardPicture, borderRadius: 15 },
});
