import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { HiddenPhoto as Hidden } from "../account";
import { useTheme } from "../theme";
import { Text } from "./text";

/** Nobody sees it, not even its author, so this can't point at it. */
const flagged = (what: string) =>
  `We’ve hidden ${what} because it may contain nudity. If we got this wrong, you can ask us to look again.`;
/** They can ask once. */
const decidedOn = (what: string) =>
  `We looked again at ${what} and decided to keep it hidden, because it may contain nudity.`;

const words = {
  waiting: "This photo is being checked. Other people can’t see it yet.",
  failed: "We couldn’t check this photo, so other people can’t see it. Try adding it again.",
};

/** Tells someone why others can't see a photo of theirs, or why nobody can. They can ask about that. */
export function HiddenPhoto({
  hidden: { id, why, asked, decided },
  what = "a photo from this visit",
  children,
}: {
  hidden: Hidden;
  /** What was hidden, if it was flagged. */
  what?: string;
  /** The photo, small, unless it is on the screen already. */
  children?: ReactNode;
}) {
  const { colours } = useTheme();
  const router = useRouter();
  return (
    <View style={styles.row}>
      {children}
      <View style={{ flex: 1 }}>
        <Text size={15} colour={colours.muted} style={{ lineHeight: 21 }}>
          {why !== "flagged" ? words[why] : decided ? decidedOn(what) : flagged(what)}
        </Text>
        {why !== "flagged" || decided ? null : asked ? (
          <Text size={15} weight={600} style={styles.asked}>
            You’ve asked us to look again.
          </Text>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: "/contact", params: { photo: id } })}
            style={styles.ask}
          >
            <Text weight={600} colour={colours.accent}>
              Ask us to look again
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 12 },
  ask: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  asked: { paddingVertical: 8 },
});
