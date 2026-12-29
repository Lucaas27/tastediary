import {
  type ImagePickerOptions,
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
  UIImagePickerPreferredAssetRepresentationMode as Representation,
} from "expo-image-picker";
import { Camera } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { readDraft } from "../draft";
import { areSeveralMeals, mostPicked, type PickedPhoto, pickedFrom } from "../past-meals";
import { detailsOf, type PhotoDetails } from "../photo-details";
import {
  clearOriginals,
  deletePhoto,
  draftPhotoName,
  draftPhotoUris,
  maxPhotos,
  preparePhoto,
} from "../photos";
import { onPicture, useTheme } from "../theme";
import { Button } from "./button";
import { Text } from "./text";

type Problem = "camera-off" | "failed";

const options: ImagePickerOptions = {
  mediaTypes: "images",
  // Skips a needless conversion, because each photo is made again anyway.
  preferredAssetRepresentationMode: Representation.Current,
};

/** Opens the iPhone's own picker. It gives only what someone picks, so no permission is needed. */
export const openLibrary = (most: number) =>
  launchImageLibraryAsync({
    ...options,
    allowsMultipleSelection: true,
    orderedSelection: true,
    selectionLimit: most,
    // When and where each was taken, to suggest the day and the place.
    exif: true,
  });

/**
 * The photos of a visit being logged or changed. Files added here are deleted when the screen
 * closes, unless the draft is kept. The ones it started with belong to a saved visit, so they are only
 * taken off the list. `kept` names those of a draft that is picked up again. `unseen` is how many more
 * the visit has that no screen may show. `taken` are small copies that are already made. Those that
 * don't fit on a visit wait in `spare`, until someone swaps them in.
 */
export function useDraftPhotos(
  saved: string[] = [],
  kept: string[] = [],
  unseen = 0,
  taken: PickedPhoto[] = [],
) {
  const [again] = useState(() => [...draftPhotoUris(kept), ...taken.map(({ uri }) => uri)]);
  const [photos, setPhotos] = useState([...saved, ...again].slice(0, saved.length + maxPhotos));
  const [spare, setSpare] = useState(again.slice(maxPhotos));
  /** What those from the library say about themselves. It stays here, and is never saved. */
  const [details, setDetails] = useState<Record<string, PhotoDetails>>(() =>
    Object.fromEntries(taken.map(({ uri, day, position }) => [uri, { day, position }])),
  );
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<Problem>();
  const files = useRef(new Set(again));
  const open = useRef(true);

  useEffect(() => {
    open.current = true;
    const drafts = files.current;
    return () => {
      open.current = false;
      // It is still there only when the screen went without anyone closing it, such as by breaking.
      const waiting = readDraft()?.visit.photos ?? [];
      for (const uri of drafts) if (!waiting.includes(draftPhotoName(uri))) deletePhoto(uri);
      drafts.clear();
    };
  }, []);

  /** With `onSeveral`, more may be picked, and it gets them when they are too much for one visit. */
  const add = async (from: "camera" | "library", onSeveral?: (picked: PickedPhoto[]) => void) => {
    setProblem(undefined);
    setAdding(true);
    try {
      if (from === "camera" && !(await requestCameraPermissionsAsync()).granted) {
        setProblem("camera-off");
        return;
      }
      const room = maxPhotos - unseen - photos.length;
      const { assets } =
        from === "camera"
          ? await launchCameraAsync(options)
          : await openLibrary(onSeveral ? mostPicked : room);
      if (onSeveral && open.current) {
        const picked = pickedFrom(assets ?? []);
        if (areSeveralMeals(picked)) return onSeveral(picked);
      }
      // Every original goes through here, even after the screen closes, so that each one is deleted.
      for (const [index, { uri, exif }] of (assets ?? []).entries()) {
        if (!open.current || index >= room) {
          deletePhoto(uri);
          continue;
        }
        try {
          const prepared = await preparePhoto(uri);
          if (open.current) {
            files.current.add(prepared);
            if (from === "library") {
              setDetails((current) => ({ ...current, [prepared]: detailsOf(exif) }));
            }
            setPhotos((current) => [...current, prepared]);
          } else {
            deletePhoto(prepared);
          }
        } catch (error) {
          console.error(error);
          setProblem("failed");
        }
      }
    } catch (error) {
      console.error(error);
      clearOriginals();
      setProblem("failed");
    } finally {
      setAdding(false);
    }
  };

  const remove = (uri: string) => {
    if (files.current.delete(uri)) deletePhoto(uri);
    setPhotos((current) => current.filter((photo) => photo !== uri));
  };

  /** Takes one off the visit without deleting it, or puts it on if there is room. */
  const swap = (uri: string) => {
    if (photos.includes(uri)) {
      setPhotos(photos.filter((photo) => photo !== uri));
      setSpare([...spare, uri]);
    } else if (photos.length < maxPhotos - unseen) {
      setSpare(spare.filter((photo) => photo !== uri));
      setPhotos([...photos, uri]);
    }
  };

  return { photos, spare, details, most: maxPhotos - unseen, adding, problem, add, remove, swap };
}

