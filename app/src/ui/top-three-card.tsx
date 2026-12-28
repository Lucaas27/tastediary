import { StyleSheet, View } from "react-native";
import { showTopThree, useProfile } from "../account";
import { peopleYouKnow, useLists } from "../lists";
import { useSharing } from "../sharing";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Text } from "./text";
import { useWork } from "./work";

/**
 * Tells someone that others can see their three best places, before anyone does. Only once, and only with
 * someone to see them. Settings has a switch for later.
 */
export function TopThreeCard() {
  const { colours } = useTheme();
  const { lists } = useLists();
  const sharers = useSharing().people;
  const topThree = useProfile()?.topThree;
  const { busy, problem, run } = useWork();
  if (topThree !== null || sharers.length + peopleYouKnow("", { lists }).length === 0) return null;
  return (
    <View style={[styles.card, { backgroundColor: colours.card }]}>
      <Text accessibilityRole="header" weight={600} size={17}>
        Show your top three places?
      </Text>
      <Text colour={colours.muted} size={15} style={{ lineHeight: 22 }}>
        People at your table, in a list with you, or who you share scores with would see them on
        your profile: name, address and your average score. They come from your whole diary, except
        places you added by hand and scores you hide.
      </Text>
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      <View style={styles.answers}>
        <Button
          label="Show them"
          height={46}
          disabled={busy}
          onPress={() => run(() => showTopThree(true))}
          style={styles.answer}
        />
        <Button
          label="Keep them private"
          tone="float"
          height={46}
          disabled={busy}
          onPress={() => run(() => showTopThree(false))}
          style={styles.answer}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 22, padding: 18, gap: 8 },
  answers: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 6 },
  answer: { flexGrow: 1, borderRadius: 14 },
});
