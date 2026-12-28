import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import {
  ChevronLeft,
  Heart,
  type LucideIcon,
  MapPin,
  Share as ShareIcon,
  UsersRound,
} from "lucide-react-native";
import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNamed } from "../people";
import { countOf, useEntries } from "../places";
import { newPlacesLine, type Recap, recapCounts, recapName, recapOf } from "../recap";
import { onPicture, useTheme } from "../theme";
import { Button } from "../ui/button";
import { KindPicture } from "../ui/kind-picture";
import { Photo } from "../ui/photo";
import { PictureButton, RimWithSeat, StatusBarOverPicture, usePastPicture } from "../ui/rim";
import { ScoreCup } from "../ui/score-cup";
import { ShareMonth } from "../ui/share-month";
import { Text } from "../ui/text";

/** "Your December", from Taste or from its notification. Only you see it. */
export default function MonthScreen() {
  const { month = "" } = useLocalSearchParams<{ month: string }>();
  const entries = useEntries();
  const people = useNamed();
  const recap = useMemo(() => recapOf(entries, month, people), [entries, month, people]);
  // Too many of its visits were deleted since.
  if (!recap) return <Redirect href="/taste" />;
  return <Month recap={recap} />;
}

function Month({ recap }: { recap: Recap }) {
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const height = insets.top + 250;
  const { isPast, onScroll } = usePastPicture(height);
  const [isSharing, setIsSharing] = useState(false);
  const { best, loved, newPlaces, mostWith } = recap;
  const name = recapName(recap.month);
  const [photo] = best.visit.photos;
  const facts = [
    loved !== undefined && { icon: Heart, label: "A dish you loved", value: loved },
    newPlaces.length > 0 && { icon: MapPin, label: "New to you", value: newPlacesLine(recap) },
    mostWith && {
      icon: UsersRound,
      label: "Most often with",
      value: `${mostWith.name}, ${countOf(mostWith.visits, "visit")}`,
    },
  ].filter((fact) => fact !== false && fact !== undefined);
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={isPast} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={32}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 16 }}
      >
        <RimWithSeat
          height={height}
          picture={
            photo ? (
              <Photo name={photo} kind={best.place.kind} style={{ flex: 1 }} />
            ) : (
              <KindPicture kind={best.place.kind} top={insets.top - 42} scale={1.1} />
            )
          }
          shaded={photo !== undefined}
          seat={<ScoreCup score={best.visit.score} size={92} />}
        >
          <View style={[styles.title, { marginTop: insets.top + 4 }]}>
            {/* As dark as the button beside it, because a plate may be white. */}
            <View style={styles.name}>
              <Text
                accessibilityRole="header"
                weight={600}
                size={19}
                colour={onPicture.ink}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {`Your ${name}`}
              </Text>
            </View>
          </View>
        </RimWithSeat>
        <View style={styles.words}>
          <Text weight={600} size={24} style={{ textAlign: "center" }}>
            {`${best.place.name} was your best`}
          </Text>
          <Text colour={colours.muted} style={{ textAlign: "center" }}>
            {recapCounts(recap)}
          </Text>
        </View>
        <View style={{ paddingHorizontal: 20 }}>
          {facts.map((fact, index) => (
            <View
              key={fact.label}
              style={{ borderColor: colours.card, borderTopWidth: index === 0 ? 0 : 1 }}
            >
              <Fact {...fact} />
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <Button
          label={`Share ${name}`}
          icon={ShareIcon}
          onPress={() => setIsSharing(true)}
          style={{ borderRadius: 18 }}
        />
      </View>
      <View style={{ position: "absolute", left: 16, top: insets.top + 4 }}>
        <PictureButton
          label="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/taste"))}
        >
          <ChevronLeft size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
      {isSharing ? (
        <ShareMonth recap={recap} name={name} onClose={() => setIsSharing(false)} />
      ) : null}
    </View>
  );
}

function Fact({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  const { colours } = useTheme();
  return (
    <View accessible accessibilityLabel={`${label}, ${value}`} style={styles.fact}>
      <View style={[styles.icon, { backgroundColor: colours.card }]}>
        <Icon size={21} color={colours.accent} />
      </View>
      <View style={{ flex: 1, paddingVertical: 12 }}>
        <Text size={14} colour={colours.muted}>
          {label}
        </Text>
        <Text weight={600} size={17}>
          {value}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // As high as the button beside it, and clear of it.
  title: { marginHorizontal: 68, alignItems: "center" },
  name: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: onPicture.button,
  },
  words: { gap: 4, paddingHorizontal: 20, paddingBottom: 14 },
  fact: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 14 },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  footer: { paddingHorizontal: 20, paddingTop: 12 },
});
