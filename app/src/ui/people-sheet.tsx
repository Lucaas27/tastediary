import { Plus, X } from "lucide-react-native";
import { type ReactNode, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useProfile } from "../account";
import { searchPeople } from "../diary-search";
import { takeBackInvites, useInvited } from "../invited";
import { linkNames } from "../linked";
import { facePhoto } from "../lists";
import { eachName, sameName } from "../names";
import {
  hasAnyOf,
  type Known,
  namesOf,
  oftenWith,
  sharerCalled,
  togetherWords,
  useEveryone,
  useNamed,
} from "../people";
import { setNames, sharesMeals, useSharing } from "../sharing";
import { similarNames } from "../similar-names";
import { type AccountHere, isFoundBy, nameFor, useAccounts } from "../table-people";
import { useTheme } from "../theme";
import { Button } from "./button";
import { CheckTag, spokenCheck } from "./check-tag";
import { useConfirm } from "./confirm";
import { Face } from "./face";
import { IsThis } from "./is-this";
import { NameFace, PersonFace } from "./person-face";
import { ShareMealsSheet } from "./share-meals";
import { Sheet } from "./sheet";
import { Text } from "./text";
import { useWork } from "./work";

/** How many people typing finds. */
const mostFound = 6;

/**
 * Say who else was there. Names come from earlier visits, from people in your lists and at your table, or are
 * typed. Never from Contacts.
 */
