import { Image as ImageIcon, Plus } from "lucide-react-native";
import { ActivityIndicator, Image, Pressable, StyleSheet, View } from "react-native";
import type { PickedPhoto } from "../past-meals";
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

/** The photos the visit has so far, and what they say, above the search for its place. */
export function StartPhotos({ draft }: { draft: VisitDraft }) {
  const { colours } = useTheme();
  const { photos, details, adding, remove, problem } = draft.photos;
  if (photos.length === 0) return problem ? <PhotoProblem {...draft.photos} /> : null;
  // One taken in the app is nowhere else, so it is only removed on the form, by itself.
  const areFromLibrary = photos.every((uri) => details[uri]);
  const day = draft.dayFromPhotos;
  const said = firstDetails(photos.map((uri) => details[uri]));
  const saysNothing = areFromLibrary && !adding && !said.day && !said.position;
  const found = [day && "Day", draft.photosTakenAt && (day ? "place" : "Place")].filter(Boolean);
  return (
    <View style={{ gap: 12 }}>
      <View style={[styles.card, { backgroundColor: colours.card }]}>
        <View style={styles.photos}>
          {photos.map((uri, index) => (
            <Image
              key={uri}
              accessible
              accessibilityRole="image"
              accessibilityLabel={`Photo ${index + 1}`}
              source={{ uri }}
              style={styles.photo}
            />
          ))}
          {photos.length < maxPhotos ? (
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
          {areFromLibrary && !adding ? (
            <TextButton
              label="Remove"
              accessibilityLabel="Remove the photos"
              onPress={() => photos.forEach(remove)}
            />
          ) : null}
        </View>
      </View>
      <PhotoProblem {...draft.photos} />
    </View>
  );
}

const styles = StyleSheet.create({
  button: { borderRadius: 14, paddingHorizontal: 4 },
  card: { borderRadius: 22, padding: 14, gap: 10 },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  photo: { width: 64, height: 64, borderRadius: 16 },
  more: { borderWidth: 1.5, borderStyle: "dashed", alignItems: "center", justifyContent: "center" },
  about: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 },
});
