import { StyleSheet, View } from "react-native";
import { settleLeft, type useLeft } from "../left-table";
import { takeOut } from "../lists";
import { listed } from "../places";
import { useTheme } from "../theme";
import { Button } from "./button";
import { useConfirm } from "./confirm";
import { Text } from "./text";
import { useWork } from "./work";

/** Offers to take someone who left your table out of your lists too. */
export function LeftCard({ id, name, lists }: ReturnType<typeof useLeft>[number]) {
  const { colours } = useTheme();
  const confirm = useConfirm();
  const { busy, problem, run } = useWork();
  const names = listed(lists.map((list) => `“${list.name}”`));
  const yours = lists.length === 1 ? "your list" : "your lists";
  const ask = () =>
    confirm(
      `Take ${name} out of ${names}?`,
      "They can’t open it any more. Their visits and comments leave it, along with what others said about those visits. The visits stay in their diary. Any unused links to it stop working too.",
      "Take out",
      () =>
        run(async () => {
          for (const list of lists) await takeOut(list.id, id);
          settleLeft([id]);
        }),
    );
  return (
    <View style={[styles.card, { backgroundColor: colours.card }]}>
      <Text accessibilityRole="header" weight={600} size={17}>
        {`${name} isn’t at your table any more`}
      </Text>
      <Text colour={colours.muted} size={15} style={{ lineHeight: 22 }}>
        {`They’re still in ${yours} ${names}, so you see what each of you puts there.`}
      </Text>
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      <View style={styles.answers}>
        <Button
          label={lists.length === 1 ? "Take out of the list" : "Take out of the lists"}
          accessibilityLabel={`Take ${name} out of ${names}`}
          height={46}
          disabled={busy}
          onPress={ask}
          style={styles.answer}
        />
        <Button
          label="Keep"
          accessibilityLabel={`Keep ${name} in ${names}`}
          tone="float"
          height={46}
          disabled={busy}
          onPress={() => settleLeft([id])}
          style={styles.answer}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, padding: 16, gap: 8 },
  answers: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 6 },
  answer: { flexGrow: 1, borderRadius: 14 },
});
