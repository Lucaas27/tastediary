import { StyleSheet, View } from "react-native";
import { noteToldOfTopThree, useProfile } from "../account";
import { sharesMeals, useSharing } from "../sharing";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Text } from "./text";
import { useWork } from "./work";

/**
 * Tells someone that their table sees their three best places. Only once, and only with someone there who
 * does. Settings has the switch.
 */
export function TopThreeCard() {
  const { colours } = useTheme();
  const hasTable = useSharing().people.some(sharesMeals);
  const isNew = useProfile()?.topThreeChosen === false;
  const { busy, problem, run } = useWork();
  if (!isNew || !hasTable) return null;
  return (
    <View style={[styles.card, { backgroundColor: colours.card }]}>
      <Text accessibilityRole="header" weight={600} size={17}>
        Your table can see your top three places
      </Text>
      <Text colour={colours.muted} size={15} style={{ lineHeight: 22 }}>
        They show on your profile with your average scores, from your whole diary. You can turn this
        off in Settings.
      </Text>
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      <Button
        label="Got it"
        height={46}
        disabled={busy}
        onPress={() => run(noteToldOfTopThree)}
        style={styles.answer}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 22, padding: 18, gap: 8 },
  answer: { borderRadius: 14, marginTop: 6 },
});
