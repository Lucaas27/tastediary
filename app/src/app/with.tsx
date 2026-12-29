import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { ChevronLeft, ChevronRight } from "lucide-react-native";
import { useCallback, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useProfile } from "../account";
import { facePhoto, useLists } from "../lists";
import { refreshMeals } from "../meals";
import { sameName } from "../names";
import { useInvited } from "../invited";
import { useLeft } from "../left-table";
import { linkNames } from "../linked";
import { sharerCalled, togetherWords, useNamed, visitsWith } from "../people";
import { countOf, type Entry, listed, useEntries } from "../places";
import { nameOnPhone, type Sharer, sharesMeals, stopSharing } from "../sharing";
import { isSharedWith } from "../tagging";
import { onPicture, useTheme } from "../theme";
import { Button } from "../ui/button";
import { useConfirm } from "../ui/confirm";
import { EarlierSheet } from "../ui/earlier-sheet";
import { useFaceViewer } from "../ui/face-viewer";
import { TopThree } from "../ui/favourites";
import { FoundVisit } from "../ui/found-row";
import { LeftCard } from "../ui/left-card";
import { ListRow } from "../ui/list-row";
import { MealRow } from "../ui/meal-row";
import { NamesSheet } from "../ui/names-sheet";
import { PersonFace } from "../ui/person-face";
import { TextButton } from "../ui/place-search";
import { ProfileTop, useProfileHeight } from "../ui/profile-top";
import { useReportOrBlock } from "../ui/report-or-block";
import { PictureButton, StatusBarOverPicture, usePastPicture } from "../ui/rim";
import { SameMeal } from "../ui/same-meal";
import { ShareMealsSheet } from "../ui/share-meals";
import { TasteTwin } from "../ui/taste-twin";
import { Text } from "../ui/text";
import { useWork } from "../ui/work";
import { firstToAsk, mealsWith, useAround, useNotSame } from "../whole-meal";

/**
 * Someone you eat with, and your visits together. They are only a name in your diary until you both agree
 * to share meals, or you say whose account it is. `id` is for someone who shares but has no name here, or
 * somebody else's.
 */
