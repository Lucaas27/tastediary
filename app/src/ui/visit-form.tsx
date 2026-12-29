import { CalendarDays, ImageMinus, Plus, Search, Users, X } from "lucide-react-native";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import {
  Image,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { GestureDetector, useNativeGesture } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type Rating, ratingOf } from "../dish-ratings";
import { useDishIdeas } from "../dishes";
import type { WrittenVisit } from "../draft";
import {
  addToNote,
  type Checks,
  fillIn,
  longestNote,
  noChecks,
  type OnForm,
  swapPerson,
} from "../fill-in";
import type { Filled } from "../learned-dishes";
import type { PastMeal, PickedPhoto } from "../past-meals";
import { firstDetails } from "../photo-details";
import { draftPhotoName, photoUri } from "../photos";
import { sameName } from "../names";
import { invitedWords, inviteToVisit, useInvited } from "../invited";
import { sharerCalled } from "../people";
import { dishMeant } from "../phone-match";
import { sharesMeals, useSharing } from "../sharing";
import { notAtMeal, seenWords, whoSees } from "../tagging";
import {
  dayName,
  type Joins,
  type Kind,
  type PlaceInfo,
  toPence,
  today,
  toPounds,
  type Visit,
} from "../places";
import { onPicture, useTheme } from "../theme";
import type { CheckedField, Said } from "../voice";
import { checkWords, noteTooLong } from "../voice-words";
import { useAtMeal } from "../whole-meal";
import { AboveKeyboard } from "./above-keyboard";
import { Button } from "./button";
import { CheckTag, spokenCheck } from "./check-tag";
import { DaySheet } from "./day-sheet";
import { AddedDish, DishChip } from "./dish-chip";
import { DishSheet } from "./dish-sheet";
import { AskAboutDish, type Asked, ownDishes, useDraftDishes } from "./draft-dishes";
import { KindPicture } from "./kind-picture";
import { KindPill } from "./kind-pill";
import { KindSheet } from "./kind-sheet";
import { ListTicks, useListTicks } from "./list-ticks";
import { PeopleSheet } from "./people-sheet";
import { NameFace } from "./person-face";
import { PhotoProblem, PhotoStrip, useDraftPhotos } from "./photo-picker";
import { PictureButton } from "./rim";
import { TextButton } from "./place-search";
import { ScoreHero } from "./score-hero";
import { Text } from "./text";
import { VoiceButton, VoicePanel, VoiceProblem, VoiceSheets } from "./voice-parts";
import type { Voice } from "./use-voice";

/** How many ideas show before opening the sheet with all of them. */
const fewIdeas = 4;

const checkPeople = "Check who was there to save";
const pickDay = "Pick the day to save";

/**
 * Everything typed and picked so far, for a new visit or one being changed. A list is ticked for
 * someone only when they started from that list. `kept` is one that is picked up again. `joins` is the
 * meal that a new one adds to. `past` is one of several that were sorted from photos, and it is never
 * taken for today's.
 */
