import { useLocalSearchParams, useRouter } from "expo-router";
import { Check, Globe, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { AccountProblem, readAccount, showTopThree, useProfile } from "../account";
import { facePhoto } from "../lists";
import { answerThem } from "../invited";
import { linkedNames } from "../linked";
import { eachName, sameName } from "../names";
import { pageOf, readNamed, sharerCalled } from "../people";
import { type Person, usePeople } from "../places";
import { saveSetting } from "../settings";
import {
  type Account,
  agreeToMeals,
  answerRequest,
  type ForList,
  joinSharing,
  lookAtInvite,
  nameOnPhone,
  readSharing,
  refreshSharing,
  setNames,
  type Sharer,
  useSharing,
} from "../sharing";
import { similarNames } from "../similar-names";
import { useTheme } from "../theme";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { MessagePage } from "../ui/message-page";
import { PickNames } from "../ui/pick-names";
import { TextButton } from "../ui/place-search";
import { useReportOrBlock } from "../ui/report-or-block";
import { Text } from "../ui/text";
import { useWork, wordsFor } from "../ui/work";

/**
 * Where someone agrees to share meals, or only scores with someone whose app is from before meals. An
 * invite leads here as a list's link leads to `join.tsx`, with its code after the # or in `?code=`.
 * `?from=` is a request from someone in a list, or someone who shares only scores with you so far.
 */
export default function TogetherScreen() {
  const {
    code,
    from,
    "#": afterHash,
  } = useLocalSearchParams<{
    code?: string | string[];
    from?: string | string[];
    "#"?: string;
  }>();
  if (typeof from === "string") return <Request key={from} id={from} />;
  const one = typeof code === "string" ? code : (afterHash ?? "");
  // Another link starts afresh.
  return <Invite key={one} code={one} />;
}

/** What you call someone you share with already. */
const namesNow = (id: string) => readSharing().people.find((one) => one.id === id)?.names ?? [];

function useClose() {
  const router = useRouter();
  return () => (router.canGoBack() ? router.back() : router.replace("/"));
}

const isGone = (error: unknown) =>
  error instanceof AccountProblem && ["no_invitation", "no_person"].includes(error.reason ?? "");

type Step =
  | { name: "looking" }
  | { name: "asked"; from: string; meals: boolean; list?: ForList }
  | { name: "gone" }
  | { name: "unknown"; problem: string };

function Invite({ code }: { code: string }) {
  const close = useClose();
  const [step, setStep] = useState<Step>(() => {
    // Before the first screen underneath offers to sign in, which would cover the invite.
    saveSetting("sign-in-offered", "yes");
    return { name: code ? "looking" : "gone" };
  });
  const isLooking = step.name === "looking";

  useEffect(() => {
    if (!isLooking) return;
    lookAtInvite(code).then(
      (found) => setStep({ name: "asked", ...found }),
      (error: unknown) =>
        setStep(isGone(error) ? { name: "gone" } : { name: "unknown", problem: wordsFor(error) }),
    );
  }, [isLooking, code]);

  switch (step.name) {
    case "looking":
      return <MessagePage title="Opening your invite…" />;
    case "asked":
      return (
        <Agree
          name={step.from}
          meals={step.meals}
          list={step.list}
          onYes={(names, before) => joinSharing(code, names, step.meals, before, step.list)}
          onGone={() => setStep({ name: "gone" })}
        />
      );
    case "gone":
      return (
        <MessagePage
          title="This invite doesn’t work any more"
          text="Each one works for one person, once, within 14 days. Ask for a new one."
          no={{ label: "Close", onPress: close }}
        />
      );
    case "unknown":
      return (
        <MessagePage
          title="Your invite didn’t open"
          text={step.problem}
          no={{ label: "Not now", onPress: close }}
        >
          <Button
            label="Try again"
            onPress={() => setStep({ name: "looking" })}
            style={styles.button}
          />
        </MessagePage>
      );
  }
}

function Request({ id }: { id: string }) {
  const close = useClose();
  const { people, requests } = useSharing();
  const sharer = people.find((one) => one.id === id && one.meals && !one.meals.mine);
  const request = requests.find((one) => one.id === id);
  const found = sharer ? { sharer } : request && { request };
  // Keeps the page as it was once it is answered.
  const [person, setPerson] = useState(found);
  if (found && (found.sharer !== person?.sharer || found.request !== person?.request))
    setPerson(found);
  const [isOver, setIsOver] = useState(false);
  if (!person || isOver)
    return (
      <MessagePage
        title="This request isn’t there any more"
        text="It was answered or taken back."
        no={{ label: "Close", onPress: close }}
      />
    );
  const onGone = () => setIsOver(true);
  if (person.sharer)
    return (
      <Agree
        name={nameOnPhone(person.sharer)}
        person={person.sharer}
        meals
        isMine={!person.sharer.meals?.theirs}
        isKnown
        onYes={async () => {
          await agreeToMeals(id);
          return id;
        }}
        onGone={onGone}
      />
    );
  const { name, meals = false, list } = person.request;
  return (
    <Agree
      name={name}
      person={person.request}
      meals={meals}
      list={list}
      isRequest
      onYes={async (names) => {
        await answerRequest(id, { names, meals, list });
        return id;
      }}
      onGone={onGone}
    />
  );
}

/** What both would see, and then which names in the diary are this person, if any are alike. */
function Agree({
  name,
  person,
  meals,
  list,
  isMine = false,
  isKnown = false,
  isRequest = false,
  onYes,
  onGone,
}: {
  name: string;
  person?: Account;
  /** Whether it is about meals, on top of scores. */
  meals: boolean;
  /** One of theirs that a yes lets you into too. */
  list?: ForList;
  /** Whether you are the one who asks. */
  isMine?: boolean;
  /** Whether the diary has names for them already. */
  isKnown?: boolean;
  /** Whether it waits in the app. It may be from anyone who has your code. */
  isRequest?: boolean;
  /** Gives the ID of whoever they share with now. */
  onYes: (names: string[], before: Sharer[]) => Promise<string>;
  onGone: () => void;
}) {
  const { colours } = useTheme();
  const router = useRouter();
  const close = useClose();
  const profile = useProfile();
  const isSignedIn = profile !== undefined;
  const everyone = usePeople();
  const { busy, problem, run } = useWork();
  const [alike, setAlike] = useState<Person[]>();
  /** Who you shared with before the first yes here. */
  const before = useRef<Sharer[]>(undefined);
  const what = meals ? "a table" : "scores";
  const safety = useReportOrBlock(person?.id ?? "", name, close);

  const yes = async (names: string[]) => {
    let id: string;
    try {
      const say = () => onYes(names, before.current ?? []);
      const theirs = isKnown && person ? namesNow(person.id) : names;
      id = isMine ? await say() : await answerThem(theirs, say);
      // An invite can be from someone you share scores with. The server then keeps their old names.
      const had = before.current?.find((one) => one.id === id)?.names;
      if (had && names.length > 0) {
        // The yes worked by now, so nothing may look as if it hadn't. Their page can change the names too.
        await setNames(id, eachName([...had, ...names])).catch(() => undefined);
      }
    } catch (error) {
      if (!isGone(error)) throw error;
      onGone();
      return;
    }
    // They were just told of it. The yes worked by now, and their profile asks again if this doesn't.
    if (readAccount()?.profile.topThree === null) await showTopThree(true).catch(() => undefined);
    router.replace(pageOf(names[0] ?? name, id));
  };
  const say = (names: string[]) => run(() => yes(names));
  // Their own name, so that a visit you add later is with them. Not when it is somebody else's too.
  const ownName = () =>
    name === "Someone" ||
    everyone.some((one) => sameName(one.name, name)) ||
    sharerCalled(name, readNamed())
      ? []
      : [name];
  const agree = () =>
    run(async () => {
      if (isKnown) return yes([]);
      // A phone that has just signed in doesn't know yet who shares already.
      await refreshSharing();
      before.current ??= readSharing().people;
      // They said whose names these are before.
      const linked = person ? linkedNames(person.id) : [];
      if (linked.length > 0) return yes(linked);
      const taken = readNamed();
      const found = similarNames(
        name,
        everyone.filter((one) => !sharerCalled(one.name, taken)),
      );
      if (found.length > 0) setAlike(found);
      else await yes(ownName());
    });

  if (alike)
    return (
      <PickNames
        name={name}
        people={alike}
        busy={busy}
        problem={problem}
        onDone={say}
        onNone={() => say(ownName())}
        onBack={() => setAlike(undefined)}
      />
    );
  return (
    <>
      <MessagePage
        title={
          isMine
            ? `Add ${name} to your table`
            : list
              ? `${name} wants to share a table and the list “${list.name}” with you`
              : `${name} wants to share ${what} with you`
        }
        text={
          isRequest && person?.code
            ? `Account code ${person.code}. If you don’t know them, say no.`
            : undefined
        }
        problem={problem}
        seat={<Face name={name} photo={person && facePhoto(person)} size={84} />}
        no={{ label: "Not now", onPress: close }}
        more={
          <View style={styles.what}>
            <Text accessibilityRole="header" weight={600}>
              You’ll both see
            </Text>
            {meals ? (
              <View style={styles.line}>
                <Check size={20} color={colours.accent} />
                <Text style={styles.words}>
                  The visits you tag each other in: the place, day, score, dishes and how they were,
                  photos, and who was there
                </Text>
              </View>
            ) : null}
            <View style={styles.line}>
              <Check size={20} color={colours.accent} />
              <Text style={styles.words}>
                Each other’s average score for every place, and new ones as you go
              </Text>
            </View>
            {/* Missing while the server knows nothing of it. */}
            {profile && profile.topThree === undefined ? null : (
              <View style={styles.line}>
                <Check size={20} color={colours.accent} />
                <Text style={styles.words}>
                  {profile?.topThree === false
                    ? "Each other’s top three places, once you both show them. You turned yours off in Settings"
                    : "Each other’s top three places. People in a list with you see yours too, unless you turn that off in Settings"}
                </Text>
              </View>
            )}
            <View style={styles.line}>
              <Check size={20} color={colours.accent} />
              <Text style={styles.words}>Each other’s name, photo and account code</Text>
            </View>
            {list ? (
              <>
                <Text accessibilityRole="header" weight={600}>
                  {`Everyone in “${list.name}” will see`}
                </Text>
                <View style={styles.line}>
                  <Check size={20} color={colours.accent} />
                  <Text style={styles.words}>
                    Your name and photo, and the visits and places you put in it: the scores, dishes
                    and photos, and a note only if you share it
                  </Text>
                </View>
                {list.audience === "public" ? (
                  <View style={styles.line}>
                    <Globe size={20} color={colours.accent} />
                    <Text style={styles.words}>
                      This list is public, so everyone else in TasteDiary sees them too
                    </Text>
                  </View>
                ) : null}
              </>
            ) : null}
            <Text accessibilityRole="header" weight={600}>
              Never
            </Text>
            <View style={styles.line}>
              <X size={20} color={colours.muted} />
              <Text style={styles.words}>
                {meals
                  ? "Prices, or notes you keep to yourself"
                  : "Visits, photos, notes or prices"}
              </Text>
            </View>
            <Text colour={colours.muted}>
              {meals
                ? "Everyone tagged in a visit sees it. You can stop at any time."
                : "Places you added by hand aren’t shared. You can stop at any time."}
              {list ? " One yes is for both. If you want neither, choose Not now." : ""}
            </Text>
            {isRequest ? (
              <>
                <TextButton label="Report or block" onPress={safety.open} />
                {safety.problem ? (
                  <Text accessibilityRole="alert" weight={600}>
                    {safety.problem}
                  </Text>
                ) : null}
              </>
            ) : null}
          </View>
        }
      >
        {isSignedIn ? (
          <Button
            label={
              busy ? "One moment…" : list ? `Share both with ${name}` : `Share ${what} with ${name}`
            }
            disabled={busy}
            onPress={agree}
            style={styles.button}
          />
        ) : (
          <>
            <Text colour={colours.muted} style={{ lineHeight: 24 }}>
              You need an account to share. You come back here after signing in.
            </Text>
            <Button
              label="Sign in to share"
              onPress={() => router.push({ pathname: "/sign-in", params: { then: "back" } })}
              style={styles.button}
            />
          </>
        )}
      </MessagePage>
      {safety.sheet}
    </>
  );
}

const styles = StyleSheet.create({
  what: { gap: 10, paddingHorizontal: 20, paddingTop: 20 },
  line: { flexDirection: "row", gap: 12 },
  words: { flex: 1, lineHeight: 24 },
  button: { borderRadius: 18 },
});