export default function WithScreen() {
  const { name: asked = "", id } = useLocalSearchParams<{ name: string; id?: string }>();
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isSignedIn = useProfile() !== undefined;
  const sharers = useNamed();
  const sharer = sharers.find((one) => one.id === id) ?? sharerCalled(asked, sharers);
  const entries = useEntries();
  const together = useMemo(
    () => visitsWith(entries, sharer?.names ?? [asked]),
    [entries, sharer, asked],
  );
  const around = useAround();
  // Theirs are only here. They aren't in your diary, so they don't count as your visits.
  const rows = useMemo(() => mealsWith(sharer, together, around), [sharer, together, around]);
  const notSame = useNotSame();
  const same = useMemo(() => firstToAsk(rows, around, notSame), [rows, around, notSame]);
  const { isPast, onScroll } = usePastPicture(useProfileHeight());
  // As it was written last.
  const name = sharer
    ? nameOnPhone(sharer)
    : (together[0]?.visit.people.find((one) => sameName(one, asked)) ?? asked).trim();
  const [isAsking, setIsAsking] = useState(false);
  const invited = useInvited()(name);
  // By now they may be only a name here, so whoever this page was about counts too.
  const [lastId, setLastId] = useState(sharer?.id);
  if (sharer && sharer.id !== lastId) setLastId(sharer.id);
  const left = useLeft().find((one) => one.id === (id ?? lastId));
  // They said yes while this was open. It mustn't come back when the sharing stops.
  const isSharing = sharer !== undefined && !sharer.isLinked;
  if (isSharing && isAsking) setIsAsking(false);
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const { viewer, ...face } = useFaceViewer(name, sharer && facePhoto(sharer));
  const count = together.length > 0 ? togetherWords(together.length) : undefined;

  useFocusEffect(
    useCallback(() => {
      // Without signal, this is as the phone last heard.
      if (isSignedIn) refreshMeals().catch(() => undefined);
    }, [isSignedIn]),
  );

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={isPast} />
      <FlatList
        data={rows}
        keyExtractor={({ entry, meal }) => (meal ? `${meal.personId}/${meal.id}` : entry.visit.id)}
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: 20 }}>
            {item.whole && (item.meal || item.whole.parts.length > 1) ? (
              <MealRow whole={item.whole} />
            ) : item.entry ? (
              <FoundVisit entry={item.entry} />
            ) : null}
          </View>
        )}
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={32}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={
          <>
            <ProfileTop
              name={name}
              text={
                sharer && isSharing
                  ? [sharesMeals(sharer) ? "At your table" : "Sharing scores", count]
                      .filter(Boolean)
                      .join(". ")
                  : count
              }
              face={<PersonFace person={{ name, visits: together.length, sharer }} size={76} />}
              {...face}
            />
            {left ? (
              <View style={{ marginHorizontal: 20, marginTop: 20 }}>
                <LeftCard {...left} />
              </View>
            ) : null}
            {sharer ? <TasteTwin sharer={sharer} /> : null}
            {isSharing ? null : (
              <View style={[styles.card, { backgroundColor: colours.card }]}>
                <Text accessibilityRole="header" weight={600} size={17}>
                  {invited === "waiting"
                    ? "Invited, not answered yet"
                    : invited === "ended"
                      ? "Your invite has ended"
                      : sharer
                        ? "Share a table too?"
                        : `Does ${name} use TasteDiary?`}
                </Text>
                <Text colour={colours.muted} size={15} style={{ lineHeight: 22 }}>
                  {invited === "waiting"
                    ? `If ${name} says yes, you both see the visits you tag each other in, and each other’s average scores and top three places. Until then, nothing is shared.`
                    : invited === "ended"
                      ? "Nothing was shared, and your visits stay as you wrote them."
                      : "When one of you tags the other in a visit, you both see it. You also see each other’s average score for every place, and top three places. You both agree first, and only once."}
                </Text>
                <Button
                  label={invited ? `Invite ${name} again` : "Add to your table"}
                  accessibilityLabel={
                    invited ? `Invite ${name} again` : `Add ${name} to your table`
                  }
                  onPress={() =>
                    isSignedIn
                      ? setIsAsking(true)
                      : router.push({ pathname: "/sign-in", params: { then: "back" } })
                  }
                  style={{ borderRadius: 18, marginTop: 6 }}
                />
              </View>
            )}
            {sharer?.meals && !sharesMeals(sharer) ? (
              <MealsToo id={sharer.id} name={name} meals={sharer.meals} />
            ) : null}
            {sharer && sharesMeals(sharer) ? (
              <Earlier sharer={sharer} name={name} entries={together} />
            ) : null}
            {sharer ? (
              <View style={{ marginHorizontal: 20, marginTop: 12 }}>
                <TopThree personId={sharer.id} />
              </View>
            ) : null}
            {sharer?.isLinked ? <Linked sharer={sharer} name={name} /> : null}
            {sharer ? <Names sharer={sharer} name={name} /> : null}
            {same ? (
              <View style={{ marginHorizontal: 20, marginTop: 12 }}>
                <SameMeal {...same} />
              </View>
            ) : null}
            {rows.length > 0 ? (
              <Text accessibilityRole="header" weight={600} size={20} style={styles.title}>
                {sharer && sharesMeals(sharer) ? "Visits together" : `Your visits with ${name}`}
              </Text>
            ) : null}
          </>
        }
        ListEmptyComponent={
          <Text colour={colours.muted} style={{ margin: 20, lineHeight: 24 }}>
            {`No visits with ${name} in your diary.`}
          </Text>
        }
        ListFooterComponent={sharer ? <Shared sharer={sharer} name={name} /> : undefined}
      />
      <View style={{ position: "absolute", left: 16, top: insets.top + 4 }}>
        <PictureButton label="Back" onPress={goBack}>
          <ChevronLeft size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
      {sharer ? <More sharer={sharer} name={name} onLeft={goBack} /> : null}
      {viewer}
      {isAsking && !isSharing ? (
        <ShareMealsSheet name={name} onClose={() => setIsAsking(false)} />
      ) : null}
    </View>
  );
}

/** For someone you share only scores with, until you both said yes to meals. */
function MealsToo({
  id,
  name,
  meals,
}: {
  id: string;
  name: string;
  meals: NonNullable<Sharer["meals"]>;
}) {
  const { colours } = useTheme();
  const router = useRouter();
  if (meals.mine)
    return (
      <Text colour={colours.muted} style={styles.waiting}>
        {`You said yes to sharing a table. ${name} hasn’t yet.`}
      </Text>
    );
  return (
    <View style={[styles.card, { backgroundColor: colours.card }]}>
      <Text accessibilityRole="header" weight={600} size={17}>
        {meals.theirs ? `${name} wants to share a table with you` : "Share a table too?"}
      </Text>
      <Text colour={colours.muted} size={15} style={{ lineHeight: 22 }}>
        You’ll both see visits you tag each other in, and each other’s top three places.
      </Text>
      <Button
        label={meals.theirs ? "See what you’d share" : "Add to your table"}
        accessibilityLabel={meals.theirs ? undefined : `Add ${name} to your table`}
        onPress={() => router.push({ pathname: "/together", params: { from: id } })}
        style={{ borderRadius: 18, marginTop: 6 }}
      />
    </View>
  );
}

/** Asks about the visits with them that they don't see yet. */
function Earlier({ sharer, name, entries }: { sharer: Sharer; name: string; entries: Entry[] }) {
  const { colours } = useTheme();
  const [isPicking, setIsPicking] = useState(false);
  const earlier = entries.filter(({ visit }) => !isSharedWith(visit, sharer));
  if (earlier.length === 0) return null;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => setIsPicking(true)}
        style={({ pressed }) => [styles.names, { opacity: pressed ? 0.8 : 1 }]}
      >
        <Text weight={600} colour={colours.accent} style={{ flex: 1, lineHeight: 24 }}>
          {`Share ${countOf(earlier.length, "earlier visit")} with ${name}?`}
        </Text>
        <ChevronRight size={20} color={colours.accent} />
      </Pressable>
      {isPicking ? (
        <EarlierSheet
          sharer={sharer}
          name={name}
          entries={earlier}
          onClose={() => setIsPicking(false)}
        />
      ) : null}
    </>
  );
}