export function useVisitDraft(
  visit?: Visit,
  {
    fromList,
    kept,
    joins,
    past,
  }: { fromList?: string; kept?: WrittenVisit; joins?: Joins; past?: PastMeal } = {},
) {
  const [score, setScore] = useState(kept?.score ?? visit?.score);
  const dishes = useDraftDishes(
    kept?.dishes ?? visit?.dishes ?? [],
    kept?.dishRatings ?? visit?.dishRatings ?? [],
    kept?.again,
  );
  const paid = visit?.pricePence === undefined ? "" : toPounds(visit.pricePence);
  const [price, setPrice] = useState(kept?.price ?? paid);
  // Left undefined for today, so a visit saved after midnight gets the right day.
  const [chosenDay, setChosenDay] = useState(kept?.visitedOn ?? visit?.visitedOn);
  /** Whether the visit was started from its photos, so that they say the day until someone does. */
  const [isFromPhotos, setIsFromPhotos] = useState(false);
  /** Whether someone has answered about the day of the photos that are there now. */
  const [isDaySettled, setIsDaySettled] = useState(false);
  const [people, setPeople] = useState(kept?.people ?? visit?.people ?? []);
  const [note, setNote] = useState(kept?.note ?? visit?.note ?? "");
  /** Undefined until the switch is touched, so that a change made on another phone stays. */
  const [shareNote, setShareNote] = useState(kept?.shareNote);
  const savedPhotos = visit?.photos.map(photoUri) ?? [];
  const photos = useDraftPhotos(
    savedPhotos,
    kept?.photos,
    visit?.flaggedPhotos?.length,
    past?.photos,
  );
  const photoDays = photos.photos.flatMap((uri) => photos.details[uri]?.day ?? []);
  // The day of a past meal stays, also when its photos are taken off.
  const dayFromPhotos = chosenDay
    ? undefined
    : (past?.day ?? (isFromPhotos ? photoDays[0] : undefined));
  const visitedOn = chosenDay ?? dayFromPhotos;
  const setVisitedOn = (day: string | undefined) => {
    setChosenDay(day);
    setIsDaySettled(true);
  };
  const lists = useListTicks(visit?.lists, fromList, kept?.ticked);
  const sharers = useSharing().people;
  /** Those invited from this form, each with the ID of the invite. */
  const [invited, setInvited] = useState(kept?.invited ?? []);
  const inviteState = useInvited();
  const seenBy = whoSees(people, sharers, visit);
  // Whoever has that name at your table by now isn't who the invite waits for.
  const waiting = invited.filter(({ name, id }) => {
    const sharer = sharerCalled(name, sharers);
    return inviteState(name, id) === "waiting" && !(sharer && sharesMeals(sharer));
  });
  const waitingFor = people.filter((name) => waiting.some((one) => sameName(one.name, name)));
  const atMeal = useAtMeal(visit?.joins ?? joins);
  const others = atMeal ? notAtMeal(seenBy.names, atMeal, sharers) : seenBy.names;
  /** Who may read the note once it is shared, apart from those in its lists. */
  const readers = atMeal ? ["everyone who was there", ...others] : others;

  const [checks, setChecks] = useState<Checks>({ ...noChecks, people: kept?.guessed ?? [] });
  /** Whether saving would show the visit to someone whose name was only guessed. */
  const mustCheckPeople = seenBy.tagged.some(({ name }) =>
    checks.people.some((one) => sameName(one, name)),
  );
  /** The dishes that voice put on the form, to learn from once the visit is saved. */
  const [filled, setFilled] = useState<Filled[]>(kept?.filled ?? []);
  /** Words that aren't on the form yet. They go in the note if the app ends before they are. */
  const [held, setHeld] = useState("");
  const onForm: OnForm = {
    score,
    price,
    visitedOn,
    people,
    note,
    dishes: dishes.names,
    dishRatings: dishes.ratings,
  };
  // An answer arrives long after the form it was asked from was drawn.
  const latest = useRef(onForm);
  useLayoutEffect(() => {
    latest.current = onForm;
  });
  const looked = (field: CheckedField) =>
    setChecks((all) => ({ ...all, fields: all.fields.filter((one) => one !== field) }));
  const lookedAtDish = (name: string) =>
    setChecks((all) => ({ ...all, dishes: all.dishes.filter((one) => !sameName(one, name)) }));

  const pricePence = toPence(price);
  const badPrice = price.trim() !== "" && pricePence === undefined;
  const needsDay = past !== undefined && !visitedOn;
  return {
    score,
    setScore: (next: number) => {
      setScore(next);
      looked("score");
    },
    dishes: {
      ...dishes,
      rate: (name: string, rating?: Rating) => {
        dishes.rate(name, rating);
        lookedAtDish(name);
      },
    },
    price,
    setPrice: (next: string) => {
      setPrice(next);
      looked("price");
    },
    badPrice,
    visitedOn,
    needsDay,
    setVisitedOn: (next: string) => {
      setVisitedOn(next);
      looked("day");
    },
    people,
    setPeople,
    /** Says who sees the visit once it is saved, because they were there. */
    seen: invitedWords(
      waitingFor,
      seenWords({ names: others, others: seenBy.others, isPart: atMeal !== undefined }),
      lists.ticked.length === 0,
    ),
    /** Someone on it was asked to your table from here. */
    onInvited: (name: string, id: string) => {
      setInvited((all) => [...all, { name, id }]);
      // One that is saved with their name on it is theirs to see, even if this form is closed.
      if (visit?.people.some((one) => sameName(one, name))) inviteToVisit(visit.id, [id]);
    },
    /** Call this once it is saved. */
    shareWithInvited: (visitId: string) =>
      inviteToVisit(
        visitId,
        waiting
          .filter((one) => people.some((name) => sameName(one.name, name)))
          .map(({ id }) => id),
      ),
    readers,
    note,
    setNote: (next: string) => {
      setNote(next);
      looked("note");
    },
    /** The day, while it is only what the photos say. */
    dayFromPhotos,
    /** Another day that the photos say, to offer and never to use by itself. */
    otherDay: !isDaySettled && !photoDays.includes(visitedOn ?? today()) ? photoDays[0] : undefined,
    allPhotosFrom: (day: string) => photos.photos.every((uri) => photos.details[uri]?.day === day),
    keepDay: () => setIsDaySettled(true),
    /** Where the photos were taken. Only for looking around there: it must never be saved. */
    photosTakenAt: firstDetails(photos.photos.map((uri) => photos.details[uri])).position,
    /** Starts the visit from photos, which then say the day. `onSeveral` gets those of several meals. */
    addFirstPhotos: (onSeveral?: (picked: PickedPhoto[]) => void) => {
      setIsFromPhotos(true);
      setIsDaySettled(false);
      return photos.add("library", onSeveral);
    },
    /** What someone said that needs another look. */
    checks,
    looked,
    lookedAtDish,
    lookedAtPeople: () => setChecks((all) => ({ ...all, people: [] })),
    onForm,
    filled,
    hold: setHeld,
    /** Puts what someone said on the form, and says whether some of it needs another look. */
    fill: (said: Said, before: OnForm) => {
      const { form, checks: more } = fillIn(latest.current, before, said);
      setHeld("");
      setScore(form.score);
      setPrice(form.price);
      // Setting the same one would turn what the photos say into what someone said.
      if (form.visitedOn !== latest.current.visitedOn) setVisitedOn(form.visitedOn);
      setPeople(form.people);
      setNote(form.note);
      dishes.replace(form.dishes, form.dishRatings);
      const { again } = dishes;
      if (again && said.dishes.some(({ name }) => dishMeant(name, [again]))) dishes.keepAgain();
      const { dishes: were } = latest.current;
      const isIn = (names: string[], name: string) => names.some((one) => sameName(one, name));
      const added = said.dishes.filter(({ name }) => isIn(form.dishes, name) && !isIn(were, name));
      setFilled((all) => [
        ...all,
        ...added.map(({ name, heard = name }) => ({ heard, name, before: were })),
      ]);
      setChecks((all) => joined(all, more));
      return [more.fields, more.people, more.dishes].some((list) => list.length > 0);
    },
    addToNote: (words: string) => {
      setHeld("");
      setNote((now) => addToNote(now, words));
    },
    checkPlace: () => setChecks((all) => joined(all, { ...noChecks, fields: ["place"] })),
    swapPerson: (guessed: string, chosen?: string) => {
      setPeople((now) => swapPerson(now, guessed, chosen));
      setChecks((all) => ({
        ...all,
        people: all.people.filter((name) => !sameName(name, guessed)),
      }));
    },
    noteShared: shareNote ?? visit?.noteShared ?? false,
    setShareNote,
    photos: {
      ...photos,
      add: (from: "camera" | "library") => {
        setIsDaySettled(false);
        // Someone may have closed the library without choosing any, and then the visit wasn't.
        if (photoDays.length === 0) setIsFromPhotos(false);
        return photos.add(from);
      },
    },
    lists,
    /** Whether closing now would lose anything. */
    hasWork:
      held !== "" ||
      score !== visit?.score ||
      !isSameList(ownDishes(dishes), visit?.dishes ?? []) ||
      dishes.names.some(
        (name) => ratingOf(dishes.ratings, name) !== ratingOf(visit?.dishRatings ?? [], name),
      ) ||
      price !== paid ||
      visitedOn !== visit?.visitedOn ||
      !isSameList(people, visit?.people ?? []) ||
      note.trim() !== (visit?.note ?? "").trim() ||
      (shareNote ?? visit?.noteShared) !== visit?.noteShared ||
      photos.adding ||
      !isSameList(photos.photos, savedPhotos) ||
      lists.isChanged,
    written: {
      score,
      dishes: dishes.names,
      dishRatings: dishes.ratings,
      ...(dishes.again && { again: dishes.again }),
      filled,
      price,
      // It may be picked up again on another day.
      visitedOn: visitedOn ?? today(),
      people,
      ...(invited.length > 0 && { invited }),
      ...(checks.people.length > 0 && { guessed: checks.people }),
      note: addToNote(note, held),
      shareNote,
      ticked: lists.ticked,
      photos: photos.photos.filter((uri) => !savedPhotos.includes(uri)).map(draftPhotoName),
    } satisfies WrittenVisit,
    /** What to do before this can be saved. */
    missing:
      score === undefined
        ? "Pick a score to save"
        : needsDay
          ? pickDay
          : badPrice
            ? "Check the price to save"
            : note.length > longestNote
              ? noteTooLong
              : photos.adding
                ? "Adding photos…"
                : mustCheckPeople
                  ? checkPeople
                  : undefined,
    details: {
      dishes: dishes.names,
      dishRatings: dishes.ratings,
      pricePence,
      visitedOn,
      people,
      tagged: seenBy.tagged,
      note,
      // When nobody else sees the visit, it must be switched on again for the next who does.
      noteShared: lists.ticked.length + readers.length > 0 ? shareNote : false,
    },
  };
}

