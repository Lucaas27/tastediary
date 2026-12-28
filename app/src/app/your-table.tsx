import { type Href, useRouter } from "expo-router";
import { ChevronLeft, ChevronRight, QrCode, UsersRound } from "lucide-react-native";
import { useMemo, useState } from "react";
import {
  AccessibilityInfo,
  Alert,
  Pressable,
  SectionList,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useProfile } from "../account";
import { useLeft } from "../left-table";
import { facePhoto } from "../lists";
import { useInvited } from "../invited";
import { pageOf, useEveryone } from "../people";
import { askToShare, nameOnPhone, useRequests } from "../sharing";
import { isFoundBy, isInCode, namesToAskWith, type TablePerson, useTable } from "../table-people";
import { useTheme } from "../theme";
import { noteShared, useAskToNotify } from "../ui/ask-to-notify";
import { Button, RoundButton } from "../ui/button";
import { Face } from "../ui/face";
import { useFreshLists } from "../ui/fresh-lists";
import { Initial } from "../ui/initial";
import { MyCodeSheet } from "../ui/my-code";
import { LeftCard } from "../ui/left-card";
import { ListNotice } from "../ui/list-notice";
import { Marked } from "../ui/marked";
import { MealsCard, RequestCard } from "../ui/request-card";
import { SearchBox } from "../ui/search-bar";
import { ShareMealsSheet } from "../ui/share-meals";
import { Text } from "../ui/text";
import { useWork } from "../ui/work";

