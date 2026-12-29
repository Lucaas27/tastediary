import { useRouter } from "expo-router";
import { UserRoundPlus } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { findBestWith } from "../best-with";
import type { DishGroup } from "../dish-groups";
import { facePhoto } from "../lists";
import { nameOnPhone, sharesMeals, useSharing } from "../sharing";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Face } from "./face";
import { tapped } from "./name-row";
import { Sheet } from "./sheet";
import { Text } from "./text";
import { Tick } from "./tick";
import { useWork } from "./work";

/** Who sees what, wherever someone chooses it. */
export const whoSeesOrder = "You’ll see each other’s places and which came first. Never the price.";

/** Choose who at your table to find your best of a dish with. */
export function BestPeople({
  group,
  chosen,
  onClose,
}: {
  group: DishGroup;
  chosen: string[];
  onClose: () => void;
}) {
  const router = useRouter();
  const table = useSharing().people.filter(sharesMeals);
  const [picked, setPicked] = useState(chosen);
  const { busy, problem, run } = useWork();
  const isEmpty = table.length === 0;
  return (
    <Sheet
      title="Do it with friends"
      about={
        isEmpty
          ? "You can do it with people at your table. There’s nobody there yet."
          : `Everyone keeps their own order. Once they say yes too, ${whoSeesOrder.charAt(0).toLowerCase()}${whoSeesOrder.slice(1)}`
      }
      onClose={onClose}
      footer={
        isEmpty ? (
          <Button
            label="Your table"
            icon={UserRoundPlus}
            onPress={() => {
              onClose();
              router.push("/your-table");
            }}
            style={{ borderRadius: 18 }}
          />
        ) : (
          <Button
            label={busy ? "One moment…" : "Done"}
            disabled={busy}
            onPress={() =>
              run(async () => {
                await findBestWith(group, picked);
                onClose();
              })
            }
            style={{ borderRadius: 18 }}
          />
        )
      }
    >
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      {table.map((sharer) => (
        <Row
          key={sharer.id}
          name={nameOnPhone(sharer)}
          photo={facePhoto(sharer)}
          isPicked={picked.includes(sharer.id)}
          onPress={() => setPicked(tapped(picked, sharer.id))}
        />
      ))}
    </Sheet>
  );
}

function Row({
  name,
  photo,
  isPicked,
  onPress,
}: {
  name: string;
  photo: ReturnType<typeof facePhoto>;
  isPicked: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={name}
      accessibilityState={{ checked: isPicked }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
    >
      <Face name={name} photo={photo} size={42} />
      <Text weight={600} size={17} style={{ flex: 1 }}>
        {name}
      </Text>
      <Tick checked={isPicked} />
    </Pressable>
  );
}

/** Someone chose you for this dish, and waits for you to choose them. */
export function BestAsk({
  names,
  dish,
  busy,
  problem,
  onYes,
  onNo,
}: {
  names: string;
  dish: string;
  busy: boolean;
  problem?: string;
  onYes: () => void;
  onNo: () => void;
}) {
  const { colours } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colours.card }]}>
      <Text accessibilityRole="header" weight={600} size={17}>
        Find your best {dish} with {names}?
      </Text>
      <Text colour={colours.muted} size={15} style={{ lineHeight: 22 }}>
        {whoSeesOrder}
      </Text>
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      <View style={styles.answers}>
        <Button label="Not now" tone="float" height={46} onPress={onNo} style={styles.answer} />
        <Button label="Yes" height={46} disabled={busy} onPress={onYes} style={styles.answer} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 14 },
  card: { borderRadius: 22, padding: 18, gap: 8 },
  answers: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 6 },
  answer: { flexGrow: 1, borderRadius: 14 },
});