const joined = (a: Checks, b: Checks): Checks => ({
  fields: [...new Set([...a.fields, ...b.fields])],
  people: [...new Set([...a.people, ...b.people])],
  dishes: [...new Set([...a.dishes, ...b.dishes])],
});

const isSameList = (a: string[], b: string[]) =>
  a.length === b.length && a.every((one, index) => one === b[index]);

export type VisitDraft = ReturnType<typeof useVisitDraft>;

export function VisitForm({
  draft,
  place,
  subtitle,
  onKind,
  onChangePlace,
  onClose,
  action,
  onSave,
  failed,
  voice,
  steps,
  children,
}: {
  draft: VisitDraft;
  place: PlaceInfo;
  subtitle?: string;
  onKind: (kind: Kind) => void;
  onChangePlace?: () => void;
  onClose: () => void;
  action: string;
  onSave: () => void;
  failed: boolean;
  /** Without it, there is no microphone. */
  voice?: Voice;
  /** For one of several visits: how far they are, and a way to leave this one out. */
  steps?: { bar: ReactNode; skip: ReactNode };
  children?: ReactNode;
}) {
  const [picked, setPicked] = useState(0);
  const [open, setOpen] = useState<"day" | "people" | "kind" | "dishes">();
  const [writing, setWriting] = useState(false);
  const { colours, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { photos, people, dishes } = draft;
  const [asked, setAsked] = useState<Asked>();
  const shown = Math.min(picked, photos.photos.length - 1);
  const uri = photos.photos[shown];
  const day = draft.visitedOn ?? today();
  // On iPhone the screen is a card that already starts below the status bar.
  const top = Platform.OS === "ios" ? 16 : insets.top + 12;
  const typed = {
    placeholderTextColor: colours.muted,
    selectionColor: colours.accent,
    keyboardAppearance: isDark ? ("dark" as const) : ("light" as const),
    maxFontSizeMultiplier: 2,
  };
  const ideas = useDishIdeas(place);
  // The first few that aren't on the visit yet.
  const likely = dishes.isFull
    ? []
    : [...ideas.mine, ...ideas.others]
        .map(({ name }) => name)
        .filter((name) => !dishes.names.some((dish) => sameName(dish, name)))
        .slice(0, fewIdeas);
  const { checks } = draft;
  /** Everything else is ready, so the button opens the names. */
  const isCheckNext = draft.missing === checkPeople;
  const isDayNext = draft.missing === pickDay;
  const mustLook = (field: CheckedField) => checks.fields.includes(field);
  const openSheet = (sheet: "day" | "people" | "kind" | "dishes") => {
    Keyboard.dismiss();
    if (sheet === "day") draft.looked("day");
    setOpen(sheet);
  };
  const ask = (one: Asked) => {
    Keyboard.dismiss();
    draft.lookedAtDish(one.name);
    setAsked(one);
  };

  const scroll = useNativeGesture({ disableReanimated: true });
  const form = useRef<ScrollViewInstance>(null);
  // Next to the photos there is no room for big letters, so those go below.
  const isBigText = useWindowDimensions().fontScale > 1.2;
  const [titleHeight, setTitleHeight] = useState(0);
  const view = useRef({ top: 0, height: 0 });
  /** Brings the box being typed in above the keyboard, and above the save button. */
  const showTyping = () => {
    const box = TextInput.State.currentlyFocusedInput();
    const inside = form.current?.getInnerViewRef();
    if (!box || !inside) return;
    box.measureLayout(inside, (_x, y, _width, height) => {
      const below = y + height + 20 - (view.current.top + view.current.height);
      if (below > 0) form.current?.scrollTo({ y: view.current.top + below });
    });
  };
  const showScore = () => {
    Keyboard.dismiss();
    form.current?.scrollTo({ y: 0 });
  };

  return (
    <AboveKeyboard>
      <GestureDetector gesture={scroll}>
        <ScrollView
          ref={form}
          onScroll={({ nativeEvent }) => {
            view.current.top = nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          // The keyboard has just made it shorter, or taller again.
          onLayout={({ nativeEvent }) => {
            view.current.height = nativeEvent.layout.height;
            showTyping();
          }}
          contentInsetAdjustmentBehavior="never"
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 20 }}
        >
          <ScoreHero
            // Large text makes the name and address taller, and they must stay below the buttons.
            height={top + Math.max(226, 44 + 12 + titleHeight + styles.title.paddingBottom)}
            scroll={scroll}
            shaded={uri !== undefined}
            score={draft.score}
            onScore={draft.setScore}
            picture={
              uri ? (
                <Image
                  source={{ uri }}
                  resizeMode="cover"
                  style={{ width: "100%", height: "100%" }}
                />
              ) : (
                <KindPicture kind={place.kind} top={-12} scale={0.86} />
              )
            }
          >
            <View style={[styles.top, { paddingTop: top }]}>
              <PictureButton label="Close" onPress={onClose}>
                <X size={22} color={onPicture.ink} />
              </PictureButton>
              {steps?.bar}
              {uri ? (
                <PictureButton
                  label={`Remove photo ${shown + 1}`}
                  onPress={() => {
                    photos.remove(uri);
                    setPicked(Math.max(0, shown - 1));
                  }}
                >
                  <ImageMinus size={20} color={onPicture.ink} />
                </PictureButton>
              ) : null}
              {steps?.skip}
            </View>
            <View style={styles.title}>
              <View
                testID="visit-title"
                onLayout={({ nativeEvent }) => setTitleHeight(nativeEvent.layout.height)}
                style={isBigText ? { gap: 12 } : styles.beside}
              >
                <View style={isBigText ? { gap: 4 } : { flex: 1, gap: 4 }}>
                  <Text
                    accessibilityRole="header"
                    weight={600}
                    size={28}
                    colour={onPicture.ink}
                    numberOfLines={2}
                  >
                    {place.name}
                  </Text>
                  <View style={{ marginVertical: 4 }}>
                    <KindPill kind={place.kind} onPress={() => openSheet("kind")} />
                  </View>
                  <View style={styles.where}>
                    {subtitle ? (
                      <Text
                        size={15}
                        colour={onPicture.ink}
                        numberOfLines={2}
                        style={{ flexShrink: 1 }}
                      >
                        {subtitle}
                      </Text>
                    ) : null}
                    {onChangePlace ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Change place"
                        hitSlop={{ top: 12, bottom: 12, left: 12, right: 24 }}
                        onPress={onChangePlace}
                      >
                        <Text
                          size={15}
                          weight={600}
                          colour={onPicture.ink}
                          style={{ textDecorationLine: "underline" }}
                        >
                          Change
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
                <PhotoStrip {...photos} shown={shown} onShow={setPicked} />
              </View>
            </View>
          </ScoreHero>

          <View style={{ paddingHorizontal: 20, gap: 10 }}>
            <PhotoProblem {...photos} />
            {mustLook("place") || mustLook("score") || mustLook("price") ? (
              <View style={styles.dishes}>
                {mustLook("place") ? <CheckTag>{checkWords.place}</CheckTag> : null}
                {mustLook("score") ? <CheckTag>{checkWords.score}</CheckTag> : null}
                {mustLook("price") ? <CheckTag>{checkWords.price}</CheckTag> : null}
              </View>
            ) : null}
            <View style={styles.between}>
              <Question>What I had</Question>
              <TextInput
                accessibilityLabel="Price"
                accessibilityHint={
                  draft.badPrice
                    ? "Use a price like 12.50"
                    : mustLook("price")
                      ? checkWords.price
                      : undefined
                }
                placeholder="£ Price"
                value={draft.price}
                onChangeText={draft.setPrice}
                keyboardType="decimal-pad"
                returnKeyType="done"
                maxLength={9}
                {...typed}
                style={[
                  styles.price,
                  {
                    color: draft.badPrice ? colours.danger : colours.ink,
                    fontFamily: "Onest_500Medium",
                  },
                ]}
              />
            </View>
            <View style={styles.dishes}>
              {dishes.names.map((dish, index) => (
                <AddedDish
                  // Two of the same dish are fine, and nothing else tells them apart.
                  key={`${index} ${dish}`}
                  name={dish}
                  rating={ratingOf(dishes.ratings, dish)}
                  toCheck={checks.dishes.some((one) => sameName(one, dish))}
                  onRate={() => ask({ name: dish, isNew: false })}
                  onRemove={() => dishes.removeAt(index)}
                />
              ))}
              {likely.map((name) => (
                <DishChip
                  key={name}
                  name={name}
                  isPicked={false}
                  onPress={() => ask({ name, isNew: true })}
                />
              ))}
              {dishes.isFull ? null : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Add a dish"
                  onPress={() => openSheet("dishes")}
                  style={[styles.add, { borderColor: colours.muted }]}
                >
                  {likely.length > 0 ? (
                    <Search size={17} color={colours.accent} strokeWidth={2.5} />
                  ) : (
                    <Plus size={18} color={colours.accent} strokeWidth={2.5} />
                  )}
                  <Text weight={600} colour={colours.accent}>
                    {likely.length > 0 ? "More" : "Add a dish"}
                  </Text>
                </Pressable>
              )}
            </View>
            {dishes.names.some((name) => !ratingOf(dishes.ratings, name)) ? (
              <Text size={14} colour={colours.muted}>
                Tap a dish to rate it
              </Text>
            ) : null}

            {draft.otherDay ? (
              <OtherDay
                day={draft.otherDay}
                photos={photos.photos.length}
                isAll={draft.allPhotosFrom(draft.otherDay)}
                onUse={draft.setVisitedOn}
                onKeep={draft.keepDay}
              />
            ) : null}
            <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
              <Tile
                label="When"
                value={draft.needsDay ? "Pick the day" : dayName(day, "short")}
                quiet={draft.needsDay}
                note={draft.dayFromPhotos ? "From your photos" : undefined}
                toCheck={mustLook("day")}
                onPress={() => openSheet("day")}
              >
                <CalendarDays size={22} color={colours.muted} />
              </Tile>
              <Tile
                label="With"
                value={
                  people.length === 0
                    ? "Add people"
                    : people.length === 1
                      ? people[0]!
                      : `${people.length} people`
                }
                spoken={people.length > 0 ? people.join(", ") : undefined}
                quiet={people.length === 0}
                toCheck={checks.people.some((name) =>
                  people.some((other) => sameName(other, name)),
                )}
                onPress={() => openSheet("people")}
              >
                {people.length === 0 ? (
                  <Users size={22} color={colours.muted} />
                ) : (
                  <View style={{ flexDirection: "row", gap: 2 }}>
                    {people.slice(0, 2).map((name) => (
                      <NameFace key={name} name={name} size={30} />
                    ))}
                  </View>
                )}
              </Tile>
            </View>
            {draft.seen ? (
              <Text size={15} colour={colours.muted} style={{ lineHeight: 21 }}>
                {draft.seen}
              </Text>
            ) : null}

            <View style={[styles.note, { backgroundColor: colours.card }]}>
              <View style={[styles.between, { flexWrap: "wrap" }]}>
                <Text size={14} colour={colours.muted}>
                  Note for future me
                </Text>
                {writing ? (
                  // Return starts a new line here, so this is what closes the keyboard.
                  <Pressable
                    accessibilityRole="button"
                    hitSlop={16}
                    onPress={() => Keyboard.dismiss()}
                  >
                    <Text size={15} weight={600} colour={colours.accent}>
                      Done
                    </Text>
                  </Pressable>
                ) : mustLook("note") ? (
                  <CheckTag />
                ) : null}
              </View>
              <TextInput
                accessibilityLabel="Note for future me"
                accessibilityHint={mustLook("note") ? spokenCheck : undefined}
                placeholder="What should I remember next time?"
                value={draft.note}
                onChangeText={draft.setNote}
                onFocus={() => {
                  setWriting(true);
                  showTyping();
                }}
                onContentSizeChange={showTyping}
                onBlur={() => setWriting(false)}
                multiline
                maxLength={longestNote}
                {...typed}
                style={[styles.writing, { color: colours.ink }]}
              />
            </View>
            <ListTicks
              of="visit"
              {...draft.lists}
              note={
                draft.note.trim() === ""
                  ? undefined
                  : {
                      isShared: draft.noteShared,
                      onShare: draft.setShareNote,
                      seenBy: draft.readers,
                    }
              }
            />
            {children}
          </View>
        </ScrollView>
      </GestureDetector>
      {voice?.isOpen ? (
        <VoicePanel voice={voice} />
      ) : (
        <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 8 }}>
          {failed ? (
            <Text accessibilityRole="alert" style={{ marginBottom: 10 }}>
              That didn’t save. Everything you typed is still here, so try again.
            </Text>
          ) : null}
          {voice ? <VoiceProblem voice={voice} /> : null}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button
              label={draft.missing ?? action}
              tone={draft.missing ? "card" : "accent"}
              disabled={
                draft.missing !== undefined &&
                draft.score !== undefined &&
                !isCheckNext &&
                !isDayNext
              }
              onPress={
                draft.score === undefined
                  ? showScore
                  : isCheckNext
                    ? () => setOpen("people")
                    : isDayNext
                      ? () => openSheet("day")
                      : onSave
              }
              style={{ flex: 1, borderRadius: 18 }}
            />
            {voice ? <VoiceButton voice={voice} isSmall /> : null}
          </View>
        </View>
      )}
      {voice ? <VoiceSheets voice={voice} /> : null}
      {open === "day" ? (
        <DaySheet day={day} onDay={draft.setVisitedOn} onClose={() => setOpen(undefined)} />
      ) : null}
      {open === "dishes" ? (
        <DishSheet
          dishes={dishes}
          // A price that is already there is what was really paid.
          onTotal={(pence) => {
            if (draft.price.trim() === "") draft.setPrice(toPounds(pence));
          }}
          ideas={ideas}
          onClose={() => setOpen(undefined)}
        />
      ) : null}
      {asked ? (
        <AskAboutDish
          asked={asked}
          dishes={dishes}
          onDone={() => setAsked(undefined)}
          onClose={() => setAsked(undefined)}
        />
      ) : null}
      {open === "people" ? (
        <PeopleSheet
          people={people}
          who={draft.seen}
          toCheck={checks.people}
          onPeople={draft.setPeople}
          onInvited={draft.onInvited}
          onClose={() => {
            draft.lookedAtPeople();
            setOpen(undefined);
          }}
        />
      ) : null}
      {open === "kind" ? (
        <KindSheet kind={place.kind} onKind={onKind} onClose={() => setOpen(undefined)} />
      ) : null}
    </AboveKeyboard>
  );
}

