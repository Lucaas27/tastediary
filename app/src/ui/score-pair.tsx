import { Plus, UsersRound } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { type Cups, type Group, nameOf, whoseCup } from "../list-places";
import { useTheme } from "../theme";
import { MemberFace } from "./member-face";
import { useCupLink } from "./profile-link";
import { ScoreCup } from "./score-cup";

/** Whose scores they are, in words. On screen only the badges say it. */
export const myScoreLabel = (score: number) => `Your score, ${score} out of 10`;
export function otherScoreLabel(group: Group, other: NonNullable<Cups["other"]>) {
  const person = whoseCup(other);
  const whose = person === undefined ? "Everyone’s scores" : `${nameOf(group, person)}’s score`;
  if ("hidden" in other)
    return `${whose}, hidden until you add how ${group.isMeal ? "it" : "that visit"} was`;
  return "personId" in other
    ? `${whose}, ${other.score} out of 10`
    : `Average of ${other.people} people, ${other.score} out of 10`;
}

/** How wide two cups are, with room around them on a rim. */
export const pairWidth = (size: number) => size * 2 + 12;

/** Your score in blue, or a "+" if you haven't been. */
export function MyCup({
  group,
  score,
  size,
  onAdd,
  addLabel,
}: {
  group: Group;
  score?: number;
  size: number;
  onAdd: () => void;
  addLabel: string;
}) {
  const { colours } = useTheme();
  const badge = group.me ? (
    <MemberFace plain group={group} personId={group.me} size={badgeSize(size)} />
  ) : null;
  if (score !== undefined) {
    return (
      <Badged size={size} badge={badge}>
        <ScoreCup score={score} size={size} label={myScoreLabel(score)} />
      </Badged>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={addLabel}
      hitSlop={size < 44 ? 6 : 0}
      onPress={onAdd}
      style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
    >
      <Badged size={size} badge={badge}>
        <View
          style={[
            styles.add,
            { width: size, height: size, borderRadius: size / 2, borderColor: colours.accent },
          ]}
        >
          <Plus size={size * 0.38} color={colours.accent} />
        </View>
      </Badged>
    </Pressable>
  );
}

/** An amber cup with whose it is, that does nothing by itself. */
export function PlainOtherCup({
  group,
  other,
  size,
  label,
}: {
  group: Group;
  other: NonNullable<Cups["other"]>;
  size: number;
  label: string | null;
}) {
  const { colours } = useTheme();
  const small = badgeSize(size);
  const person = whoseCup(other);
  return (
    <Badged
      size={size}
      badge={
        person !== undefined ? (
          <MemberFace plain group={group} personId={person} size={small} />
        ) : (
          <View
            testID="group-badge"
            style={[
              styles.add,
              {
                borderWidth: 0,
                width: small,
                height: small,
                borderRadius: small / 2,
                backgroundColor: colours.ink,
              },
            ]}
          >
            <UsersRound size={small * 0.62} color={colours.background} strokeWidth={2.4} />
          </View>
        )
      }
    >
      <ScoreCup
        score={"hidden" in other ? "?" : other.score}
        size={size}
        tone="highlight"
        label={label}
      />
    </Badged>
  );
}

/** One other person's score, which opens their profile, or everyone's average. In amber, or "?" if hidden. */
export function OtherCup({
  group,
  other,
  size,
  isInRow = false,
  onPress,
}: {
  group: Group;
  other: NonNullable<Cups["other"]>;
  size: number;
  /** The row around it is a button, which says this score and has an action for the profile. */
  isInRow?: boolean;
  /** Instead of opening the profile. */
  onPress?: () => void;
}) {
  const link = useCupLink(group, other);
  const press = onPress ?? link?.open;
  const label = otherScoreLabel(group, other);
  const cup = (
    <PlainOtherCup
      group={group}
      other={other}
      size={size}
      label={press && !isInRow ? null : label}
    />
  );
  if (!press) return cup;
  return (
    <Pressable
      testID="other-cup"
      accessible={!isInRow}
      accessibilityRole="button"
      accessibilityLabel={isInRow ? undefined : label}
      accessibilityHint={onPress ? "Shows what they had" : "Opens their profile"}
      onPress={press}
      style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
    >
      {cup}
    </Pressable>
  );
}

export const badgeSize = (cup: number) => Math.round(cup * 0.4);

/** Rests a badge on the foot of a cup. Colour alone wouldn't say whose it is. */
export function Badged({
  size,
  badge,
  children,
}: {
  size: number;
  badge: ReactNode;
  children: ReactNode;
}) {
  const { colours } = useTheme();
  const small = badgeSize(size);
  return (
    <View style={{ width: size, height: size + small * 0.5, alignItems: "center" }}>
      {children}
      {badge ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[styles.badge, { borderRadius: small, borderColor: colours.background }]}
        >
          {badge}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  add: { alignItems: "center", justifyContent: "center", borderWidth: 2 },
  badge: { position: "absolute", bottom: 0, borderWidth: 2 },
});
