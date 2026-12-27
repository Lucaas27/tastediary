import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useMemo } from "react";
import { FlatList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { sameName } from "../names";
import { togetherWords, visitsWith } from "../people";
import { useEntries } from "../places";
import { onPicture, useTheme } from "../theme";
import { FoundVisit } from "../ui/found-row";
import { Initial } from "../ui/initial";
import { ProfileTop, useProfileHeight } from "../ui/profile-top";
import { PictureButton, StatusBarOverPicture, usePastPicture } from "../ui/rim";
import { Text } from "../ui/text";

/** Someone you eat with, who is only a name in your diary, and your visits together. */
export default function WithScreen() {
  const { name: asked = "" } = useLocalSearchParams<{ name: string }>();
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const entries = useEntries();
  const together = useMemo(() => visitsWith(entries, asked), [entries, asked]);
  const { isPast, onScroll } = usePastPicture(useProfileHeight());
  // As it was written last.
  const name = (together[0]?.visit.people.find((one) => sameName(one, asked)) ?? asked).trim();

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={isPast} />
      <FlatList
        data={together}
        keyExtractor={({ visit }) => visit.id}
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: 20 }}>
            <FoundVisit entry={item} />
          </View>
        )}
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={32}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={
          <>
            <ProfileTop
              name={name}
              text={together.length > 0 ? togetherWords(together.length) : undefined}
              face={<Initial name={name} size={76} />}
            />
            {together.length > 0 ? (
              <Text
                accessibilityRole="header"
                weight={600}
                size={20}
                style={{ marginHorizontal: 20, marginTop: 20, marginBottom: 8 }}
              >
                {`Your visits with ${name}`}
              </Text>
            ) : null}
          </>
        }
        ListEmptyComponent={
          <Text colour={colours.muted} style={{ margin: 20, lineHeight: 24 }}>
            {`No visits with ${name} in your diary.`}
          </Text>
        }
      />
      <View style={{ position: "absolute", left: 16, top: insets.top + 4 }}>
        <PictureButton
          label="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        >
          <ChevronLeft size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
    </View>
  );
}
