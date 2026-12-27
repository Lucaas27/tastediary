import { useLocalSearchParams, useRouter } from "expo-router";
import { Check, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { AccountProblem, useProfile } from "../account";
import { facePhoto } from "../lists";
import { sameName } from "../names";
import { pageOf, sharerCalled } from "../people";
import { type Person, usePeople } from "../places";
import { saveSetting } from "../settings";
import {
  type Account,
  answerRequest,
  joinSharing,
  lookAtInvite,
  readSharing,
  refreshSharing,
  useSharing,
} from "../sharing";
import { similarNames } from "../similar-names";
import { useTheme } from "../theme";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { InvitationPage } from "../ui/invitation-page";
import { PickNames } from "../ui/pick-names";
import { Text } from "../ui/text";
import { useWork, wordsFor } from "../ui/work";

/**
 * Where someone agrees to share scores. An invite leads here as a list's link leads to `join.tsx`, with
 * its code after the # or in `?code=`. A request from someone in a list has `?from=` with who it is.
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

function useClose() {
  const router = useRouter();
  return () => (router.canGoBack() ? router.back() : router.replace("/"));
}

const isGone = (error: unknown) =>
  error instanceof AccountProblem && ["no_invitation", "no_person"].includes(error.reason ?? "");

type Step =
  | { name: "looking" }
  | { name: "asked"; from: string }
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
      (from) => setStep({ name: "asked", from }),
      (error: unknown) =>
        setStep(isGone(error) ? { name: "gone" } : { name: "unknown", problem: wordsFor(error) }),
    );
  }, [isLooking, code]);

  switch (step.name) {
    case "looking":
      return <InvitationPage title="Opening your invite…" />;
    case "asked":
      return (
        <Agree
          name={step.from}
          onYes={(names, before) => joinSharing(code, names, before)}
          onGone={() => setStep({ name: "gone" })}
        />
      );
    case "gone":
      return (
        <InvitationPage
          title="This invite doesn’t work any more"
          text="Each one works for one person, once, within 14 days. Ask for a new one."
          no={{ label: "Close", onPress: close }}
        />
      );
    case "unknown":
      return (
        <InvitationPage
          title="Your invite didn’t open"
          text={step.problem}
          no={{ label: "Not now", onPress: close }}
        >
          <Button
            label="Try again"
            onPress={() => setStep({ name: "looking" })}
            style={styles.button}
          />
        </InvitationPage>
      );
  }
}

function Request({ id }: { id: string }) {
  const close = useClose();
  const found = useSharing().requests.find((one) => one.id === id);
  // Keeps the page as it was once it is answered.
  const [person, setPerson] = useState(found);
  if (found && found !== person) setPerson(found);
  const [isOver, setIsOver] = useState(false);
  if (!person || isOver)
    return (
      <InvitationPage
        title="This request isn’t there any more"
        text="It was answered or taken back."
        no={{ label: "Close", onPress: close }}
      />
    );
  return (
    <Agree
      name={person.name}
      person={person}
      onYes={async (names) => {
        await answerRequest(id, names);
        return id;
      }}
      onGone={() => setIsOver(true)}
    />
  );
}

/** What both would see, and then which names in the diary are this person, if any are alike. */
function Agree({
  name,
  person,
  onYes,
  onGone,
}: {
  name: string;
  person?: Account;
  /** Gives the ID of whoever they share with now. */
  onYes: (names: string[], before: string[]) => Promise<string>;
  onGone: () => void;
}) {
  const { colours } = useTheme();
  const router = useRouter();
  const close = useClose();
  const isSignedIn = useProfile() !== undefined;
  const everyone = usePeople();
  const { busy, problem, run } = useWork();
  const [alike, setAlike] = useState<Person[]>();
  /** Who you shared with before the first yes here. */
  const before = useRef<string[]>(undefined);

  const yes = async (names: string[]) => {
    let id: string;
    try {
      id = await onYes(names, before.current ?? []);
    } catch (error) {
      if (!isGone(error)) throw error;
      onGone();
      return;
    }
    router.replace(pageOf(names[0] ?? name, id));
  };
  const say = (names: string[]) => run(() => yes(names));
  // Their own name, so that a visit you add later is with them. Not when it is somebody else's too.
  const ownName = () =>
    name === "Someone" ||
    everyone.some((one) => sameName(one.name, name)) ||
    sharerCalled(name, readSharing().people)
      ? []
      : [name];
  const agree = () =>
    run(async () => {
      // A phone that has just signed in doesn't know yet who shares already.
      await refreshSharing();
      before.current ??= readSharing().people.map(({ id }) => id);
      const taken = readSharing().people;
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
    <InvitationPage
      title={`${name} wants to share scores with you`}
      problem={problem}
      seat={<Face name={name} photo={person && facePhoto(person)} size={84} />}
      no={{ label: "Not now", onPress: close }}
      more={
        <View style={styles.what}>
          <Text accessibilityRole="header" weight={600}>
            You’ll both see
          </Text>
          <View style={styles.line}>
            <Check size={20} color={colours.accent} />
            <Text style={styles.words}>
              Each other’s average score for every place, and new ones as you go
            </Text>
          </View>
          <View style={styles.line}>
            <Check size={20} color={colours.accent} />
            <Text style={styles.words}>Each other’s name, photo and account code</Text>
          </View>
          <Text accessibilityRole="header" weight={600}>
            Never
          </Text>
          <View style={styles.line}>
            <X size={20} color={colours.muted} />
            <Text style={styles.words}>Visits, photos, notes or prices</Text>
          </View>
          <Text colour={colours.muted}>
            Places you added by hand aren’t shared. You can stop at any time.
          </Text>
        </View>
      }
    >
      {isSignedIn ? (
        <Button
          label={busy ? "One moment…" : `Share scores with ${name}`}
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
    </InvitationPage>
  );
}

const styles = StyleSheet.create({
  what: { gap: 10, paddingHorizontal: 20, paddingTop: 20 },
  line: { flexDirection: "row", gap: 12 },
  words: { flex: 1, lineHeight: 24 },
  button: { borderRadius: 18 },
});
