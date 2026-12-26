import { CircleAlert } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { useTheme } from "../theme";
import { checkWords } from "../voice-words";
import { Text } from "./text";

/** For the label of what a tag is on, because a screen reader reads that as one. */
export const spokenCheck = checkWords.tag.toLocaleLowerCase("en-GB");

/**
 * Marks what was heard but isn't certain. It says so in words, not only in colour. One word keeps its
 * width beside a long name, and more than that may wrap.
 */
export function CheckTag({ children }: { children?: string }) {
  const { colours } = useTheme();
  return (
    <View
      style={[styles.tag, { backgroundColor: colours.highlight, flexShrink: children ? 1 : 0 }]}
    >
      <CircleAlert size={13} color={colours.onHighlight} strokeWidth={2.5} />
      <Text weight={600} size={13} colour={colours.onHighlight} style={{ flexShrink: 1 }}>
        {children ?? checkWords.tag}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    alignSelf: "center",
    borderRadius: 9,
    paddingHorizontal: 7,
    paddingVertical: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
});
