import { type ReactNode, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ratingOf, ratingWords } from "../dish-ratings";
import { type Group, nameOf } from "../list-places";
import type { Meal } from "../meals";
import { capital, dateName } from "../places";
import { upToThree } from "../tagging";
import { useTheme } from "../theme";
import { KindPicture } from "./kind-picture";
import { FaceStack, MemberFace } from "./member-face";
import { PhotoViewer } from "./photo-viewer";
import { RatingMark } from "./rating-mark";
import { PictureTitle, RimWithSeat, StatusBarOverPicture, usePastPicture } from "./rim";
import { OtherCup } from "./score-pair";
import { SharedPhoto, type Shot, sourceOf } from "./shared-photo";
import { mostDishes, useFew } from "./show-more";
import { Text } from "./text";

/** With more people than this, each has their name below their face. */
const mostInStack = 4;

/** A meal that someone else logged: their score, who was there, and what they had. */
export function MealDetails({
  meal,
  group,
  notice,
  children,
}: {
  meal: Meal;
  group: Group;
  notice?: ReactNode;
  /** What can be done about it, at the end. */
  children: ReactNode;
}) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const height = insets.top + 250;
  const { isPast, onScroll } = usePastPicture(height);
  const [opened, setOpened] = useState<Shot>();
  const { personId, id, place, visit, others } = meal;
  const shots = visit.photos.map((photo) => ({ personId, id, photo }));
  const { shown, more } = useFew(visit.dishes, mostDishes);
  const author = nameOf(group, personId);
  const day = dateName(visit.visitedOn);
  const ids = group.people.map((one) => one.id);
  const names = ids.map((one) => (one === group.me ? "you" : nameOf(group, one)));
  return (
    <>
      <StatusBarOverPicture isPast={isPast} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={32}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
      >
        <RimWithSeat
          height={height}
          picture={
            <SharedPhoto
              group={group}
              shots={shots}
              fallback={<KindPicture kind={place.kind} top={insets.top - 42} scale={1.1} />}
              label={`Photos of ${place.name}`}
              onPress={setOpened}
              style={{ flex: 1 }}
            />
          }
          shaded={shots.length > 0}
          seat={<OtherCup group={group} other={{ personId, score: visit.score }} size={68} />}
        >
          <PictureTitle
            title={place.name}
            text={[capital(day), place.address].filter(Boolean).join(", ")}
            kind={place.kind}
          />
        </RimWithSeat>
        <View style={{ height: 16 }} />
        {notice}
        <View style={styles.part}>
          <Text accessibilityRole="header" weight={600} size={20}>
            Who was there
          </Text>
          <View style={styles.there}>
            {ids.length > mostInStack ? null : (
              <FaceStack
                group={group}
                ids={ids}
                size={36}
                most={mostInStack}
                edge={colours.background}
              />
            )}
            <Text style={{ flex: 1, lineHeight: 24 }}>{upToThree(names, others)}</Text>
          </View>
        </View>
        {ids.length > mostInStack ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.faces}
          >
            {ids.map((one) => (
              <View key={one} accessible style={styles.person}>
                <MemberFace group={group} personId={one} size={44} />
                <Text size={14} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                  {nameOf(group, one)}
                </Text>
              </View>
            ))}
          </ScrollView>
        ) : null}
        {visit.dishes.length > 0 ? (
          <View style={styles.part}>
            <Text accessibilityRole="header" weight={600} size={20}>
              {`What ${author} had`}
            </Text>
            {shown.map((dish, index) => {
              const rating = ratingOf(visit.dishRatings, dish);
              const words = rating && ratingWords[rating];
              return (
                <View
                  // The same dish can be there twice.
                  key={index}
                  accessible
                  accessibilityLabel={[dish, words].filter(Boolean).join(", ")}
                  style={styles.dish}
                >
                  <Text weight={500} size={17} style={{ flex: 1 }}>
                    {dish}
                  </Text>
                  {rating ? (
                    <>
                      <RatingMark
                        rating={rating}
                        size={18}
                        colour={rating === "loved" ? colours.accent : colours.muted}
                      />
                      <Text size={15} colour={colours.muted}>
                        {words}
                      </Text>
                    </>
                  ) : null}
                </View>
              );
            })}
            {more}
          </View>
        ) : null}
        {visit.note ? (
          <View style={styles.part}>
            <Text style={{ lineHeight: 24 }}>{`“${visit.note}”`}</Text>
          </View>
        ) : null}
        <View style={styles.part}>{children}</View>
      </ScrollView>
      {opened ? (
        <PhotoViewer
          sourceOf={(shot) => sourceOf(group, shot)}
          shots={shots}
          first={opened}
          title={place.name}
          captionOf={() => `${author}, ${day}`}
          onClose={() => setOpened(undefined)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  part: { paddingHorizontal: 20, marginBottom: 24, gap: 10 },
  there: { flexDirection: "row", alignItems: "center", gap: 12 },
  faces: { gap: 8, paddingHorizontal: 20, paddingBottom: 24 },
  person: { minWidth: 58, maxWidth: 96, alignItems: "center", gap: 3 },
  dish: { minHeight: 32, flexDirection: "row", alignItems: "center", gap: 8 },
});