/** Whose account you said this name is. Undoing it leaves every visit as it was written. */
function Linked({ sharer, name }: { sharer: Sharer; name: string }) {
  const { colours } = useTheme();
  const confirm = useConfirm();
  const who = sharer.code ? `${sharer.name} (${sharer.code})` : sharer.name;
  return (
    <View style={[styles.linked, { borderColor: colours.card }]}>
      <Text colour={colours.muted} size={15} style={{ lineHeight: 22 }}>
        {`You said that ${name} is ${who}. Only you see that.`}
      </Text>
      <TextButton
        label="Not the same person"
        onPress={() =>
          confirm(
            `Is ${name} somebody else?`,
            `${name} is only a name in your diary again. Your visits stay as you wrote them, and nobody is told.`,
            "Not the same person",
            () => linkNames(sharer.id, []),
          )
        }
      />
    </View>
  );
}

/** What you call them in your diary, near the top because it decides which visits are below. */
function Names({ sharer, name }: { sharer: Sharer; name: string }) {
  const { colours } = useTheme();
  const [isNaming, setIsNaming] = useState(false);
  const others = sharer.names.slice(1);
  const words =
    sharer.names.length === 0
      ? `Which names in your diary are ${name}?`
      : others.length > 0
        ? `Also in your diary as ${listed(others)}`
        : `Do you write ${name} in other ways?`;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        onPress={() => setIsNaming(true)}
        style={({ pressed }) => [styles.names, { opacity: pressed ? 0.8 : 1 }]}
      >
        <Text colour={colours.muted} style={{ flex: 1, lineHeight: 24 }}>
          {words}
        </Text>
        <ChevronRight size={20} color={colours.muted} />
      </Pressable>
      {isNaming ? <NamesSheet sharer={sharer} onClose={() => setIsNaming(false)} /> : null}
    </>
  );
}

function useStop(sharer: Sharer, name: string) {
  const what = sharesMeals(sharer) ? "a table" : "scores";
  const confirm = useConfirm();
  const { busy, problem, run } = useWork();
  const ends =
    what === "a table"
      ? "visits and scores any more, except in lists you share and what each of you added to someone else’s visit"
      : "scores any more";
  const ask = () =>
    confirm(
      `Stop sharing ${what} with ${name}?`,
      `You won’t see each other’s ${ends}. Your own visits stay as they are.`,
      "Stop sharing",
      () => run(async () => void (await stopSharing(sharer.id))),
    );
  return { busy, problem, ask };
}

/** What comes after the visits once you both agreed. */
function Shared({ sharer, name }: { sharer: Sharer; name: string }) {
  const { busy, problem, ask } = useStop(sharer, name);
  const lists = useLists().lists.filter(({ people }) =>
    people.some((one) => one.id === sharer.id && one.joined),
  );
  return (
    <View style={styles.shared}>
      {lists.length > 0 ? (
        <View style={{ gap: 18 }}>
          <Text accessibilityRole="header" weight={600} size={20}>
            Lists you share
          </Text>
          {lists.map((list) => (
            <ListRow key={list.id} list={list} isTogether />
          ))}
        </View>
      ) : null}
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      {sharer.isLinked ? null : (
        <Button
          label="Stop sharing"
          tone="card"
          disabled={busy}
          onPress={ask}
          style={{ borderRadius: 18 }}
        />
      )}
    </View>
  );
}

function More({ sharer, name, onLeft }: { sharer: Sharer; name: string; onLeft: () => void }) {
  const insets = useSafeAreaInsets();
  const { colours } = useTheme();
  const stop = useStop(sharer, name);
  const {
    button,
    sheet,
    problem: notBlocked,
  } = useReportOrBlock(
    sharer.id,
    name,
    onLeft,
    sharer.isLinked ? [] : [{ text: "Stop sharing", onPress: stop.ask }],
  );
  const problem = notBlocked ?? stop.problem;
  return (
    <>
      <View style={{ position: "absolute", right: 16, top: insets.top + 4 }}>{button}</View>
      {sheet}
      {problem ? (
        <View
          style={[styles.problem, { backgroundColor: colours.card, bottom: insets.bottom + 16 }]}
        >
          <Text accessibilityRole="alert" weight={600}>
            {problem}
          </Text>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  card: { margin: 20, marginBottom: 0, borderRadius: 22, padding: 18, gap: 6 },
  linked: { marginHorizontal: 20, marginTop: 20, borderTopWidth: 1, paddingTop: 14 },
  waiting: { marginHorizontal: 20, marginTop: 20, lineHeight: 24 },
  title: { marginHorizontal: 20, marginTop: 20, marginBottom: 8 },
  shared: { paddingHorizontal: 20, paddingTop: 24, gap: 18 },
  names: {
    marginHorizontal: 20,
    marginTop: 12,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  problem: { position: "absolute", left: 16, right: 16, borderRadius: 18, padding: 16 },
});