export type DraftPhotos = ReturnType<typeof useDraftPhotos>;

/** The photos as small tiles, with a button to add more. It sits on top of a picture. */
export function PhotoStrip({
  photos,
  most,
  adding,
  add,
  shown,
  onShow,
}: DraftPhotos & { shown: number; onShow: (index: number) => void }) {
  const { isDark } = useTheme();
  const choose = () =>
    Alert.alert(
      "Add photos",
      undefined,
      [
        { text: "Take a photo", onPress: () => void add("camera") },
        { text: "Choose from library", onPress: () => void add("library") },
        { text: "Cancel", style: "cancel" },
      ],
      { cancelable: true, userInterfaceStyle: isDark ? "dark" : "light" },
    );
  return (
    <View style={styles.strip}>
      {photos.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ maxWidth: 2 * 44 + 7, flexGrow: 0 }}
          contentContainerStyle={{ gap: 7 }}
        >
          {photos.map((uri, index) => (
            <Pressable
              key={uri}
              accessibilityRole="imagebutton"
              accessibilityLabel={`Photo ${index + 1}`}
              accessibilityState={{ selected: index === shown }}
              onPress={() => onShow(index)}
            >
              <Image
                source={{ uri }}
                style={[styles.tile, { borderWidth: index === shown ? 2 : 0 }]}
              />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {photos.length < most ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add photos"
          accessibilityState={{ disabled: adding, busy: adding }}
          disabled={adding}
          onPress={choose}
          style={({ pressed }) => [styles.add, { opacity: pressed ? 0.8 : 1 }]}
        >
          {adding ? (
            <ActivityIndicator color={onPicture.ink} />
          ) : (
            <Camera size={20} color={onPicture.ink} />
          )}
          {photos.length === 0 ? (
            <Text weight={600} size={15} colour={onPicture.ink}>
              Add photos
            </Text>
          ) : null}
        </Pressable>
      ) : null}
    </View>
  );
}

export function PhotoProblem({ problem }: Pick<DraftPhotos, "problem">) {
  if (!problem) return null;
  return (
    <View style={{ gap: 12 }}>
      <Text accessibilityLiveRegion="polite" size={15}>
        {problem === "camera-off"
          ? "TasteDiary isn’t allowed to use the camera. You can turn it on in Settings, or choose from your library instead."
          : "Some photos couldn’t be added. Try again, or choose different ones."}
      </Text>
      {problem === "camera-off" ? (
        <Button
          label="Open Settings"
          tone="card"
          height={44}
          style={{ alignSelf: "flex-start" }}
          onPress={() => void Linking.openSettings()}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: "row", gap: 7 },
  tile: { width: 44, height: 44, borderRadius: 12, borderColor: onPicture.ink },
  add: {
    minWidth: 44,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: onPicture.button,
  },
});
