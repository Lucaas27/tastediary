import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { facePhoto, useLists } from "../lists";
import { type Account, answerRequest } from "../sharing";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Face } from "./face";
import { Text } from "./text";
import { useWork } from "./work";

/** Someone in a list with you who asked to share scores, until you answer. */
export function RequestCard({ from }: { from: Account }) {
  const { colours } = useTheme();
  const router = useRouter();
  const { busy, problem, run } = useWork();
  const shared = useLists().lists.find(({ people }) =>
    people.some((one) => one.id === from.id && one.joined),
  );
  return (
    <View style={[styles.card, { backgroundColor: colours.card }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <Face name={from.name} photo={facePhoto(from)} size={44} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight={600} size={17}>
            {`${from.name} wants to share scores with you`}
          </Text>
          {shared ? (
            <Text size={15} colour={colours.muted}>
              {`You’re both in ${shared.name}.`}
            </Text>
          ) : null}
        </View>
      </View>
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      <View style={styles.answers}>
        <Button
          label="See what you’d share"
          height={46}
          disabled={busy}
          onPress={() => router.push({ pathname: "/together", params: { from: from.id } })}
          style={styles.answer}
        />
        <Button
          label="No thanks"
          accessibilityLabel={`No thanks, ${from.name}`}
          tone="float"
          height={46}
          disabled={busy}
          onPress={() => run(async () => void (await answerRequest(from.id, undefined)))}
          style={styles.answer}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14, padding: 16, borderRadius: 24 },
  // Side by side while they fit, and one above the other in large text.
  answers: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  answer: { flexGrow: 1, borderRadius: 14 },
});
