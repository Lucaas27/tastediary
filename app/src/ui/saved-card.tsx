import { usePathname, useRouter } from "expo-router";
import { type ComponentRef, useCallback, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  acceptBest,
  type BestShown,
  closeSaved,
  refuseBest,
  type Saved,
  showNext,
  type Theirs,
  useSaved,
} from "../after-saving";
import { rivalOf } from "../best-dishes";
import { drawings, drawingSize } from "../drawings";
import { nameOf } from "../list-places";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Drawing } from "./drawing";
import { MemberFace } from "./member-face";
import { mayMove } from "./motion";
import { Photo } from "./photo";
import { Rim, saucer } from "./rim";
import { WhichBetter } from "./which-better";
import { FillingCup } from "./score-cup";
import { Badged, badgeSize, myScoreLabel, otherScoreLabel, PlainOtherCup } from "./score-pair";
import { dimmed, holdQuestions } from "./sheet";
import { Text } from "./text";

/** How long the form takes to slide away, in milliseconds. */
const formCloses = 500;

/** Where the rim meets the edges of the card, and how large the cup on it is. */
const rimHeight = 178;
const cupSize = 104;
/** Each of two, which have a face at their foot. */
const pairSize = 84;

/**
 * Comes up after a new visit is saved, over whichever screen the form returns to. It is a layer above
 * the screens and not a `Sheet`, because an iPhone won't open one while the form is still closing.
 */
export function SavedCard() {
  const saved = useSaved();
  useEffect(() => closeSaved, []);
  return saved ? <OnceFormHasGone key={saved.id} saved={saved} /> : null;
}

function OnceFormHasGone({ saved }: { saved: Saved }) {
  const [hasGone, setHasGone] = useState(false);
  useEffect(holdQuestions, []);
  useEffect(() => {
    const timer = setTimeout(() => setHasGone(true), formCloses);
    return () => clearTimeout(timer);
  }, []);
  return hasGone ? <Card saved={saved} /> : null;
}

