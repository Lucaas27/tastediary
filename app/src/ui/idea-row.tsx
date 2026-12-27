import { Bookmark } from "lucide-react-native";
import { memo } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { eatWords } from "../eat-words";
import type { Reviewed } from "../list-places";
import { useTheme } from "../theme";
import type { Idea } from "../where-to-eat";
import { Drawing } from "./drawing";
import { Photo } from "./photo";
import { ScoreCup } from "./score-cup";
import { SharedPhoto } from "./shared-photo";
import { Text } from "./text";

const scoreSize = 44;

/** The place's own photo, else one from someone who shared it, else the drawing for its kind. */
export function IdeaPicture({ idea, me, size }: { idea: Idea; me?: string; size: number }) {
  const { place, photo, shared } = idea;
  const style = { width: size, height: size, borderRadius: size * 0.27 };
  if (photo) return <Photo name={photo} kind={place.kind} style={style} />;
  const drawing = <Drawing kind={place.kind} style={style} />;
  const [first] = shared.filter(
    (entry): entry is typeof entry & Reviewed => (entry.visit?.photos.length ?? 0) > 0,
  );
  if (!first) return drawing;
  return (
    <SharedPhoto
      group={{ listId: first.listId, me, people: [] }}
      shots={first.visit.photos.map((one) => ({
        personId: first.personId,
        id: first.id,
        photo: one,
      }))}
      fallback={drawing}
      style={style}
    />
  );
}

/** Blue only when the score is just theirs. */
export function IdeaScore({ idea: { score, wantedBy }, size }: { idea: Idea; size: number }) {
  const { colours } = useTheme();
  if (score) {
    return (
      <ScoreCup
        score={score.value}
        size={size}
        tone={score.from === "you" ? "accent" : "highlight"}
      />
    );
  }
  return wantedBy.length > 0 ? (
    <Bookmark size={26} color={colours.highlight} />
  ) : (
    <Text weight={600} size={15} colour={colours.muted}>
      {eatWords.isNew}
    </Text>
  );
}

/** One idea: the place, its score, and why it is here. */
export const IdeaRow = memo(function IdeaRow({
  idea,
  about,
  reason,
  me,
  onPress,
}: {
  idea: Idea;
  about: string;
  reason: string;
  me?: string;
  onPress: (idea: Idea) => void;
}) {
  const { colours } = useTheme();
  // Big letters need the room more than the picture does.
  const isBigText = useWindowDimensions().fontScale > 1.2;
  const { name } = idea.place;
  const score = idea.score && `${idea.score.value} out of 10`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, about, score, reason].filter(Boolean).join(", ")}
      onPress={() => onPress(idea)}
      style={({ pressed }) => [
        styles.idea,
        { borderColor: colours.saucer, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <View style={styles.top}>
        <IdeaPicture idea={idea} me={me} size={isBigText ? 44 : 60} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight={600} size={18}>
            {name}
          </Text>
          <Text size={15} colour={colours.muted}>
            {about}
          </Text>
        </View>
        <IdeaScore idea={idea} size={scoreSize} />
      </View>
      <Text size={15} style={{ lineHeight: 21 }}>
        {reason}
      </Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  idea: { gap: 9, paddingBottom: 15, borderBottomWidth: 1 },
  top: { flexDirection: "row", alignItems: "center", gap: 12 },
});
