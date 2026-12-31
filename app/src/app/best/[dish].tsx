import { useLocalSearchParams, useRouter } from "expo-router";
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Plus,
  Share as ShareIcon,
  UsersRound,
} from "lucide-react-native";
import { type ReactNode, useMemo, useState } from "react";
import { Pressable, ScrollView, Share, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useProfile } from "../../account";
import {
  bestOrder,
  dishesOf,
  moveBest,
  placedWords,
  startBest,
  startedIn,
  stopBest,
  type Tried,
} from "../../best-dishes";
import {
  endBestWith,
  findBestWith,
  highestFor,
  notNow,
  type Together,
  together,
  useWaiting,
} from "../../best-with";
import { type DishGroup, groupName, groupNames } from "../../dish-groups";
import { useShownBestWith } from "../../hidden-scores";
import {
  addressToTellApart,
  countOf,
  dateName,
  type Entry,
  type Kind,
  listed,
  type PlaceInfo,
  samePlace,
  saveWant,
  useEntries,
  usePlaces,
  useWants,
} from "../../places";
import { useTableName } from "../../table-people";
import { onPicture, useTheme } from "../../theme";
import { useArrivals, withOtherIds } from "../../uk-places";
import { type Next, useTryNext, whyNext } from "../../try-next";
import { BestIcon } from "../../ui/best-icon";
import { BestAsk, BestPeople } from "../../ui/best-people";
import { Button } from "../../ui/button";
import { Choices } from "../../ui/choices";
import { useConfirm } from "../../ui/confirm";
import { useChoices } from "../../ui/dots";
import { KindMark } from "../../ui/kind-mark";
import { KindPicture } from "../../ui/kind-picture";
import { MovableRows } from "../../ui/movable-rows";
import { Photo } from "../../ui/photo";
import { actionsHeight } from "../../ui/place-actions";
import {
  Fade,
  PictureButton,
  PictureTitle,
  RimWithSeat,
  SideFact,
  StatusBarOverPicture,
  usePastPicture,
} from "../../ui/rim";
import { useFew } from "../../ui/show-more";
import { Text } from "../../ui/text";
import { useWork } from "../../ui/work";

/** How many places each part starts with. */
const mostRows = 3;

/** "Your best ramen": every place where you had one, the best first. */
export default function BestDishScreen() {
  const { dish = "" } = useLocalSearchParams<{ dish: DishGroup }>();
  const entries = useEntries();
  return <BestDish key={dish} group={dish} entries={entries} />;
}

