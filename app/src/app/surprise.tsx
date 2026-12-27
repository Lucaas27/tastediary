import { useLocalSearchParams, useRouter } from "expo-router";
import { Gift, MapPin, Utensils, X } from "lucide-react-native";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  AppState,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  codeOf,
  invitedBy,
  type Invitation,
  isGone,
  lookAt,
  makeGuess,
  useInvited,
} from "../invitations";
import { countOf, useEntries } from "../places";
import { saveSetting } from "../settings";
import { isScored, setAlerts } from "../surprise-alerts";
import { dayWords, opensWords, whenWords } from "../surprise-words";
import { isMyCode, longest, placeOf } from "../surprises";
import { onPicture, useTheme } from "../theme";
import { daysBetween, ukToday } from "../uk-time";
import { Button } from "../ui/button";
import { Cloche } from "../ui/cloche";
import { MessagePage } from "../ui/message-page";
import { openInMaps } from "../ui/place-actions";
import {
  PictureButton,
  PictureTitle,
  RimWithSeat,
  SideFact,
  StatusBarOverPicture,
  usePastPicture,
} from "../ui/rim";
import { ScoreCup } from "../ui/score-cup";
import { useNow } from "../ui/surprise-lines";
import { Text } from "../ui/text";
import { useWork, wordsFor } from "../ui/work";

/**
 * Where a surprise's link leads, for whoever is invited. iOS opens it here with the code still after
 * the #, or a link of the app's own does, with `?code=`. The diary and alerts open one by its ID here.
 */
export default function SurpriseScreen() {
  const {
    code,
    id,
    score,
    "#": afterHash,
  } = useLocalSearchParams<{
    code?: string | string[];
    id?: string;
    score?: string;
    "#"?: string;
  }>();
  const [known] = useState(() => (id ? codeOf(id) : undefined));
  const one = known ?? (typeof code === "string" ? code : (afterHash ?? ""));
  // Another link starts afresh.
  return <Surprise key={one} code={one} toScore={score === "yes"} />;
}

/** Long enough for the invitation to be on screen before the iPhone asks about notifications. */
const beforeAsking = 900;

function Surprise({ code, toScore }: { code: string; toScore: boolean }) {
  const router = useRouter();
  const [invitation, setInvitation] = useState(() => invitedBy(code)?.invitation);
  // Before the first screen underneath offers to sign in, which would cover the invitation. That one
  // does so in an ordinary effect, and those all come after this.
  useLayoutEffect(() => saveSetting("sign-in-offered", "yes"), []);
  const [isOver, setIsOver] = useState(!code);
  const [problem, setProblem] = useState<string>();
  const close = () => (router.canGoBack() ? router.back() : router.replace("/"));

  const look = useCallback(() => {
    if (!code) return;
    lookAt(code).then(
      (now) => {
        setInvitation(now);
        setProblem(undefined);
      },
      (error: unknown) => {
        if (isGone(error)) setIsOver(true);
        else setProblem(wordsFor(error));
      },
    );
  }, [code]);
  useEffect(() => {
    look();
    const back = AppState.addEventListener("change", (state) => {
      if (state === "active") look();
    });
    return () => back.remove();
  }, [look]);

  // A clue opens, or the lid comes off, while this is on screen.
  useEffect(() => {
    if (!invitation || invitation.place) return;
    const next = Math.min(
      Date.parse(invitation.startsAt),
      ...invitation.clues.map((clue) =>
        "opensAt" in clue ? Date.parse(clue.opensAt) : Number.POSITIVE_INFINITY,
      ),
    );
    const left = next - Date.now();
    // A timer can't be set for more than 24 days. The server's clock may be a little behind.
    const timer = setTimeout(look, left > 0 ? Math.min(left + 500, 2 ** 31 - 1) : 5000);
    return () => clearTimeout(timer);
  }, [invitation, look]);

  const isHere = invitation !== undefined;
  const isMine = isMyCode(code);
  useEffect(() => {
    if (!isHere || isMine) return;
    const timer = setTimeout(() => void setAlerts(true), beforeAsking);
    return () => clearTimeout(timer);
  }, [isHere, isMine]);

  if (isOver) {
    return (
      <MessagePage
        title="This invitation doesn’t work any more"
        text="It works until a week after the dinner, unless whoever sent it deletes it. If it should still work, ask for the link again."
        no={{ label: "Close", onPress: close }}
      />
    );
  }
  if (!invitation) {
    if (!problem) return <MessagePage title="Opening your invitation…" />;
    return (
      <MessagePage
        title="Your invitation didn’t open"
        text={problem}
        no={{ label: "Not now", onPress: close }}
      >
        <Button
          label="Try again"
          onPress={() => {
            setProblem(undefined);
            look();
          }}
          style={styles.button}
        />
      </MessagePage>
    );
  }
  return (
    <Invited
      code={code}
      invitation={invitation}
      isMine={isMine}
      problem={problem}
      toScore={toScore}
      onInvitation={setInvitation}
      onOver={() => setIsOver(true)}
      onClose={close}
    />
  );
}

