import { useRouter } from "expo-router";
import { ChevronRight, UsersRound } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ratingOf, ratingWords } from "../dish-ratings";
import { nameOf, namesOf, whoseCup } from "../list-places";
import { capital, dateName, listed } from "../places";
import { upToThree } from "../tagging";
import { useTheme } from "../theme";
import {
  averageAt,
  cupsAt,
  dishesAtMeal,
  type SharedDish,
  type ShownPart,
  type WholeMeal,
} from "../whole-meal";
import { KindPicture } from "./kind-picture";
import { FaceStack, MemberFace } from "./member-face";
import { PhotoViewer } from "./photo-viewer";
import { PlaceLinks } from "./place-links";
import { RatingMark } from "./rating-mark";
import { PictureTitle, RimWithSeat, StatusBarOverPicture, usePastPicture } from "./rim";
import { useProfilePage } from "./profile-link";
import { MyCup, OtherCup, pairWidth } from "./score-pair";
import { SharedPhoto, type Shot, sourceOf } from "./shared-photo";
import { mostDishes } from "./show-more";
import { Text } from "./text";

const cup = 68;
const faceSize = 48;

/**
 * A meal, for any number of people: their scores, who was there, and what they had. `picked` is whose
 * part shows. Without one it is everyone's.
 */
export function MealDetails({
  whole,
  picked,
  onPick,
  onAdd,
  isSame = false,
  notice,
  children,
}: {
  whole: WholeMeal;
  picked?: string;
  onPick: (personId?: string) => void;
  /** Says how it was for you. */
  onAdd: () => void;
  /** It asks below whether a visit of yours is this one, which also shows what the others gave it. */
  isSame?: boolean;
  notice?: ReactNode;
  /** What can be done about it, at the end. */
  children: ReactNode;
}) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const height = insets.top + 250;
  const { isPast, onScroll } = usePastPicture(height);
  const router = useRouter();
  const [opened, setOpened] = useState<Shot>();
  const { group, place, parts, others } = whole;
  const pageFor = useProfilePage(group);
  const only = parts.length === 1 ? parts[0]!.personId : undefined;
  const who = picked ?? only;
  const part = parts.find(({ personId }) => personId === who);
  const shots = (who ? (part ? [part] : []) : parts).flatMap(({ personId, id, visit }) =>
    visit.photos.map((photo) => ({ personId, id, photo })),
  );
  const { mine, other } = cupsAt(whole);
  const whoseOther = whoseCup(other);
  const ids = group.people.map((one) => one.id);
  const names = ids.map((one) => (one === group.me ? "you" : nameOf(group, one)));
  const faces = [
    ...ids.filter((one) => one === group.me),
    ...ids.filter((one) => one !== group.me),
  ];
  const page = who ? pageFor(who) : undefined;
  const day = dateName(whole.visitedOn);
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
              // Another person's photos start afresh.
              key={who ?? ""}
              group={group}
              shots={shots}
              fallback={<KindPicture kind={place.kind} top={insets.top - 42} scale={1.1} />}
              label={`Photos of ${place.name}`}
              onPress={setOpened}
              style={{ flex: 1 }}
            />
          }
          shaded={shots.length > 0}
          seatWidth={other ? pairWidth(cup) : undefined}
          seat={
            <View style={{ flexDirection: "row", gap: 2 }}>
              <MyCup
                group={group}
                score={mine}
                size={cup}
                onAdd={onAdd}
                addLabel="Add your score"
              />
              {other ? (
                <OtherCup
                  group={group}
                  other={other}
                  size={cup}
                  onPress={whoseOther === undefined ? undefined : () => onPick(whoseOther)}
                />
              ) : null}
            </View>
          }
        >
          <PictureTitle
            title={place.name}
            text={[capital(day), place.address].filter(Boolean).join(", ")}
            kind={place.kind}
          />
        </RimWithSeat>
        <View style={{ height: 16 }} />
        {notice}
        {whole.isHidden ? (
          <View style={styles.hidden}>
            <Text accessibilityRole="header" weight={600} size={24} style={styles.centred}>
              {`What did ${whoseOther === undefined ? "everyone" : nameOf(group, whoseOther)} think?`}
            </Text>
            <Text colour={colours.muted} style={[styles.centred, { lineHeight: 24 }]}>
              {isSame
                ? "Say if it was the same visit to find out."
                : "Add how it was for you to find out."}
            </Text>
          </View>
        ) : null}
        <PlaceLinks place={place} style={styles.links} />
        <View style={[styles.part, { marginBottom: 12 }]}>
          <Text accessibilityRole="header" weight={600} size={20}>
            Who was there
          </Text>
          <Text style={{ lineHeight: 24 }}>{capital(upToThree(names, others))}</Text>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.faces}
        >
          {parts.length > 1 ? (
            <Face
              name="Everyone"
              score={averageAt(whole) ?? "?"}
              isPicked={!who}
              onPress={() => onPick(undefined)}
            >
              <View style={[styles.everyone, { backgroundColor: colours.ink }]}>
                <UsersRound size={24} color={colours.background} strokeWidth={2.2} />
              </View>
            </Face>
          ) : null}
          {faces.map((one) => (
            <Face
              key={one}
              name={nameOf(group, one)}
              score={scoreOf(parts.find(({ personId }) => personId === one))}
              isPicked={who === one}
              onPress={() => onPick(one)}
            >
              <MemberFace group={group} personId={one} size={faceSize} />
            </Face>
          ))}
        </ScrollView>
        {who && page ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(page)}
            style={({ pressed }) => [styles.name, { opacity: pressed ? 0.8 : 1 }]}
          >
            <Text weight={600} size={17} colour={colours.accent} style={{ flexShrink: 1 }}>
              {`${nameOf(group, who)}’s profile`}
            </Text>
            <ChevronRight size={20} color={colours.accent} />
          </Pressable>
        ) : null}
        {!who ? (
          <EveryonesDishes whole={whole} />
        ) : part ? (
          <OnesDishes part={part} name={who === group.me ? "you" : nameOf(group, who)} />
        ) : (
          <View style={styles.part}>
            <Text colour={colours.muted} style={{ lineHeight: 24 }}>
              {who === group.me
                ? "You haven’t added how it was."
                : `${nameOf(group, who)} hasn’t added how it was.`}
            </Text>
          </View>
        )}
        <View style={styles.part}>{children}</View>
      </ScrollView>
      {opened ? (
        <PhotoViewer
          sourceOf={(shot) => sourceOf(group, shot)}
          shots={shots}
          first={opened}
          title={place.name}
          captionOf={({ personId }) => `${nameOf(group, personId)}, ${day}`}
          onClose={() => setOpened(undefined)}
        />
      ) : null}
    </>
  );
}

