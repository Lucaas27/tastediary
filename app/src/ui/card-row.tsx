import type { ReactNode } from "react";
import { Pressable, type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import type { Kind } from "../places";
import { useTheme } from "../theme";
import { Drawing } from "./drawing";
import { Photo } from "./photo";
import { Text } from "./text";

/** A row of Taste on a card of its own, with a photo, or the drawing of its kind of place until there is one. */
export function CardRow({
  photo,
  kind,
  title,
  lines,
  label,
  onPress,
  style,
  children,
}: {
  photo?: string;
  kind: Kind;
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
      {photo ? (
        <Photo name={photo} kind={kind} style={styles.picture} />
      ) : (
        <Drawing kind={kind} style={styles.picture} />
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
  picture: { width: 62, height: 62, borderRadius: 15 },
});
