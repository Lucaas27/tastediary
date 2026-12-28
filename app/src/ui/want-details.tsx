import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type KnownScore, useKnownScores } from "../known-scores";
import { putWantInList, removeWant, type Want } from "../places";
import { useTheme } from "../theme";
import { KindPicture } from "./kind-picture";
import { KindTitle } from "./kind-title";
import { ListTicks } from "./list-ticks";
import { actionsHeight, PlaceActions } from "./place-actions";
import { SawThis } from "./saw-this";
import { PlaceLinks } from "./place-links";
import { PlanVisit } from "./plan-lines";
import { ScoreCup } from "./score-cup";
import { RimWithSeat, StatusBarOverPicture, usePastPicture } from "./rim";
import { PlanSurprise } from "./surprise-lines";
import { Text } from "./text";
import { WantMark } from "./want-mark";

/** The page of a place you haven't been to yet. */
export function WantDetails({ want, onRemoved }: { want: Want; onRemoved: () => void }) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const height = insets.top + 310;
  const { isPast, onScroll } = usePastPicture(height);

  const known = useKnownScores(want);

  const remove = () => {
    try {
      removeWant(want.id);
    } catch (error) {
      console.error(error);
      Alert.alert("That didn’t work", `${want.name} is still on your list, so try again.`);
      return;
    }
    onRemoved();
  };

  const tick = (listId: string, isOn: boolean) => {
    try {
      putWantInList(want.id, listId, isOn);
    } catch (error) {
      console.error(error);
      Alert.alert("That didn’t work", "Nothing has changed, so try again.");
    }
  };

  const confirm = () =>
    Alert.alert(`Remove ${want.name}?`, "It will be taken off your want to try list.", [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: remove },
    ]);

  return (
    <>
      <StatusBarOverPicture isPast={isPast} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + actionsHeight }}
      >
        <RimWithSeat
          height={height}
          picture={<KindPicture kind={want.kind} top={insets.top - 42} scale={1.1} />}
          colour={colours.highlight}
          seat={<WantMark size={84} />}
        >
          <KindTitle place={want} />
        </RimWithSeat>
        <View style={styles.body}>
          <Text weight={600} size={17} style={{ textAlign: "center" }}>
            On your want to try list
          </Text>
          {want.note ? <Text style={{ textAlign: "center" }}>{want.note}</Text> : null}
          <PlaceLinks place={want} />
          {known ? <KnownScoreRow {...known} /> : null}
          {want.link ? <SawThis link={want.link} /> : null}
          <ListTicks of="want" ticked={want.lists} onTick={tick} />
          <PlanVisit place={want} />
          <PlanSurprise placeId={want.id} />
          <Pressable accessibilityRole="button" onPress={confirm} style={styles.remove}>
            <Text weight={600} colour={colours.muted}>
              Remove from want to try
            </Text>
          </Pressable>
        </View>
      </ScrollView>
      <PlaceActions place={want} start={{ placeId: want.id }} />
    </>
  );
}

/** In amber, because it isn't yours. */
function KnownScoreRow({ score, words, about }: KnownScore) {
  const { colours } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${words}. ${about}`}
      style={[styles.known, { backgroundColor: colours.card }]}
    >
      <ScoreCup score={score} size={52} tone="highlight" label={null} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600} size={17}>
          {words}
        </Text>
        <Text size={14} colour={colours.muted} style={{ lineHeight: 20 }}>
          {about}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  known: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, borderRadius: 20 },
  body: { paddingHorizontal: 20, paddingTop: 8, gap: 16 },
  remove: { minHeight: 44, justifyContent: "center", alignSelf: "center" },
});