function Card({ saved }: { saved: Saved }) {
  const { colours } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const words = useRef<ComponentRef<typeof View>>(null);
  const [up] = useState(() => new Animated.Value(mayMove() ? 0 : 1));
  const [full] = useState(() => new Animated.Value(mayMove() ? 0 : 1));
  const [shown] = useState(() => new Animated.Value(mayMove() ? 0 : 1));
  const [told] = useState(() => new Animated.Value(mayMove() ? 0 : 1));

  useEffect(() => {
    const to = (
      value: Animated.Value,
      duration: number,
      delay: number,
      easing: (at: number) => number,
    ) =>
      Animated.timing(value, {
        toValue: 1,
        duration,
        delay,
        easing,
        useNativeDriver: true,
        isInteraction: false,
      });
    // It slides up, the cup fills, theirs pops up beside it if there is one, and then the words come.
    const run = Animated.parallel([
      to(up, 380, 0, Easing.bezier(0.2, 0.8, 0.2, 1)),
      to(full, 900, 350, Easing.out(Easing.ease)),
      to(shown, 450, 900, Easing.out(Easing.back(1.7))),
      to(told, 350, 1050, Easing.ease),
    ]);
    if (mayMove()) run.start();
    // VoiceOver would stay on the screen behind.
    const timer = setTimeout(
      () => words.current && AccessibilityInfo.sendAccessibilityEvent(words.current, "focus"),
      mayMove() ? 400 : 50,
    );
    return () => {
      run.stop();
      clearTimeout(timer);
    };
  }, [up, full, shown, told]);

  const isClosing = useRef(false);
  const close = useCallback(() => {
    if (isClosing.current) return;
    isClosing.current = true;
    if (!mayMove()) return closeSaved();
    Animated.timing(up, {
      toValue: 0,
      duration: 200,
      easing: Easing.in(Easing.ease),
      useNativeDriver: true,
      isInteraction: false,
    }).start(closeSaved);
  }, [up]);

  // A notification or a link can open a screen while this is up.
  const router = useRouter();
  const pathname = usePathname();
  const under = useRef(pathname);
  useEffect(() => {
    if (under.current !== pathname) closeSaved();
  }, [pathname]);

  const { score, kind, place, dish, photo, theirs, best } = saved;
  // What it says has changed, and VoiceOver would stay on a button that is gone.
  const title = best?.words ?? saved.words;
  const rival = best?.step === "ask" ? rivalOf(best.asking)?.place.id : undefined;
  const first = useRef([title, rival].join());
  useEffect(() => {
    if (first.current === [title, rival].join()) return;
    first.current = [title, rival].join();
    if (words.current) AccessibilityInfo.sendAccessibilityEvent(words.current, "focus");
  }, [title, rival]);
  const toOrder = (group: string) => {
    closeSaved();
    router.push({ pathname: "/best/[dish]", params: { dish: group } });
  };
  const isAverage = theirs && "people" in theirs.other;
  const cupHeight = theirs ? pairSize + badgeSize(pairSize) / 2 : cupSize;
  const { bottom } = saucer(width, rimHeight);
  const drawing = { width: 250, height: (250 * drawingSize.height) / drawingSize.width };
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: dimmed, opacity: up }]}>
        {/* VoiceOver has Done, and the two-finger Z. */}
        <Pressable testID="outside" accessible={false} onPress={close} style={{ flex: 1 }} />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        onAccessibilityEscape={close}
        style={[
          styles.card,
          {
            backgroundColor: colours.background,
            maxHeight: height - insets.top - 24,
            paddingBottom: Math.max(insets.bottom, 20),
            transform: [
              { translateY: up.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) },
            ],
          },
        ]}
      >
        {/* Only scrolls when large text needs more than the screen. */}
        <ScrollView bounces={false} style={{ flexGrow: 0, flexShrink: 1 }}>
          <View
            ref={words}
            accessible
            accessibilityLabel={[
              ...(theirs
                ? [myScoreLabel(score), otherScoreLabel(theirs.group, theirs.other)]
                : [`${score} out of 10`]),
              title,
              best ? best.about : [place, dish].filter(Boolean).join(", "),
              ...(!best && saved.about ? [saved.about] : []),
              ...(theirs?.people ?? []).map(
                (one) =>
                  `${nameOf(theirs!.group, one.personId)}, ${one.score === undefined ? "not yet" : `${one.score} out of 10`}`,
              ),
            ].join(". ")}
          >
            <Rim
              height={rimHeight}
              picture={
                photo ? (
                  <Photo name={photo} kind={kind} style={{ width, height: bottom }} />
                ) : (
                  <View style={{ flex: 1, backgroundColor: drawings[kind].ground }}>
                    <Drawing kind={kind} style={[drawing, styles.drawing]} />
                  </View>
                )
              }
            />
            <View style={styles.cup}>
              {theirs ? (
                <>
                  <Badged
                    size={pairSize}
                    badge={
                      theirs.group.me ? (
                        <MemberFace
                          plain
                          group={theirs.group}
                          personId={theirs.group.me}
                          size={badgeSize(pairSize)}
                        />
                      ) : null
                    }
                  >
                    <FillingCup score={score} size={pairSize} full={full} />
                  </Badged>
                  <Animated.View
                    testID="their cup"
                    style={{
                      opacity: shown.interpolate({
                        inputRange: [0, 0.4],
                        outputRange: [0, 1],
                        extrapolate: "clamp",
                      }),
                      transform: [
                        {
                          scale: shown.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }),
                        },
                      ],
                    }}
                  >
                    <PlainOtherCup {...theirs} size={pairSize} label={null} />
                  </Animated.View>
                </>
              ) : (
                <FillingCup score={score} size={cupSize} full={full} />
              )}
            </View>
            <Animated.View
              style={[
                styles.words,
                {
                  // Below the cup, which hangs lower than the rim.
                  marginTop: rimHeight - 30 + cupHeight + 14 - (bottom + 2),
                  opacity: told,
                  transform: [
                    { translateY: told.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) },
                  ],
                },
              ]}
            >
              <Text weight={600} size={25} style={styles.centred}>
                {title}
              </Text>
              <Text size={17} colour={colours.muted} style={styles.centred}>
                {best
                  ? best.about
                  : isAverage
                    ? `Everyone’s average is ${theirs.other.score}`
                    : (saved.about ?? [place, dish].filter(Boolean).join(" · "))}
              </Text>
              {theirs && theirs.people.length > 0 ? <Others {...theirs} /> : null}
            </Animated.View>
          </View>
          {best?.step === "ask" ? <WhichBetter asking={best.asking} /> : null}
        </ScrollView>
        {best ? (
          <BestButtons
            best={best}
            onClose={close}
            onNo={() => {
              refuseBest();
              close();
            }}
            onYes={() => {
              acceptBest();
              if (best.step === "offer") toOrder(best.group);
            }}
            onOrder={toOrder}
          />
        ) : (
          <Button
            label={saved.next ? "Next" : "Done"}
            onPress={saved.next ? showNext : close}
            height={54}
            style={styles.done}
          />
        )}
      </Animated.View>
    </View>
  );
}

