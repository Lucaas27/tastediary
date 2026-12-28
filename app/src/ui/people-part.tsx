import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { facePhoto } from "../lists";
import { pageOf } from "../people";
import { countOf } from "../places";
import { useRequests } from "../sharing";
import { useTable } from "../table-people";
import { useTheme } from "../theme";
import { Face } from "./face";
import { Text } from "./text";

/** As many as fit on one line. The page has the rest. */
const mostShown = 4;

/** The people most often with you who are at your table, and whether anyone waits for an answer. */
export function AtYourTable() {
  const { colours } = useTheme();
  const router = useRouter();
  const { atTable } = useTable();
  const { requests, forMeals } = useRequests();
  const waiting = requests.length + forMeals.length;
  return (
    <>
      {atTable.length > 0 ? (
        <View style={styles.people}>
          {atTable.slice(0, mostShown).map(({ key, name, account }) => (
            <Pressable
              key={key}
              testID="person"
              accessibilityRole="button"
              accessibilityLabel={name}
              accessibilityHint="Opens their page"
              onPress={() => router.push(pageOf(name, key))}
              style={({ pressed }) => [styles.person, { opacity: pressed ? 0.8 : 1 }]}
            >
              <Face name={name} photo={account && facePhoto(account)} size={56} />
              <Text size={14} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                {name}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <Text colour={colours.muted} style={{ lineHeight: 24 }}>
          The people you eat with show here, once you’ve both said yes.
        </Text>
      )}
      {waiting > 0 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/your-table")}
          style={styles.waiting}
        >
          <Text weight={600} colour={colours.accent}>
            {`${countOf(waiting, "request")} to answer`}
          </Text>
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  people: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  person: { width: 64, alignItems: "center", gap: 6 },
  waiting: { minHeight: 44, justifyContent: "center", marginTop: -6 },
});