/** Offers the day the photos say, when the visit says another. */
function OtherDay({
  day,
  photos,
  isAll,
  onUse,
  onKeep,
}: {
  day: string;
  photos: number;
  isAll: boolean;
  onUse: (day: string) => void;
  onKeep: () => void;
}) {
  const { colours } = useTheme();
  // On one line, because a date in two halves is hard to read.
  const name = dayName(day, "short").replaceAll(" ", "\u00a0");
  const which =
    photos === 1 ? "This photo is" : isAll ? "These photos are" : "One of your photos is";
  return (
    <View style={[styles.otherDay, { borderColor: colours.accent }]}>
      <View style={styles.offer}>
        <Text size={15} style={{ flexGrow: 1, flexShrink: 1, flexBasis: 130 }}>
          {`${which} from ${name === "Today" ? "today" : name}.`}
        </Text>
        <TextButton label="Use that day" onPress={() => onUse(day)} />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Keep the day as it is"
        onPress={onKeep}
        style={styles.keep}
      >
        <X size={18} color={colours.muted} />
      </Pressable>
    </View>
  );
}

const Question = ({ children }: { children: string }) => (
  <Text accessibilityRole="header" weight={600} size={17} style={{ flexShrink: 1 }}>
    {children}
  </Text>
);

function Tile({
  label,
  value,
  spoken = value,
  note,
  quiet = false,
  toCheck = false,
  onPress,
  children,
}: {
  label: string;
  value: string;
  spoken?: string;
  /** Where the value came from. */
  note?: string;
  quiet?: boolean;
  toCheck?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[label, spoken, note, toCheck && spokenCheck].filter(Boolean).join(", ")}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text size={14} colour={colours.muted}>
          {label}
        </Text>
        {toCheck ? (
          <View style={{ flexDirection: "row" }}>
            <CheckTag />
          </View>
        ) : null}
        <Text weight={600} numberOfLines={2} colour={quiet ? colours.accent : colours.ink}>
          {value}
        </Text>
        {note ? (
          <Text size={13} colour={colours.accent}>
            {note}
          </Text>
        ) : null}
      </View>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingHorizontal: 16 },
  title: { flex: 1, justifyContent: "flex-end", paddingHorizontal: 20, paddingBottom: 10 },
  beside: { flexDirection: "row", alignItems: "flex-end", gap: 12 },
  where: { flexDirection: "row", alignItems: "center", gap: 8 },
  between: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  price: { minWidth: 100, minHeight: 44, textAlign: "right", fontSize: 17 },
  dishes: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  add: {
    minHeight: 44,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 15,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1.5,
    borderStyle: "dashed",
  },
  tile: {
    flex: 1,
    minHeight: 72,
    paddingVertical: 10,
    paddingLeft: 16,
    paddingRight: 12,
    borderRadius: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  otherDay: {
    marginTop: 10,
    borderWidth: 1.5,
    borderRadius: 18,
    paddingLeft: 16,
    paddingVertical: 4,
    flexDirection: "row",
    alignItems: "center",
  },
  offer: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 10 },
  keep: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  note: { borderRadius: 18, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12, gap: 2 },
  writing: {
    minHeight: 78,
    padding: 0,
    textAlignVertical: "top",
    fontFamily: "Onest_500Medium",
    fontSize: 18,
    lineHeight: 25,
  },
});
