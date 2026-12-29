import { File } from "expo-file-system";
import { Share as ShareIcon } from "lucide-react-native";
import { type ComponentRef, type RefObject, useRef, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { captureRef, releaseCapture } from "react-native-view-shot";
import { shareFile } from "../download";
import { useStatus } from "../outbox";
import { photoUri } from "../photos";
import { namedInPicture, type Recap, recapCounts } from "../recap";
import { AlwaysDark, useTheme } from "../theme";
import { Button } from "./button";
import { Drawing } from "./drawing";
import { ScoreCup } from "./score-cup";
import { Sheet } from "./sheet";
import { Text } from "./text";
import { useWork } from "./work";

/** The picture is this wide, and three times as many dots on an iPhone. */
const width = 360;
/** How wide it is on the sheet. */
const shown = 240;
/** One large, and a row of three. */
const mostPhotos = 4;

/** Shows the picture of a month before anything leaves the phone. */
export function ShareMonth({
  recap,
  name,
  onClose,
}: {
  recap: Recap;
  /** "December". */
  name: string;
  onClose: () => void;
}) {
  const { colours } = useTheme();
  const { busy, problem, run } = useWork();
  const picture = useRef<ComponentRef<typeof View>>(null);
  const [height, setHeight] = useState(0);
  const [drawn, setDrawn] = useState<string[]>([]);
  const { photosToFetch, photosMissing } = useStatus();
  const photos = recap.photos
    .filter((photo) => !photosToFetch.has(photo) && !photosMissing.has(photo))
    .slice(0, mostPhotos);
  const share = () =>
    run(() =>
      shareFile(`My ${name}.jpg`, async (file) => {
        const uri = await captureRef(picture, { format: "jpg", quality: 0.9 });
        try {
          file.create({ intermediates: true, overwrite: true });
          file.write(await new File(uri).bytes());
        } finally {
          releaseCapture(uri);
        }
      }),
    );
  return (
    <Sheet
      title={`Share ${name}`}
      onClose={onClose}
      footer={
        <Button
          label="Share picture"
          icon={ShareIcon}
          height={52}
          // A photo that isn't drawn yet would be an empty square.
          disabled={busy || !photos.every((photo) => drawn.includes(photo))}
          onPress={share}
          style={{ borderRadius: 16 }}
        />
      }
    >
      <View
        style={[
          styles.frame,
          {
            // With the line around it, without which the picture has no edge in dark.
            height: (height * shown) / width + 2,
            borderColor: colours.saucer,
            backgroundColor: colours.card,
          },
        ]}
      >
        <View
          style={styles.smaller}
          onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
        >
          <AlwaysDark>
            <Poster
              ref={picture}
              recap={recap}
              name={name}
              photos={photos}
              onDrawn={(photo) => setDrawn((before) => [...before, photo])}
            />
          </AlwaysDark>
        </View>
      </View>
      <Text colour={colours.muted}>Who you were with, your notes and prices are never in it.</Text>
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
    </Sheet>
  );
}

/** What leaves the phone. It takes only what may be in it, and its words never grow with the phone's text. */
function Poster({
  ref,
  recap,
  name,
  photos,
  onDrawn,
}: {
  ref: RefObject<ComponentRef<typeof View> | null>;
  recap: Recap;
  name: string;
  photos: string[];
  onDrawn: (photo: string) => void;
}) {
  const { colours } = useTheme();
  const { score } = recap.best.visit;
  const counts = recapCounts(recap);
  const place = namedInPicture(recap);
  const [first, ...others] = photos;
  const draw = (photo: string, height: number) => (
    <Image
      key={photo}
      testID="photo in the picture"
      source={{ uri: photoUri(photo) }}
      resizeMode="cover"
      onLoadEnd={() => onDrawn(photo)}
      style={{ flex: 1, height, backgroundColor: colours.card }}
    />
  );
  return (
    <View
      ref={ref}
      // Otherwise there may be no view of its own to take a picture of.
      collapsable={false}
      accessible
      accessibilityRole="image"
      accessibilityLabel={[
        `My ${name}`,
        counts,
        `${place ? `Best: ${place}` : "Best"}, ${score} out of 10`,
      ].join(". ")}
      style={{ width, backgroundColor: colours.background }}
    >
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: "row" }}>
          {first ? (
            draw(first, 225)
          ) : (
            <Drawing kind={recap.best.place.kind} style={{ flex: 1, height: 225 }} />
          )}
        </View>
        {others.length > 0 ? (
          <View style={{ flexDirection: "row", gap: 4 }}>
            {others.map((photo) => draw(photo, 117))}
          </View>
        ) : null}
      </View>
      <View style={styles.about}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text allowFontScaling={false} weight={600} size={28} numberOfLines={2}>
            {`My ${name}`}
          </Text>
          <Text allowFontScaling={false} weight={500} size={18} colour={colours.muted}>
            {counts}
          </Text>
          {place ? (
            <Text allowFontScaling={false} weight={600} size={19} numberOfLines={2}>
              {`Best: ${place}`}
            </Text>
          ) : null}
        </View>
        <ScoreCup score={score} size={104} label={null} />
      </View>
      <View style={styles.brand}>
        <Image source={require("../../assets/icon.png") as number} style={styles.mark} />
        <Text allowFontScaling={false} weight={600} size={18} colour={colours.muted}>
          TasteDiary
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: shown + 2,
    borderWidth: 1,
    alignSelf: "center",
    borderRadius: 18,
    overflow: "hidden",
  },
  smaller: {
    position: "absolute",
    width,
    transformOrigin: "top left",
    transform: [{ scale: shown / width }],
  },
  about: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingTop: 18,
    paddingLeft: 21,
    paddingRight: 18,
  },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingTop: 8,
    paddingHorizontal: 21,
    paddingBottom: 20,
  },
  mark: { width: 27, height: 27, borderRadius: 7 },
});