const scoreOf = (part?: ShownPart) => part && (part.visit.score ?? "Has scored");

/** Someone at the meal, or everyone, with their score. A tap shows what they had. */
function Face({
  name,
  score,
  isPicked,
  onPress,
  children,
}: {
  name: string;
  /** "Has scored" for someone whose score is hidden, and "?" for everyone's. */
  score?: number | "Has scored" | "?";
  isPicked: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const { colours } = useTheme();
  const spokenScore =
    score === undefined
      ? "not yet"
      : score === "?"
        ? "scores hidden"
        : score === "Has scored"
          ? "has scored"
          : `${score} out of 10`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${spokenScore}`}
      accessibilityState={{ selected: isPicked }}
      onPress={onPress}
      style={({ pressed }) => [styles.person, { opacity: pressed ? 0.8 : 1 }]}
    >
      <View style={[styles.ring, { borderColor: isPicked ? colours.accent : "transparent" }]}>
        {children}
      </View>
      <Text
        size={14}
        weight={isPicked ? 600 : undefined}
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}
      >
        {name}
      </Text>
      <Text size={13} colour={colours.muted} numberOfLines={1} maxFontSizeMultiplier={1.3}>
        {score === undefined ? "Not yet" : score}
      </Text>
    </Pressable>
  );
}

function EveryonesDishes({ whole: { parts, group } }: { whole: WholeMeal }) {
  const { colours } = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const dishes = dishesAtMeal(parts);
  if (dishes.length === 0) return null;
  const countsOf = ({ loved, notAgain }: SharedDish) =>
    [loved > 0 && `${loved} loved it`, notAgain > 0 && `${notAgain} not again`]
      .filter(Boolean)
      .join(", ");
  const whoHad = (ids: string[]) =>
    ids.length > 3
      ? upToThree(ids.map((one) => nameOf(group, one)))
      : ids[0] === group.me && ids.length > 1
        ? listed(["You", ...ids.slice(1).map((one) => nameOf(group, one))])
        : capital(namesOf(group, ids));
  return (
    <View style={styles.part}>
      <Text accessibilityRole="header" weight={600} size={20}>
        What everyone had
      </Text>
      {(isOpen ? dishes : dishes.slice(0, mostDishes)).map((dish) => {
        const counts = countsOf(dish);
        return (
          <View
            key={dish.name}
            accessible
            accessibilityLabel={`${[dish.name, counts].filter(Boolean).join(", ")}. ${whoHad(dish.who)} had it`}
            style={styles.dish}
          >
            <View style={{ flex: 1 }}>
              <Text weight={500} size={17}>
                {dish.name}
              </Text>
              {counts ? (
                <Text size={15} colour={colours.muted}>
                  {counts}
                </Text>
              ) : null}
            </View>
            <FaceStack group={group} ids={dish.who} size={28} edge={colours.background} />
          </View>
        );
      })}
      {!isOpen && dishes.length > mostDishes ? (
        <Pressable accessibilityRole="button" onPress={() => setIsOpen(true)} style={styles.all}>
          <Text weight={600} colour={colours.accent}>
            {`See all ${dishes.length} dishes`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function OnesDishes({ part: { visit }, name }: { part: ShownPart; name: string }) {
  const { colours } = useTheme();
  if (visit.dishes.length === 0 && !visit.note) return null;
  return (
    <View style={styles.part}>
      {visit.dishes.length > 0 ? (
        <Text accessibilityRole="header" weight={600} size={20}>
          {`What ${name} had`}
        </Text>
      ) : null}
      {visit.dishes.map((dish, index) => {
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
      {visit.note ? <Text style={{ lineHeight: 24 }}>{`“${visit.note}”`}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: { paddingHorizontal: 20, marginBottom: 24, gap: 6 },
  centred: { textAlign: "center" },
  links: { marginHorizontal: 20, marginBottom: 24 },
  part: { paddingHorizontal: 20, marginBottom: 24, gap: 10 },
  name: {
    minHeight: 44,
    marginTop: -16,
    marginBottom: 6,
    marginHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  faces: { gap: 6, paddingHorizontal: 16, paddingBottom: 24 },
  person: { minWidth: 64, maxWidth: 96, alignItems: "center", gap: 2 },
  ring: { borderWidth: 2, borderRadius: faceSize, padding: 2 },
  everyone: {
    width: faceSize,
    height: faceSize,
    borderRadius: faceSize / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  dish: { minHeight: 32, flexDirection: "row", alignItems: "center", gap: 8 },
  all: { minHeight: 44, justifyContent: "center" },
});