function BestDish({ group, entries }: { group: DishGroup; entries: Entry[] }) {
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const height = insets.top + 210;
  const { isPast, onScroll } = usePastPicture(height);
  const choose = useChoices();
  const confirm = useConfirm();
  const work = useWork();
  const nameOf = useTableName();
  const me = useProfile()?.id ?? "me";
  const [isHeld, setIsHeld] = useState(false);
  const [isJustMe, setIsJustMe] = useState(false);
  const [isChoosing, setIsChoosing] = useState(false);

  const { name, names } = useMemo(() => {
    const dishes = dishesOf(entries);
    return { name: groupName(group, dishes), names: groupNames(group, dishes) };
  }, [entries, group]);
  const order = useMemo(() => bestOrder(entries, group), [entries, group]);
  const isStarted = useMemo(() => startedIn(entries).includes(group), [entries, group]);
  const shown = useShownBestWith();
  const chosen = shown.mine.filter((one) => one.dish === group).map(({ person }) => person);
  const theirs = shown.theirs.filter((one) => one.dish === group);
  const waiting = useWaiting(theirs);
  const joined = theirs.filter(({ places }) => places !== undefined);
  const isTogether = joined.length > 0;
  const all = together(me, order, joined);
  const isAll = isTogether && !isJustMe;
  const next = useTryNext(group, order);
  const [best] = order;

  const stop = () =>
    confirm(
      `Stop finding your best ${name}?`,
      `Your order goes, and we won’t ask about ${names} again. Your visits stay.`,
      "Stop",
      () =>
        work.run(async () => {
          // First, because without signal the others would go on seeing it.
          await endBestWith(group);
          stopBest(group);
          leave();
        }),
    );
  const leave = () => (router.canGoBack() ? router.back() : router.replace("/taste"));
  const share = () =>
    void Share.share({
      message: [
        `My best ${name}`,
        ...order.map(({ place }, index) => `${index + 1}. ${place.name}`),
      ].join("\n"),
    }).catch(() => undefined);
  const joinThem = () =>
    work.run(async () => {
      await findBestWith(group, [...new Set([...chosen, ...waiting.map(({ person }) => person)])]);
      startBest(group);
    });

  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={isPast} />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        onScroll={onScroll}
        scrollEventThrottle={32}
        // A row that is held moves, and the page stays.
        scrollEnabled={!isHeld}
        contentContainerStyle={{ paddingBottom: actionsHeight + insets.bottom }}
      >
        <RimWithSeat
          height={height}
          picture={
            best?.photo ? (
              <Photo name={best.photo} kind={best.place.kind} style={{ flex: 1 }} />
            ) : (
              <KindPicture
                kind={group === "coffee" ? "Coffee" : (best?.place.kind ?? "Restaurant")}
                top={insets.top - 42}
                scale={1.1}
              />
            )
          }
          shaded={best?.photo !== undefined}
          seat={
            <View style={[styles.seat, { backgroundColor: colours.accent }]}>
              <BestIcon group={group} size={36} color={colours.onAccent} />
            </View>
          }
          left={
            isTogether ? (
              <SideFact
                label="With"
                value={joined.map(({ person }) => nameOf(person)).join(", ")}
              />
            ) : (
              <SideFact label="Tried" value={countOf(order.length, "place")} />
            )
          }
          right={
            isTogether ? (
              <SideFact end label="Tried" value={countOf(all.length, "place")} />
            ) : (
              <SideFact end label="To try" value={countOf(next.length, "place")} />
            )
          }
        >
          <PictureTitle title={`${isTogether ? "Our" : "Your"} best ${name}`} />
        </RimWithSeat>

        <View style={styles.body}>
          {work.problem ? (
            <Text accessibilityRole="alert" weight={600}>
              {work.problem}
            </Text>
          ) : null}
          {waiting.length > 0 ? (
            <BestAsk
              names={listed(waiting.map(({ person }) => nameOf(person)))}
              dish={name}
              busy={work.busy}
              onYes={joinThem}
              onNo={() => waiting.forEach(notNow)}
            />
          ) : null}
          {isTogether ? (
            <Choices
              choices={[
                { key: "all", label: "All of us" },
                { key: "me", label: "Just me" },
              ]}
              chosen={isAll ? "all" : "me"}
              onChoose={(key) => setIsJustMe(key === "me")}
              style={{ marginHorizontal: -20 }}
            />
          ) : null}
          {isAll ? (
            <AllOfUs all={all} me={me} nameOf={nameOf} />
          ) : order.length > 0 ? (
            <Yours group={group} order={order} isStarted={isStarted} onHeld={setIsHeld} />
          ) : (
            <Text colour={colours.muted} style={{ lineHeight: 23 }}>
              {`Nowhere yet. Log a visit with ${names}, and it goes here.`}
            </Text>
          )}
          {isStarted ? null : (
            <Button
              label={`Find my best ${name}`}
              onPress={() => startBest(group)}
              style={{ borderRadius: 18 }}
            />
          )}
          {isAll ? (
            <NotTried all={all.filter(({ mine }) => !mine)} me={me} nameOf={nameOf} />
          ) : (
            <TryNext next={next} name={name} />
          )}
          {isStarted ? (
            <Friends
              joined={joined.map(({ person }) => nameOf(person))}
              waitingFor={chosen
                .filter((id) => !joined.some(({ person }) => person === id))
                .map(nameOf)}
              onPress={() => setIsChoosing(true)}
            />
          ) : null}
        </View>
      </ScrollView>

      <View style={[styles.actions, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <Fade />
        <Button
          label="Log a visit"
          icon={Plus}
          style={{ flex: 1, borderRadius: 18 }}
          onPress={() => router.push("/log")}
        />
        {order.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Share your order"
            onPress={share}
            style={({ pressed }) => [
              styles.share,
              { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
            ]}
          >
            <ShareIcon size={22} color={colours.ink} />
          </Pressable>
        ) : null}
      </View>
      <View style={[styles.top, { top: insets.top + 4 }]} pointerEvents="box-none">
        <PictureButton label="Back" onPress={leave}>
          <ChevronLeft size={22} color={onPicture.ink} />
        </PictureButton>
        {isStarted ? (
          <PictureButton
            label="More"
            onPress={() =>
              choose([
                { text: `Stop finding your best ${name}`, isDestructive: true, onPress: stop },
              ])
            }
          >
            <Ellipsis size={22} color={onPicture.ink} />
          </PictureButton>
        ) : null}
      </View>
      {isChoosing ? (
        <BestPeople group={group} chosen={chosen} onClose={() => setIsChoosing(false)} />
      ) : null}
    </View>
  );
}

/** Your own order. Hold a row to move it. */
function Yours({
  group,
  order,
  isStarted,
  onHeld,
}: {
  group: DishGroup;
  order: Tried[];
  isStarted: boolean;
  onHeld: (isHeld: boolean) => void;
}) {
  const { colours } = useTheme();
  const router = useRouter();
  const { shown, more } = useFew(order, mostRows, "places");
  return (
    <View>
      {isStarted && order.length > 1 ? (
        <Text size={15} colour={colours.muted} style={{ marginBottom: 6 }}>
          Hold one to move it
        </Text>
      ) : null}
      <MovableRows
        canMove={isStarted}
        onHeld={onHeld}
        onMove={(id, to) => moveBest(group, id, to)}
        rows={shown.map(({ place, visit, dish, photo }, index) => {
          const about = [
            `${dish}, ${dateName(visit.visitedOn, "short")}`,
            addressToTellApart(place),
          ]
            .filter(Boolean)
            .join(", ");
          return {
            key: place.id,
            label: `${index + 1}. ${place.name}, ${about}`,
            onPress: () => router.push({ pathname: "/place/[id]", params: { id: place.id } }),
            inside: (
              <Ranked
                index={index}
                name={place.name}
                about={about}
                kind={place.kind}
                photo={photo}
              />
            ),
          };
        })}
      />
      {more}
    </View>
  );
}

type NameOf = (id: string) => string;
/** "Best for you and Tom". */
function highestWords(one: Together, me: string, nameOf: NameOf) {
  const { index, people } = highestFor(one);
  return `${placedWords(index)} for ${listed(people.map((id) => (id === me ? "you" : nameOf(id))))}`;
}

/** Everyone's orders as one. */
function AllOfUs({ all, me, nameOf }: { all: Together[]; me: string; nameOf: NameOf }) {
  const router = useRouter();
  const { shown, more } = useFew(all, mostRows, "places");
  return (
    <View>
      {shown.map((one, index) => {
        const about = highestWords(one, me, nameOf);
        const { place, mine } = one;
        const inside = (
          <Ranked
            index={index}
            name={place.name}
            about={about}
            kind={place.kind}
            photo={mine?.photo}
          />
        );
        const label = `${index + 1}. ${place.name}, ${about}`;
        return mine ? (
          <Pressable
            key={mine.place.id}
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={() => router.push({ pathname: "/place/[id]", params: { id: mine.place.id } })}
            style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
          >
            {inside}
          </Pressable>
        ) : (
          <View
            key={place.overtureId ?? place.name}
            accessible
            accessibilityLabel={label}
            style={styles.row}
          >
            {inside}
          </View>
        );
      })}
      {more}
    </View>
  );
}

function Ranked({
  index,
  name,
  about,
  kind,
  photo,
}: {
  index: number;
  name: string;
  about: string;
  kind: Kind;
  photo?: string;
}) {
  const { colours } = useTheme();
  return (
    <>
      <Text weight={600} size={17} colour={colours.muted} style={styles.rank}>
        {index + 1}
      </Text>
      {photo ? (
        <Photo name={photo} kind={kind} style={styles.picture} />
      ) : (
        <KindMark kind={kind} size={48} />
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600} size={17}>
          {name}
        </Text>
        <Text size={15} colour={colours.muted}>
          {about}
        </Text>
      </View>
      {index === 0 ? (
        <View style={[styles.badge, { backgroundColor: colours.highlight }]}>
          <Text weight={600} size={14} colour={colours.onHighlight} maxFontSizeMultiplier={1.4}>
            Best
          </Text>
        </View>
      ) : null}
    </>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 4 }}>
      <Text accessibilityRole="header" weight={600} size={20}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function TryNext({ next, name }: { next: Next[]; name: string }) {
  const { shown, more } = useFew(next, mostRows, "places");
  if (next.length === 0) return null;
  return (
    <Part title="Try next">
      {shown.map((one) => (
        <ToTry
          key={one.id ?? one.place.overtureId ?? one.place.name}
          place={one.place}
          about={whyNext(one, name)}
        />
      ))}
      {more}
    </Part>
  );
}

function NotTried({ all, me, nameOf }: { all: Together[]; me: string; nameOf: NameOf }) {
  const { shown, more } = useFew(all, mostRows, "places");
  if (all.length === 0) return null;
  return (
    <Part title="You haven’t tried">
      {shown.map((one) => (
        <ToTry
          key={one.place.overtureId ?? one.place.name}
          place={one.place}
          about={highestWords(one, me, nameOf)}
        />
      ))}
      {more}
    </Part>
  );
}

/** Somewhere to have it, with a bookmark that puts it on "Want to try". */
function ToTry({ place: theirs, about }: { place: PlaceInfo; about: string }) {
  useArrivals();
  const place = withOtherIds(theirs);
  const { colours } = useTheme();
  const router = useRouter();
  const { busy, problem, run } = useWork();
  const want = useWants().find((one) => samePlace(one, place));
  const been = usePlaces().find((one) => samePlace(one, place));
  const id = want?.id ?? been?.id;
  const words = (
    <>
      <KindMark kind={place.kind} size={48} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600} size={17}>
          {place.name}
        </Text>
        <Text size={15} colour={colours.muted}>
          {about}
        </Text>
        {problem ? (
          <Text accessibilityRole="alert" size={15}>
            {problem}
          </Text>
        ) : null}
      </View>
    </>
  );
  const label = `${place.name}, ${about}`;
  return (
    <View style={styles.row}>
      {id ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={() => router.push({ pathname: "/place/[id]", params: { id } })}
          style={({ pressed }) => [styles.words, { opacity: pressed ? 0.8 : 1 }]}
        >
          {words}
        </Pressable>
      ) : (
        <View accessible accessibilityLabel={label} style={styles.words}>
          {words}
        </View>
      )}
      {want ? (
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel="Want to try"
          style={styles.mark}
        >
          <Bookmark size={22} color={colours.highlight} fill={colours.highlight} />
        </View>
      ) : been ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Want to try ${place.name}`}
          disabled={busy}
          onPress={() => run(async () => void saveWant(place))}
          style={styles.mark}
        >
          <Bookmark size={22} color={colours.highlight} />
        </Pressable>
      )}
    </View>
  );
}

/** Who you find it with, and who hasn't answered. */
function Friends({
  joined,
  waitingFor,
  onPress,
}: {
  joined: string[];
  waitingFor: string[];
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.friends,
        { backgroundColor: colours.card, opacity: pressed ? 0.8 : 1 },
      ]}
    >
      <UsersRound size={22} color={colours.accent} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600} size={17}>
          {joined.length > 0 ? `With ${listed(joined)}` : "Do it with friends"}
        </Text>
        {waitingFor.length > 0 ? (
          <Text size={15} colour={colours.muted}>
            {`Waiting for ${listed(waitingFor)} to say yes`}
          </Text>
        ) : null}
      </View>
      <ChevronRight size={20} color={colours.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  seat: { width: 84, height: 84, borderRadius: 42, alignItems: "center", justifyContent: "center" },
  body: { gap: 26, paddingHorizontal: 20, paddingTop: 14 },
  row: { minHeight: 68, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 6 },
  words: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  rank: { minWidth: 16, textAlign: "center" },
  picture: { width: 48, height: 48, borderRadius: 14 },
  badge: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  mark: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  friends: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 18,
  },
  top: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  actions: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    gap: 10,
    paddingTop: 48,
    paddingHorizontal: 20,
  },
  share: {
    width: 56,
    minHeight: 56,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
});