function Invited({
  code,
  invitation,
  isMine,
  problem: lookProblem,
  toScore,
  onInvitation,
  onOver,
  onClose,
}: {
  code: string;
  invitation: Invitation;
  /** Whoever planned it is looking at what they sent. */
  isMine: boolean;
  problem?: string;
  toScore: boolean;
  onInvitation: (invitation: Invitation) => void;
  onOver: () => void;
  onClose: () => void;
}) {
  const { colours } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // A long title takes two lines when text is large, and would cover the plate.
  const height = insets.top + (useWindowDimensions().fontScale > 1.3 ? 390 : 330);
  const { isPast, onScroll } = usePastPicture(height);
  const { busy, problem, run } = useWork();
  const [isGuessing, setIsGuessing] = useState(false);
  const now = useNow();
  const id = useInvited().find((one) => codeOf(one.id) === code)?.id;
  const { guest, from, on, meet, clues, extra, guesses, mayGuess } = invitation;
  const place = invitation.place && placeOf(invitation.place);
  const hasScore = isScored(invitation, useEntries());
  const when = whenWords(invitation);
  const days = Math.max(0, daysBetween(ukToday(now), on));
  const isLater = daysBetween(on, ukToday(now)) > 0;
  const guess = guesses.at(-1);

  const addScore = () => id && router.push({ pathname: "/log", params: { surprise: id } });
  const name = place?.name;
  // An iPhone doesn't read out words that change by themselves.
  const wasSecret = useRef(!name);
  useEffect(() => {
    if (name && wasSecret.current) AccessibilityInfo.announceForAccessibility(`It’s ${name}`);
    wasSecret.current = !name;
  }, [name]);
  // From the alert the morning after, once the place is known here.
  const wantsScore = useRef(toScore);
  useEffect(() => {
    if (!wantsScore.current || !name || !id || hasScore) return;
    wantsScore.current = false;
    router.push({ pathname: "/log", params: { surprise: id } });
  }, [name, id, hasScore, router]);

  const send = (text: string) =>
    run(async () => {
      try {
        onInvitation(await makeGuess(code, text));
        setIsGuessing(false);
      } catch (error) {
        if (!isGone(error)) throw error;
        onOver();
      }
    });

  const toGo = place
    ? isLater
      ? "How was it?"
      : "Your table is ready"
    : days > 0
      ? `${countOf(days, "day")} to go`
      : "It’s today";
  return (
    <View style={{ flex: 1, backgroundColor: colours.background }}>
      <StatusBarOverPicture isPast={isPast} />
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentInsetAdjustmentBehavior="never"
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
      >
        <RimWithSeat
          height={height}
          picture={<Cloche kind={place?.kind} top={insets.top + 36} />}
          seat={
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {!place && days > 0 ? (
                <ScoreCup score={days} size={92} />
              ) : (
                <Mark icon={place ? Utensils : Gift} />
              )}
            </View>
          }
          left={<SideFact label="When" value={`${when.day}\n${when.time}`} />}
          right={<SideFact end label={from ? `Meet ${from} at` : "Meet at"} value={meet} />}
        >
          <PictureTitle
            title={place ? `It’s ${place.name}` : `${guest}, dinner is a secret`}
            text={place?.address}
          />
        </RimWithSeat>
        {place ? null : (
          <Text
            size={15}
            colour={onPicture.ink}
            maxFontSizeMultiplier={1.4}
            style={[styles.from, { top: insets.top + 16 }]}
          >
            From {from || "a friend"}
          </Text>
        )}
        <View style={styles.body}>
          <Text size={14} colour={colours.muted} style={styles.middle}>
            {toGo}
          </Text>
          {lookProblem ? (
            <Text accessibilityRole="alert" style={styles.middle}>
              {lookProblem}
            </Text>
          ) : null}
          {place ? (
            <>
              {guess ? <YourGuess label="You guessed" text={guess.text} /> : null}
              <Button
                label="Open in Maps"
                icon={MapPin}
                tone={isLater ? "card" : "accent"}
                onPress={() => void openInMaps(place)}
                style={styles.button}
              />
              {id && !hasScore ? (
                <Button
                  label="Add your score"
                  tone={isLater ? "accent" : "card"}
                  onPress={addScore}
                  style={styles.button}
                />
              ) : null}
            </>
          ) : (
            <>
              <View>
                {clues.map((clue, index) => (
                  <Row key={index} isLast={!extra && index === clues.length - 1}>
                    {"text" in clue ? (
                      <Text size={17} style={{ flex: 1 }}>
                        {clue.text}
                      </Text>
                    ) : (
                      <>
                        <Text size={17} colour={colours.muted} style={{ flexGrow: 1 }}>
                          Another clue
                        </Text>
                        <Text size={15} colour={colours.muted}>
                          {opensWords(clue.opensAt, now)}
                        </Text>
                      </>
                    )}
                  </Row>
                ))}
                {extra ? (
                  <Row isLast label={`Extra clue, ${extra}`}>
                    <Text size={17} weight={600} style={{ flex: 1 }}>
                      {extra}
                    </Text>
                    <Gift size={20} color={colours.highlight} />
                  </Row>
                ) : null}
              </View>
              {isMine ? (
                <Text colour={colours.muted} style={styles.middle}>
                  This is what {guest} sees. Only they can guess.
                </Text>
              ) : isGuessing && mayGuess ? (
                <GuessCard from={from} busy={busy} problem={problem} onSend={send} />
              ) : mayGuess ? (
                <>
                  {guess ? <YourGuess label="Your guess" text={guess.text} /> : null}
                  <Button
                    label={guess ? "Guess again" : "Make a guess"}
                    onPress={() => setIsGuessing(true)}
                    style={styles.button}
                  />
                </>
              ) : guess ? (
                <View style={{ gap: 2 }}>
                  <YourGuess label="Your guess" text={guess.text} />
                  <Text size={15} colour={colours.muted} style={styles.middle}>
                    {`${from || "They"} can see it. ${
                      clues.some((clue) => "opensAt" in clue)
                        ? "Guess again when the next clue opens."
                        : `Find out ${days < 2 ? "" : "on "}${dayWords(on, now)}.`
                    }`}
                  </Text>
                </View>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>
      <View style={[styles.top, { top: insets.top + 4 }]}>
        <PictureButton label="Close" onPress={onClose}>
          <X size={22} color={onPicture.ink} />
        </PictureButton>
      </View>
    </View>
  );
}

function YourGuess({ label, text }: { label: string; text: string }) {
  return (
    <Text style={styles.middle}>
      {label}: <Text weight={600}>{text}</Text>
    </Text>
  );
}

/** Amber, like the mark of a place to try. */
function Mark({ icon: Icon }: { icon: typeof Gift }) {
  const { colours } = useTheme();
  return (
    <View style={[styles.mark, { backgroundColor: colours.highlight }]}>
      <Icon size={38} color={colours.onHighlight} strokeWidth={2.5} />
    </View>
  );
}

function Row({
  isLast,
  label,
  children,
}: {
  isLast: boolean;
  label?: string;
  children: ReactNode;
}) {
  const { colours } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={label}
      style={[styles.row, { borderColor: colours.saucer, borderBottomWidth: isLast ? 1 : 0 }]}
    >
      {children}
    </View>
  );
}

function GuessCard({
  from,
  busy,
  problem,
  onSend,
}: {
  from: string;
  busy: boolean;
  problem?: string;
  onSend: (text: string) => void;
}) {
  const { colours, isDark } = useTheme();
  const [text, setText] = useState("");
  const send = () => {
    if (text.trim() && !busy) onSend(text.trim());
  };
  return (
    <View style={[styles.guess, { backgroundColor: colours.card }]}>
      <Text weight={600} size={17}>
        Where do you think you’re going?
      </Text>
      <TextInput
        autoFocus
        accessibilityLabel="Where do you think you’re going?"
        placeholder="A place, or a kind of food"
        placeholderTextColor={colours.muted}
        selectionColor={colours.accent}
        keyboardAppearance={isDark ? "dark" : "light"}
        maxFontSizeMultiplier={2}
        maxLength={longest.guess}
        returnKeyType="send"
        value={text}
        onChangeText={setText}
        onSubmitEditing={send}
        style={[styles.box, { backgroundColor: colours.background, color: colours.ink }]}
      />
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      <Button
        label={busy ? "Sending…" : from ? `Send my guess to ${from}` : "Send my guess"}
        disabled={busy || !text.trim()}
        onPress={send}
        style={styles.button}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 20, paddingTop: 8, gap: 16 },
  middle: { textAlign: "center", lineHeight: 22 },
  button: { borderRadius: 18 },
  mark: {
    width: 84,
    height: 84,
    borderRadius: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  // The day goes below its clue when large text leaves no room.
  row: {
    minHeight: 52,
    paddingVertical: 10,
    borderTopWidth: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: 14,
  },
  guess: { padding: 18, gap: 12, borderRadius: 24 },
  box: {
    minHeight: 52,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 24,
    fontFamily: "Onest_400Regular",
    fontSize: 17,
  },
  top: {
    position: "absolute",
    left: 16,
  },
  from: { position: "absolute", right: 20 },
});
