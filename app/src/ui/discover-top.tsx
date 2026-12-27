import { useFocusEffect, useRouter } from "expo-router";
import { type LucideIcon, ScanText, Utensils } from "lucide-react-native";
import { type ReactNode, useCallback } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { eatTitle } from "../eat-words";
import { useCanOrder } from "../order";
import { orderTitle } from "../order-words";
import { readSetting, saveSetting } from "../settings";
import { useTheme } from "../theme";
import { DiscoverSurprise } from "./surprise-lines";
import { Text } from "./text";

/** The two pages under Discover in the menu. */
export const discoverPages = ["lists", "public"] as const;
type DiscoverPage = (typeof discoverPages)[number];
const names: Record<DiscoverPage, string> = { lists: "My lists", public: "Public lists" };

/** The one looked at last, on this phone only. */
export const lastDiscoverPage = (): DiscoverPage =>
  readSetting("discover") === "public" ? "public" : "lists";

/** The same top for both pages, so that going from one to the other looks like changing tabs. */
export function DiscoverTop({ page, children }: { page: DiscoverPage; children?: ReactNode }) {
  const { colours } = useTheme();
  const router = useRouter();
  const canOrder = useCanOrder();
  useFocusEffect(
    useCallback(() => {
      if (lastDiscoverPage() !== page) saveSetting("discover", page);
    }, [page]),
  );
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.top}>
        <Text accessibilityRole="header" weight={600} size={30} style={styles.title}>
          Discover
        </Text>
        {children}
      </View>
      <View style={styles.asks}>
        <Ask title={eatTitle} icon={Utensils} onPress={() => router.push("/where-to-eat")} />
        {canOrder ? (
          <Ask title={orderTitle} icon={ScanText} onPress={() => router.push("/order")} />
        ) : null}
      </View>
      <DiscoverSurprise />
      <View style={styles.tabs}>
        {discoverPages.map((option) => {
          const selected = option === page;
          return (
            <Pressable
              key={option}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => selected || router.navigate(`/${option}`)}
              style={styles.tab}
            >
              <Text weight={600} size={17} colour={selected ? colours.ink : colours.muted}>
                {names[option]}
              </Text>
              <View
                style={[
                  styles.underline,
                  { backgroundColor: selected ? colours.accent : "transparent" },
                ]}
              />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Ask({
  title,
  icon: Icon,
  onPress,
}: {
  title: string;
  icon: LucideIcon;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.ask,
        { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <Icon size={24} color={colours.accent} />
      <Text weight={600}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  top: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 },
  title: { flex: 1, lineHeight: 36 },
  // Beside each other while the words fit, and one above the other in large text.
  asks: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  ask: {
    flexGrow: 1,
    flexBasis: 140,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 8,
  },
  // One above the other when large text leaves no room.
  tabs: { flexDirection: "row", flexWrap: "wrap", columnGap: 28 },
  tab: { minHeight: 44, justifyContent: "center" },
  underline: { height: 3, borderRadius: 2, marginTop: 6 },
});