/** Everyone you eat with, who is at your table, and who you could still ask. */
export default function YourTableScreen() {
  const { colours, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const isSignedIn = useProfile() !== undefined;
  const { asking, problem, refresh } = useFreshLists();
  const { requests, forMeals } = useRequests();
  const groups = useTable();
  const everyone = useEveryone();
  const { busy, problem: notAsked, run } = useWork();
  const [typed, setTyped] = useState("");
  // Whom the sheet with the ways to invite is about. Without a name, it's anyone.
  const [inviting, setInviting] = useState<{ name?: string; code?: string }>();
  const [isShowingCode, setIsShowingCode] = useState(false);
  const inviteState = useInvited();
  const left = useLeft();
  const isAlone = groups.atTable.length === 0;
  useAskToNotify(!isAlone);
  const isEmpty = isAlone && requests.length + forMeals.length === 0;

  const waiting = [
    ...requests.filter((one) => isFoundBy(typed, one)),
    ...forMeals.filter((one) =>
      isFoundBy(typed, { ...one, name: nameOnPhone(one), otherNames: [one.name, ...one.names] }),
    ),
  ];
  const sections = useMemo(
    () =>
      [
        { title: "At your table", data: groups.atTable },
        { title: "In a list with you", data: groups.inList },
        { title: isAlone ? "Often with you" : "Not yet", data: groups.notYet },
      ]
        .map(({ title, data }) => ({
          title,
          data: data.filter(({ name, otherNames, account }) =>
            isFoundBy(typed, { name, otherNames, code: account?.code }),
          ),
        }))
        .filter(({ data }) => data.length > 0),
    [groups, isAlone, typed],
  );

  const toSignIn = () => router.push({ pathname: "/sign-in", params: { then: "back" } });
  const add = (person: TablePerson) => {
    const { account } = person;
    if (!isSignedIn) return toSignIn();
    if (!account) return setInviting({ name: person.name });
    if (person.ask === "answer")
      return router.push({ pathname: "/together", params: { from: account.id } });
    Alert.alert(
      `Ask ${person.name} to your table?`,
      `Once ${person.name} says yes too, you’ll both see visits you tag each other in, and each other’s average scores and top three places.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Ask",
          onPress: () =>
            run(async () => {
              await askToShare(account.id, namesToAskWith(account, everyone));
              AccessibilityInfo.announceForAccessibility(`Asked ${person.name}`);
              noteShared();
            }),
        },
      ],
      { userInterfaceStyle: isDark ? "dark" : "light" },
    );
  };
  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/profile"));

  return (
    <View style={{ flex: 1, backgroundColor: colours.background, paddingTop: insets.top + 4 }}>
      <View style={styles.top}>
        <View style={styles.heading}>
          <RoundButton label="Back" icon={ChevronLeft} onPress={goBack} />
          <Text
            accessibilityRole="header"
            weight={600}
            size={28}
            maxFontSizeMultiplier={1.3}
            style={{ flex: 1 }}
          >
            Your table
          </Text>
          {isSignedIn ? (
            <RoundButton
              label="Your code, or scan someone’s"
              icon={QrCode}
              onPress={() => setIsShowingCode(true)}
            />
          ) : null}
        </View>
        {/* Stays in sight, however long the list is. */}
        <SearchBox
          label="Search by name or code"
          placeholder="Search by name or code"
          value={typed}
          onChange={setTyped}
        />
      </View>
      <SectionList
        style={{ flex: 1 }}
        sections={sections}
        keyExtractor={({ key }) => key}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={14}
        contentContainerStyle={styles.page}
        ListHeaderComponent={
          <View style={{ gap: 14 }}>
            {problem && isSignedIn ? (
              <View style={{ marginHorizontal: -20 }}>
                <ListNotice problem={problem} onRetry={refresh} />
              </View>
            ) : null}
            {notAsked ? (
              <Text accessibilityRole="alert" weight={600}>
                {notAsked}
              </Text>
            ) : null}
            {typed ? null : left.map((one) => <LeftCard key={one.id} {...one} />)}
            {waiting.map((one) =>
              "names" in one ? (
                <MealsCard key={one.id} from={one} />
              ) : (
                <RequestCard key={one.id} from={one} />
              ),
            )}
            {isEmpty && !asking && !typed ? <Nobody names={groups.notYet} /> : null}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <Text accessibilityRole="header" weight={600} size={20} style={styles.title}>
            {section.title}
          </Text>
        )}
        renderItem={({ item }) => (
          <PersonOnPage
            person={item}
            typed={typed}
            busy={busy}
            isInvited={!item.account && inviteState(item.name) === "waiting"}
            onAsk={() => add(item)}
          />
        )}
        ListFooterComponent={
          typed.trim() && sections.length + waiting.length === 0 ? (
            <Text accessibilityLiveRegion="polite" colour={colours.muted} style={styles.none}>
              {`Nobody here matches “${typed.trim()}”.`}
            </Text>
          ) : undefined
        }
      />
      <View style={[styles.foot, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <Button
          label="Add to your table"
          onPress={() => (isSignedIn ? setInviting({}) : toSignIn())}
          style={{ borderRadius: 18 }}
        />
      </View>
      {isShowingCode ? (
        <MyCodeSheet
          onCode={(code) => {
            setIsShowingCode(false);
            setInviting({ code });
          }}
          onClose={() => setIsShowingCode(false)}
        />
      ) : null}
      {inviting ? <ShareMealsSheet {...inviting} onClose={() => setInviting(undefined)} /> : null}
    </View>
  );
}

/** What a table is, for someone who has nobody at theirs. */
function Nobody({ names }: { names: TablePerson[] }) {
  const { colours } = useTheme();
  const faces = names.slice(0, 3);
  return (
    <View style={styles.nobody}>
      {faces.length > 0 ? (
        <View style={{ flexDirection: "row", gap: 10 }}>
          {faces.map(({ key, name }) => (
            <Initial key={key} name={name} size={52} />
          ))}
        </View>
      ) : (
        <UsersRound size={44} color={colours.muted} />
      )}
      <Text weight={600} size={22} style={{ textAlign: "center" }}>
        The people you eat and drink with
      </Text>
      <Text colour={colours.muted} style={{ textAlign: "center", lineHeight: 24 }}>
        You’ll both see visits you tag each other in, and each other’s average scores and top three
        places. You both agree first.
      </Text>
    </View>
  );
}

const pageFor = ({ name, account, sharer }: TablePerson): Href =>
  account && !sharer
    ? { pathname: "/person/[id]", params: { id: account.id } }
    : pageOf(name, account?.id);

const askLabels = { add: "Add", answer: "Add", invite: "Invite" };

/** Someone, with what you have together. A tap opens their page. */
function PersonOnPage({
  person,
  typed,
  busy,
  isInvited,
  onAsk,
}: {
  person: TablePerson;
  typed: string;
  busy: boolean;
  /** By their name in the diary. Who has an account is never said. */
  isInvited: boolean;
  onAsk: () => void;
}) {
  const { colours } = useTheme();
  const router = useRouter();
  // The name needs the whole width then, so the button goes under it.
  const isBigText = useWindowDimensions().fontScale > 1.5;
  const { name, account, about, ask } = person;
  const code = account?.code;
  return (
    <View style={[styles.row, isBigText && styles.tall]}>
      <Pressable
        testID="person"
        accessibilityRole="button"
        accessibilityLabel={[
          name,
          code && `account code ${code}`,
          about,
          isInvited && "invited, not answered yet",
        ]
          .filter(Boolean)
          .join(", ")}
        accessibilityHint="Opens their page"
        onPress={() => router.push(pageFor(person))}
        style={({ pressed }) => [
          styles.person,
          isBigText ? { alignSelf: "stretch" } : { flex: 1 },
          { opacity: pressed ? 0.8 : 1 },
        ]}
      >
        {account ? (
          <Face name={name} photo={facePhoto(account)} size={46} />
        ) : (
          <Initial name={name} size={46} />
        )}
        <View style={{ flex: 1, gap: 1 }}>
          {/* The code goes below the name when both don't fit on one line. */}
          <View style={styles.name}>
            <Text weight={600} size={17}>
              <Marked text={name} typed={typed} />
            </Text>
            {code ? (
              <Text size={13} colour={isInCode(typed, code) ? colours.accent : colours.muted}>
                {code}
              </Text>
            ) : null}
          </View>
          <Text size={14} colour={colours.muted}>
            {isInvited ? `${about}. Invited, not answered yet` : about}
          </Text>
        </View>
        {ask ? null : <ChevronRight size={20} color={colours.muted} />}
      </Pressable>
      {ask === "asked" ? (
        <Text weight={600} size={15} colour={colours.muted} style={isBigText && styles.under}>
          Asked
        </Text>
      ) : ask ? (
        <Button
          label={askLabels[ask]}
          accessibilityLabel={
            ask === "invite" ? `Invite ${name} to your table` : `Add ${name} to your table`
          }
          tone="soft"
          height={44}
          disabled={busy}
          onPress={onAsk}
          style={isBigText && styles.under}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: 16, gap: 12, paddingBottom: 10 },
  heading: { flexDirection: "row", alignItems: "center", gap: 12 },
  page: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: 24 },
  title: { paddingTop: 20, paddingBottom: 6 },
  row: { minHeight: 64, paddingVertical: 6, flexDirection: "row", alignItems: "center", gap: 12 },
  tall: { flexDirection: "column", alignItems: "flex-start", gap: 6 },
  person: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 14 },
  name: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 8 },
  under: { marginLeft: 60 },
  none: { textAlign: "center", paddingTop: 40, lineHeight: 23 },
  nobody: { alignItems: "center", gap: 14, paddingTop: 20, paddingHorizontal: 8 },
  foot: { paddingHorizontal: 20, paddingTop: 10 },
});
