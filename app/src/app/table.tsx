import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useMemo } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useEntries } from "../places";
import { tasteOf } from "../taste";
import { useTheme } from "../theme";
import { RoundButton } from "../ui/button";
import { Text } from "../ui/text";
import { PlateRow } from "../ui/your-table";

/** Every place of a year or of all time, the one visited most first. */
export default function TableScreen() {
  const { period = "all" } = useLocalSearchParams<{ period?: string }>();
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const entries = useEntries();
  const { table } = useMemo(() => tasteOf(entries, period), [entries, period]);
  return (
    <FlatList
      data={table}
      keyExtractor={({ place }) => place.id}
      renderItem={({ item, index }) => (
        <View style={{ borderColor: colours.card, borderTopWidth: index === 0 ? 0 : 1 }}>
          <PlateRow plate={item} />
        </View>
      )}
      contentInsetAdjustmentBehavior="never"
      style={{ backgroundColor: colours.background }}
      contentContainerStyle={{
        paddingHorizontal: 20,
        paddingTop: insets.top + 4,
        paddingBottom: insets.bottom + 24,
      }}
      ListHeaderComponent={
        <View style={{ gap: 16, paddingBottom: 10 }}>
          <RoundButton
            label="Back"
            icon={ChevronLeft}
            onPress={() => (router.canGoBack() ? router.back() : router.replace("/taste"))}
          />
          <Text accessibilityRole="header" weight={600} size={30} style={{ lineHeight: 36 }}>
            {period === "all" ? "Your places" : `Your places in ${period}`}
          </Text>
        </View>
      }
    />
  );
}