/** Two answers, or none under a question, which has its own. */
function BestButtons({
  best,
  onClose,
  onNo,
  onYes,
  onOrder,
}: {
  best: BestShown;
  onClose: () => void;
  onNo: () => void;
  onYes: () => void;
  onOrder: (group: string) => void;
}) {
  const isBigText = useWindowDimensions().fontScale > 1.3;
  if (best.step === "ask") return null;
  const [no, yes] =
    best.step === "offer"
      ? [
          { label: "No thanks", onPress: onNo },
          { label: "Find my best", onPress: onYes },
        ]
      : [
          { label: `See all ${best.count}`, onPress: () => onOrder(best.group) },
          { label: "Done", onPress: onClose },
        ];
  const style = isBigText ? styles.wideButton : styles.halfButton;
  return (
    <View style={[styles.done, isBigText ? { gap: 10 } : styles.buttons]}>
      <Button {...no!} tone="soft" height={54} style={style} />
      <Button {...yes!} height={54} style={style} />
    </View>
  );
}

/** Everyone else at a visit with several people, with what each gave it. */
function Others({ group, people }: Theirs) {
  const { colours } = useTheme();
  return (
    <View style={styles.others}>
      {people.map(({ personId, score }) => (
        <View key={personId} style={styles.person}>
          <MemberFace group={group} personId={personId} size={48} />
          <Text weight={600} size={15} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {nameOf(group, personId)}
          </Text>
          <Text
            weight={score === undefined ? undefined : 600}
            size={14}
            colour={score === undefined ? colours.muted : colours.ink}
            numberOfLines={1}
            maxFontSizeMultiplier={1.3}
          >
            {score ?? "Not yet"}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    overflow: "hidden",
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
  },
  drawing: { alignSelf: "center", marginTop: 6 },
  cup: {
    position: "absolute",
    alignSelf: "center",
    top: rimHeight - 30,
    flexDirection: "row",
    gap: 14,
  },
  others: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 18,
    marginTop: 14,
  },
  person: { minWidth: 64, maxWidth: 96, alignItems: "center", gap: 3 },
  words: { gap: 6, paddingHorizontal: 24 },
  centred: { textAlign: "center" },
  done: { marginTop: 24, marginHorizontal: 20, borderRadius: 16 },
  buttons: { flexDirection: "row", gap: 10 },
  halfButton: { flex: 1, borderRadius: 16, paddingHorizontal: 10 },
  wideButton: { borderRadius: 16 },
});