export function PeopleSheet({
  people,
  title = "Who was there?",
  who = "Only you can see these names.",
  toCheck = [],
  onPeople,
  onInvited,
  onClose,
}: {
  people: string[];
  title?: string;
  /** Says who will see what, when anyone will. */
  who?: string;
  /** Names that were only heard. */
  toCheck?: string[];
  onPeople: (people: string[]) => void;
  /** Someone on the visit was asked to your table. Without it, nobody can be. */
  onInvited?: (name: string, id: string) => void;
  onClose: () => void;
}) {
  const known = useEveryone();
  const [text, setText] = useState("");
  /** An account that may be someone in the diary, with the names it could be, the closest first. */
  const [asking, setAsking] = useState<{ here: AccountHere; alike: Known[] }>();
  const { colours, isDark } = useTheme();
  const { busy, problem, run } = useWork();
  const isSignedIn = useProfile() !== undefined;
  const [inviting, setInviting] = useState<string>();
  const accounts = useAccounts();
  const named = useNamed();
  const picked = useRef<ScrollViewInstance>(null);
  const has = (names: string[], name: string) => names.some((other) => sameName(other, name));

  const typed = text.trim();
  const left = known.filter((person) => !hasAnyOf(people, person));
  // The very name comes first, or "Al" could be lost behind six people such as Alex.
  const found = [
    ...left.filter((person) => has(namesOf(person), typed)),
    ...searchPeople(typed, left, mostFound).filter((person) => !has(namesOf(person), typed)),
  ].slice(0, mostFound);
  const aboutOf = (id?: string) => accounts.find(({ account }) => account.id === id);
  // Those with visits are above, with what they are called in the diary.
  const others = accounts.filter(
    ({ account, names }) =>
      !known.some(({ sharer }) => sharer?.id === account.id) &&
      !names.some((name) => has(people, name)),
  );
  const byName = similarNames(
    typed,
    others.map((here) => ({ name: here.account.name, visits: 0, here })),
  ).map(({ here }) => here);
  const foundAccounts = typed
    ? others
        .filter(
          (here) =>
            byName.includes(here) || isFoundBy(typed, { ...here.account, otherNames: here.names }),
        )
        .slice(0, mostFound)
    : [];
  const isNew =
    typed !== "" &&
    !has(people, typed) &&
    !sharerCalled(typed, named) &&
    !known.some((person) => has(namesOf(person), typed));
  const often = oftenWith(known, people);

  /** As the diary already writes it, if it does. */
  const add = (given: string) => {
    const name = given.trim();
    setText("");
    if (!name || has(people, name)) return;
    const added = known.flatMap(namesOf).find((one) => sameName(one, name)) ?? name;
    onPeople([...people, added]);
    // What was tapped goes away, so nothing else tells a screen reader.
    AccessibilityInfo.announceForAccessibility(`Added ${added}`);
  };
  /** Says what this account is called in the diary, which works at once, and puts it on the visit. */
  const addAccount = ({ account, isSharer, names }: AccountHere, name: string) =>
    run(async () => {
      const all = eachName([...names, name]);
      // The server holds the names of someone who shares with you, because a tag goes by them.
      if (isSharer) await setNames(account.id, all);
      else linkNames(account.id, all);
      setAsking(undefined);
      add(name);
    });
  const ownName = ({ account }: AccountHere) =>
    nameFor(
      account,
      (name) =>
        [...known.flatMap(namesOf), ...people].some((one) => sameName(one, name)) ||
        sharerCalled(name, named) !== undefined,
    );
  const pickAccount = (here: AccountHere) => {
    const [name] = here.names;
    if (name) return add(name);
    const alike = similarNames(
      here.account.name,
      known.filter(({ sharer }) => !sharer),
    );
    if (alike.length > 0) setAsking({ here, alike });
    else addAccount(here, ownName(here));
  };
  const finish = () => {
    add(text);
    onClose();
  };

  const [closest] = asking?.alike ?? [];
  return (
    <Sheet
      title={title}
      onClose={finish}
      footer={<Button label="Done" onPress={finish} style={{ borderRadius: 18 }} />}
    >
      <ScrollView
        ref={picked}
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
        // The field stays in sight below a long row of names.
        onContentSizeChange={() => picked.current?.scrollToEnd({ animated: false })}
        style={[styles.card, { backgroundColor: colours.card }]}
        contentContainerStyle={styles.picked}
      >
        {people.map((name) => {
          const isHeard = has(toCheck, name);
          return (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${name}${isHeard ? `, ${spokenCheck}` : ""}`}
              onPress={() => onPeople(people.filter((other) => !sameName(other, name)))}
              style={({ pressed }) => [
                styles.chip,
                { backgroundColor: colours.float, opacity: pressed ? 0.8 : 1 },
              ]}
            >
              <NameFace name={name} size={32} />
              <Text weight={600} size={16} numberOfLines={1} style={{ flexShrink: 1 }}>
                {name}
              </Text>
              {isHeard ? <CheckTag /> : null}
              <X size={16} color={colours.muted} />
            </Pressable>
          );
        })}
        <TextInput
          accessibilityLabel="Find or add a name"
          placeholder="Find or add a name"
          placeholderTextColor={colours.muted}
          selectionColor={colours.accent}
          keyboardAppearance={isDark ? "dark" : "light"}
          maxFontSizeMultiplier={2}
          value={text}
          onChangeText={setText}
          // Quick typing can reach here before the last letter reaches `text`.
          onSubmitEditing={({ nativeEvent }) => add(nativeEvent.text)}
          submitBehavior="submit"
          returnKeyType="done"
          autoCapitalize="words"
          autoCorrect={false}
          maxLength={50}
          style={[styles.input, { color: colours.ink }]}
        />
      </ScrollView>
      {onInvited && isSignedIn && !typed
        ? people.map((name) => (
            <WhoSees key={name} name={name} onInvite={() => setInviting(name)} />
          ))
        : null}
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      {typed ? (
        <View>
          {found.map((person) => {
            const { name, visits } = person;
            const here = aboutOf(person.sharer?.id);
            return (
              <FoundPerson
                key={name}
                name={name}
                code={here?.account.code}
                about={[togetherWords(visits), here?.about].filter(Boolean).join(". ")}
                face={<PersonFace person={person} size={42} />}
                onPress={() => add(name)}
              />
            );
          })}
          {foundAccounts.map((here) => {
            const { account, about, names } = here;
            const name = names[0] ?? account.name;
            return (
              <FoundPerson
                key={account.id}
                name={name}
                code={account.code}
                about={about}
                face={<Face name={name} photo={facePhoto(account)} size={42} />}
                disabled={busy}
                onPress={() => pickAccount(here)}
              />
            );
          })}
          {isNew ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => add(typed)}
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
            >
              <View style={[styles.plus, { backgroundColor: colours.saucer }]}>
                <Plus size={20} color={colours.ink} />
              </View>
              <Text weight={600} size={17} style={{ flex: 1 }}>
                {`Add “${typed}”`}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : often.length > 0 ? (
        <View style={{ gap: 10 }}>
          <Text accessibilityRole="header" weight={600} size={17}>
            Often with you
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 6 }}
          >
            {often.map((person) => {
              const { name } = person;
              return (
                <Pressable
                  key={name}
                  accessibilityRole="button"
                  accessibilityLabel={name}
                  onPress={() => add(name)}
                  style={({ pressed }) => [styles.face, { opacity: pressed ? 0.8 : 1 }]}
                >
                  <PersonFace person={person} size={54} />
                  <Text size={14} numberOfLines={1} maxFontSizeMultiplier={1.4}>
                    {name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
      <Text size={14} colour={colours.muted}>
        {who}
      </Text>
      {inviting ? (
        <ShareMealsSheet
          name={inviting}
          onInvited={(id) => onInvited?.(inviting, id)}
          onClose={() => setInviting(undefined)}
        />
      ) : null}
      {asking && closest ? (
        <IsThis
          person={closest}
          here={asking.here}
          busy={busy}
          problem={problem}
          onYes={() => addAccount(asking.here, closest.name)}
          onNo={() => {
            const rest = asking.alike.slice(1);
            if (rest.length > 0) setAsking({ ...asking, alike: rest });
            else addAccount(asking.here, ownName(asking.here));
          }}
          onClose={() => setAsking(undefined)}
        />
      ) : null}
    </Sheet>
  );
}

/** Someone on the visit who doesn't see it, with the way to ask them. Nothing for those at your table. */
function WhoSees({ name, onInvite }: { name: string; onInvite: () => void }) {
  const { colours } = useTheme();
  const isBigText = useWindowDimensions().fontScale > 1.5;
  const { people: sharers, asked } = useSharing();
  const sharer = sharerCalled(name, useNamed());
  const state = useInvited()(name);
  const { busy, problem, run } = useWork();
  const confirm = useConfirm();
  if (sharer && sharesMeals(sharer)) return null;
  const isWaiting =
    state === "waiting" ||
    asked.some(({ id }) => id === sharer?.id) ||
    sharers.some(({ id, meals }) => id === sharer?.id && meals?.mine === true);
  const takeBack = () =>
    confirm(
      "Take back invites and requests?",
      "This takes back every one that nobody has answered yet, also to other people. You can send new ones.",
      "Take back",
      () => run(takeBackInvites),
    );
  // A yes to someone you share scores with stays until the sharing stops.
  const canTakeBack = isWaiting && !sharers.some(({ id }) => id === sharer?.id);
  return (
    <View style={[styles.sees, isBigText && { flexDirection: "column", alignItems: "flex-start" }]}>
      <View style={[styles.who, isBigText ? { alignSelf: "stretch" } : { flex: 1 }]}>
        <NameFace name={name} size={42} />
        <View style={{ flex: 1, gap: 1 }}>
          <Text weight={600} size={17}>
            {name}
          </Text>
          <Text size={14} colour={colours.muted}>
            {isWaiting ? "Invited, not answered yet" : "Can’t see this visit"}
          </Text>
          {problem ? (
            <Text accessibilityRole="alert" weight={600} size={14}>
              {problem}
            </Text>
          ) : null}
        </View>
      </View>
      {isWaiting && !canTakeBack ? null : (
        <Button
          label={isWaiting ? "Take back" : "Invite"}
          accessibilityLabel={isWaiting ? `Take back the invite to ${name}` : `Invite ${name}`}
          tone={isWaiting ? "card" : "soft"}
          height={44}
          disabled={busy}
          onPress={isWaiting ? takeBack : onInvite}
        />
      )}
    </View>
  );
}

/** Someone that typing found, with how you know them. The code tells two people with one name apart. */
function FoundPerson({
  name,
  code,
  about,
  face,
  disabled,
  onPress,
}: {
  name: string;
  code?: string | null;
  about: string;
  face: ReactNode;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { colours } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, code && `account code ${code}`, about].filter(Boolean).join(", ")}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.8 : 1 }]}
    >
      {face}
      <View style={{ flex: 1, gap: 1 }}>
        <View style={styles.name}>
          <Text weight={600} size={17}>
            {name}
          </Text>
          {code ? (
            <Text size={13} colour={colours.muted}>
              {code}
            </Text>
          ) : null}
        </View>
        <Text size={14} colour={colours.muted}>
          {about}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sees: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12 },
  who: { flexDirection: "row", alignItems: "center", gap: 14 },
  name: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 8 },
  // About three lines of names, and then it scrolls.
  card: { borderRadius: 20, maxHeight: 176, flexGrow: 0 },
  picked: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, padding: 10 },
  chip: {
    minHeight: 44,
    maxWidth: "100%",
    borderRadius: 22,
    paddingLeft: 6,
    paddingRight: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  input: {
    minHeight: 44,
    minWidth: 180,
    flexGrow: 1,
    paddingHorizontal: 8,
    fontFamily: "Onest_400Regular",
    fontSize: 17,
  },
  row: { minHeight: 60, paddingVertical: 6, flexDirection: "row", alignItems: "center", gap: 14 },
  plus: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  face: { width: 72, minHeight: 80, alignItems: "center", gap: 6 },
});
