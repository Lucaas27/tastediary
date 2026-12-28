import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { facePhoto, useLists } from "../lists";
import { answerLater, answerRequest, nameOnPhone, type Request, type Sharer } from "../sharing";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Face } from "./face";
import { useProfilePage } from "./profile-link";
import { Text } from "./text";
import { useWork } from "./work";

/** Someone who asked to share meals, or only scores from an older app, until you answer. */
export function RequestCard({ from }: { from: Request }) {
  return (
    <Card
      from={from}
      name={from.name}
      what={from.meals ? "meals" : "scores"}
      no="No thanks"
      onNo={async () => void (await answerRequest(from.id))}
    />
  );
}

/** Someone you share scores with, who said yes to meals too. */
export function MealsCard({ from }: { from: Sharer }) {
  return (
    <Card
      from={from}
      name={nameOnPhone(from)}
      what="meals"
      no="Not now"
      onNo={async () => answerLater(from.id)}
    />
  );
}

function Card({
  from,
  name,
  what,
  no,
  onNo,
}: {
  from: Request | Sharer;
  name: string;
  what: "meals" | "scores";
  no: string;
  onNo: () => Promise<void>;
}) {
  const { colours } = useTheme();
  const router = useRouter();
  const list = "list" in from ? from.list : undefined;
  const { busy, problem, run } = useWork();
  const shared = useLists().lists.find(({ people }) =>
    people.some((one) => one.id === from.id && one.joined),
  );
  // Someone who isn't in a list with you has nothing to show yet.
  const page = useProfilePage({ isMeal: true })(from.id);
  const face = <Face name={name} photo={facePhoto(from)} size={44} />;
  return (
    <View style={[styles.card, { backgroundColor: colours.card }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        {page ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${name}’s profile`}
            onPress={() => router.push(page)}
            style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
          >
            {face}
          </Pressable>
        ) : (
          face
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight={600} size={17}>
            {what === "meals"
              ? `${name} wants to share a table with you`
              : `${name} wants to share scores with you`}
          </Text>
          {list ? (
            <Text size={15} colour={colours.muted}>
              {`And the list “${list.name}”.`}
            </Text>
          ) : null}
          {shared ? (
            <Text size={15} colour={colours.muted}>
              {`You’re both in ${shared.name}.`}
            </Text>
          ) : from.code ? (
            <Text size={15} colour={colours.muted}>
              {`Account code ${from.code}`}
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
          label={no}
          accessibilityLabel={`${no}, ${name}`}
          tone="float"
          height={46}
          disabled={busy}
          onPress={() => run(onNo)}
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
