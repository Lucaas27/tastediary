import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { togetherWords } from "../people";
import type { Person } from "../places";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Initial } from "./initial";
import { InvitationPage } from "./invitation-page";
import { Text } from "./text";
import { Tick } from "./tick";

/** Which names in your diary are one person. Only those that are alike, the closest ticked already. */
export function PickNames({
  name,
  people,
  busy,
  problem,
  onDone,
  onNone,
}: {
  name: string;
  people: Person[];
  busy: boolean;
  problem?: string;
  onDone: (names: string[]) => void;
  onNone: () => void;
}) {
  const { colours } = useTheme();
  const [picked, setPicked] = useState(() => people.slice(0, 1).map((one) => one.name));
  return (
    <InvitationPage
      title={`Which of these are ${name}?`}
      text={`Pick every name you’ve used for this ${name}. They’ll show as one person.`}
      problem={problem}
      no={{ label: "None of these", onPress: onNone }}
      more={
        <View style={styles.names}>
          {people.map((one) => {
            const isPicked = picked.includes(one.name);
            const together = togetherWords(one.visits);
            return (
              <Pressable
                key={one.name}
                accessibilityRole="checkbox"
                accessibilityLabel={`${one.name}, ${together}`}
                accessibilityState={{ checked: isPicked }}
                onPress={() =>
                  setPicked(
                    isPicked ? picked.filter((other) => other !== one.name) : [...picked, one.name],
                  )
                }
                style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
              >
                <Initial name={one.name} size={42} />
                <View style={{ flex: 1, gap: 1 }}>
                  <Text weight={600} size={17}>
                    {one.name}
                  </Text>
                  <Text size={14} colour={colours.muted}>
                    {together}
                  </Text>
                </View>
                <Tick checked={isPicked} />
              </Pressable>
            );
          })}
        </View>
      }
    >
      <Button
        label={busy ? "One moment…" : "Done"}
        disabled={busy || picked.length === 0}
        onPress={() => onDone(picked)}
        style={{ borderRadius: 18 }}
      />
    </InvitationPage>
  );
}

const styles = StyleSheet.create({
  names: { paddingHorizontal: 20, paddingTop: 16 },
  row: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 14 },
});
