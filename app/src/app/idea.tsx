import { Redirect, useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type OpenedIdea, readIdea } from "../idea-opened";
import { onPicture, useTheme } from "../theme";
import { KindPicture } from "../ui/kind-picture";
import { PlaceActions, useActionsRoom } from "../ui/place-actions";
import { PlaceLinks } from "../ui/place-links";
import {
  PictureButton,
  PictureTitle,
  RimWithSeat,
  StatusBarOverPicture,
  usePastPicture,
} from "../ui/rim";
import { ScoreCup } from "../ui/score-cup";
import { Text } from "../ui/text";
import { WantToTry } from "../ui/want-to-try";

/** A place from "Where should I eat?" or your taste twin that isn't in the diary: open it in a map, save it or log a visit. */
export default function IdeaScreen() {
  // Kept, because the next idea may be opened from a screen above this one.
  const [opened] = useState(readIdea);
  return opened ? <IdeaPage {...opened} /> : <Redirect href="/where-to-eat" />;
}

function IdeaPage({ idea: { place, score, shared }, reason }: OpenedIdea) {
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const height = insets.top + 310;
  const { isPast, onScroll } = usePastPicture(height);
  const actions = useActionsRoom();
  const [entry] = shared;
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={isPast} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        contentContainerStyle={{ paddingBottom: actions.room }}
      >
        <RimWithSeat
          height={height}
          picture={<KindPicture kind={place.kind} top={insets.top - 42} scale={1.1} />}
          colour={score ? colours.highlight : colours.saucer}
          seat={score ? <ScoreCup score={score.value} size={92} tone="highlight" /> : undefined}
        >
          <PictureTitle title={place.name} text={place.address} kind={place.kind} />
        </RimWithSeat>
        <View style={{ alignItems: "center", gap: 14, paddingHorizontal: 20, paddingTop: 8 }}>
          <Text style={{ textAlign: "center", lineHeight: 23 }}>{reason}</Text>
          <PlaceLinks place={place} hasMaps />
          <WantToTry place={place} />
        </View>
      </ScrollView>
      <PlaceActions
        place={place}
        onLayout={actions.onLayout}
        // One without an ID of its own is known only by what someone put in the list.
        start={
          !place.overtureId && entry
            ? { listId: entry.listId, from: entry.personId, entry: entry.id }
            : { overtureId: place.overtureId }
        }
      />
      <View style={{ position: "absolute", left: 16, top: insets.top + 4 }}>
        <PictureButton
          label="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/where-to-eat"))}
        >
          <ChevronLeft size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
    </View>
  );
}
