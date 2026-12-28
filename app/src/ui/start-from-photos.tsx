import { Check, Image as ImageIcon, Plus } from "lucide-react-native";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import type { PastMeal, PickedPhoto } from "../past-meals";
import { firstDetails } from "../photo-details";
import { maxPhotos } from "../photos";
import { dayName } from "../places";
import { useTheme } from "../theme";
import { Button } from "./button";
import { PhotoProblem } from "./photo-picker";
import { TextButton } from "./place-search";
import { Text } from "./text";
import type { VisitDraft } from "./visit-form";
import { useIsBigText } from "./voice-parts";

/** Starts a visit from photos in the library, which can say when and where it was. */
export function FromPhotosButton({
  draft,
  onSeveral,
}: {
  draft: VisitDraft;
  /** Lets them pick more, and gets the photos of several meals. */
  onSeveral?: (picked: PickedPhoto[]) => void;
}) {
  const { adding } = draft.photos;
  const isBigText = useIsBigText();
  return (
    // The room inside a button counts towards its share of a row, so the share is a box around it.
    <View style={isBigText ? undefined : { flex: 1 }}>
      <Button
        label={adding ? "Adding…" : "From photos"}
        icon={ImageIcon}
        tone="soft"
        height={50}
        disabled={adding}
        onPress={() => void draft.addFirstPhotos(onSeveral)}
        style={styles.button}
      />
    </View>
  );
}

/**
 * The photos the visit has so far, and what they say, above the search for its place. Those of a past
 * meal are sorted already, so none are added or removed here. With more than a visit holds, a tap says
 * which ones go on it.
 */
export function StartPhotos({
  draft,
  past,
}: {
  draft: VisitDraft;
  past?: { meal: PastMeal; failedPhotos: boolean };
}) {
  const { colours } = useTheme();
  const { photos: onVisit, spare, details, adding, remove } = draft.photos;
  const meal = past?.meal;
  const problem = past?.failedPhotos ? "failed" : draft.photos.problem;
  // In the order they were taken in, without those that were removed on the form.
  const photos = meal
    ? meal.photos.map(({ uri }) => uri).filter((uri) => [...onVisit, ...spare].includes(uri))
    : onVisit;
  if (photos.length === 0) return <PhotoProblem problem={problem} />;
  // One taken in the app is nowhere else, so it is only removed on the form, by itself.
  const areFromLibrary = photos.every((uri) => details[uri]);
  const day = draft.dayFromPhotos;
  const said = meal ?? firstDetails(photos.map((uri) => details[uri]));
  const saysNothing = areFromLibrary && !adding && !said.day && !said.position;
  const takenAt = meal ? meal.position : draft.photosTakenAt;
  const found = [day && "Day", takenAt && (day ? "place" : "Place")].filter(Boolean);
  const isTooMany = meal !== undefined && meal.photos.length > maxPhotos;
  return (
    <View style={{ gap: 12 }}>
      <View style={[styles.card, { backgroundColor: colours.card }]}>
        <View style={styles.photos}>
          {photos.map((uri, index) =>
            isTooMany ? (
              <PhotoToPick key={uri} uri={uri} name={`Photo ${index + 1}`} draft={draft} />
            ) : (
              <Image
                key={uri}
                accessible
                accessibilityRole="image"
                accessibilityLabel={`Photo ${index + 1}`}
                source={{ uri }}
                style={styles.photo}
              />
            ),
          )}
          {!meal && photos.length < maxPhotos ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add more photos"
              accessibilityState={{ disabled: adding, busy: adding }}
              disabled={adding}
              onPress={() => void draft.addFirstPhotos()}
              style={[styles.photo, styles.more, { borderColor: colours.muted }]}
            >
              {adding ? (
                <ActivityIndicator color={colours.accent} />
              ) : (
                <Plus size={22} color={colours.accent} strokeWidth={2.4} />
              )}
            </Pressable>
          ) : null}
        </View>
        <View style={styles.about}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text weight={600} size={17}>
              {day ? dayName(day) : photos.length === 1 ? "1 photo" : `${photos.length} photos`}
            </Text>
            {found.length > 0 || saysNothing ? (
              <Text accessibilityLiveRegion="polite" size={15} colour={colours.muted}>
                {found.length > 0
                  ? `${found.join(" and ")} from your photos`
                  : "They don’t say when or where they were taken"}
              </Text>
            ) : null}
          </View>
          {!meal && areFromLibrary && !adding ? (
            <TextButton
              label="Remove"
              accessibilityLabel="Remove the photos"
              onPress={() => photos.forEach(remove)}
            />
          ) : null}
        </View>
        {isTooMany ? (
          <Text accessibilityLiveRegion="polite" size={15} colour={colours.muted}>
            {onVisit.length >= maxPhotos
              ? `A visit holds ${maxPhotos} photos. Tap one to take it off, then pick another.`
              : pickedWords(onVisit.length)}
          </Text>
        ) : null}
      </View>
      <PhotoProblem problem={problem} />
    </View>
  );
}

const pickedWords = (count: number) => `${count} of ${maxPhotos} photos picked`;

/** A photo of a meal that has more than fit on a visit. A tap puts it on or takes it off. */
function PhotoToPick({ uri, name, draft }: { uri: string; name: string; draft: VisitDraft }) {
  const { colours } = useTheme();
  const { photos, swap } = draft.photos;
  const isOn = photos.includes(uri);
  const isFull = !isOn && photos.length >= maxPhotos;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={name}
      accessibilityState={{ checked: isOn, disabled: isFull }}
      disabled={isFull}
      onPress={() => {
        swap(uri);
        // An iPhone doesn't read out words that change by themselves.
        if (Platform.OS === "ios") {
          AccessibilityInfo.announceForAccessibility(pickedWords(photos.length + (isOn ? -1 : 1)));
        }
      }}
    >
      <Image source={{ uri }} style={[styles.photo, { opacity: isOn ? 1 : 0.4 }]} />
      {isOn ? (
        <View style={[styles.tick, { backgroundColor: colours.accent }]}>
          <Check size={14} color={colours.onAccent} strokeWidth={3} />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { borderRadius: 14, paddingHorizontal: 4 },
  card: { borderRadius: 22, padding: 14, gap: 10 },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  photo: { width: 64, height: 64, borderRadius: 16 },
  more: { borderWidth: 1.5, borderStyle: "dashed", alignItems: "center", justifyContent: "center" },
  tick: {
    position: "absolute",
    right: 4,
    top: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  about: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 },
});
